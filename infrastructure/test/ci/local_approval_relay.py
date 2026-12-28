"""Trusted dispatch checks and exact terminal confirmations for Local CI."""

import hashlib
import json
import os
import re
import selectors
import socket
import subprocess
import sys
import time
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

REPOSITORY = "Vovka95/Doshka"
ENVIRONMENT = "local-environment-integration"
OWNER_ID = 40672797
FEATURE_REF = "refs/heads/feature/dsh-42-establish-safe-local-development-commands"
PHASES = ("provision", "migrate", "grant-runtime")
INPUT_FLAGS = ("provision", "migrate", "grant_runtime")
MODE_FLAGS = {
    "provisioning-only": (True, False, False),
    "cumulative": (True, True, True),
    "manual-compatibility": (True, True, True),
}
INITIAL = "InitSchema1772654285985"
GRANTS = [
    "SELECT, INSERT, UPDATE on user, user_token and auth_session",
    "DELETE on user_token and auth_session",
]
HISTORY = [{"name": INITIAL, "timestamp": INITIAL[-13:]}]
SHA = r"[0-9a-f]{40}"
DIGEST = r"[0-9a-f]{64}"
INSTALLATION = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"


class Denied(Exception):
    """A fixed diagnostic safe for public CI logs."""


def matches(pattern, value):
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def compact(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=True, allow_nan=False)


def digest(value):
    return hashlib.sha256(compact(value).encode()).hexdigest()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Denied("Duplicate dispatch input.")
        result[key] = value
    return result


def dispatch_scope(env, inputs, trusted_head, feature_tip):
    if (
        env.get("GITHUB_EVENT_NAME") != "workflow_dispatch"
        or env.get("GITHUB_REPOSITORY") != REPOSITORY
        or env.get("GITHUB_REF") != "refs/heads/dev"
        or env.get("GITHUB_RUN_ATTEMPT") != "1"
        or not matches(r"[1-9][0-9]*", env.get("GITHUB_RUN_ID"))
        or not matches(SHA, trusted_head)
        or trusted_head != env.get("GITHUB_SHA")
    ):
        raise Denied("Expected the first manual attempt from the trusted dev revision.")
    if type(inputs) is not dict or set(inputs) - {
        "candidate_sha", "mode", "migration_source_sha256", *INPUT_FLAGS,
    }:
        raise Denied("Unexpected dispatch inputs.")
    candidate = inputs.get("candidate_sha")
    if not matches(SHA, candidate) or candidate != feature_tip:
        raise Denied("Candidate must match the full SHA at the approved feature ref tip.")
    mode = inputs.get("mode")
    flags = tuple(inputs.get(name, False) for name in INPUT_FLAGS)
    if (
        not isinstance(mode, str)
        or any(type(flag) is not bool for flag in flags)
        or MODE_FLAGS.get(mode) != flags
    ):
        raise Denied("Explicit authorizations must match the selected test mode.")
    migration = inputs.get("migration_source_sha256", "")
    if (flags[1] and not matches(DIGEST, migration)) or (not flags[1] and migration != ""):
        raise Denied("Migration source digest must match the selected authorization scope.")
    return {
        "repository": REPOSITORY, "run": env["GITHUB_RUN_ID"], "attempt": 1,
        "trusted_sha": trusted_head, "candidate_ref": FEATURE_REF, "candidate_sha": candidate,
        "mode": mode, "authorizations": dict(zip(PHASES, flags)),
        "migration_source_sha256": migration,
    }


def git(*args):
    return subprocess.run(
        ["/usr/bin/git", *args], cwd=Path(__file__).resolve().parents[3],
        env={"PATH": "/usr/bin:/bin", "GIT_CONFIG_NOSYSTEM": "1",
             "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_TERMINAL_PROMPT": "0"},
        capture_output=True, text=True, check=True, timeout=20,
    ).stdout.strip()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def evidence_failure(path, category, status, headers):
    # Never interpolate request paths, exception text or arbitrary header values.
    endpoints = {
        f"environments/{ENVIRONMENT}": "environment",
        f"environments/{ENVIRONMENT}/deployment-branch-policies": "branch-policies",
        r"actions/runs/[0-9]+/attempts/1": "run-attempt",
        r"actions/runs/[0-9]+/approvals": "approvals",
    }
    endpoint = next((label for pattern, label in endpoints.items() if matches(pattern, path)), "unknown")
    details = [endpoint, category]
    if isinstance(status, int) and 100 <= status <= 599:
        details.append(f"status={int(status)}")
    for name in ("X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "Retry-After"):
        value = headers.get(name) if headers else None
        if matches(r"[0-9]{1,10}", value):
            details.append(f"{name}={value}")
    return Denied(f"GitHub approval evidence could not be verified ({', '.join(details)}).")


def github_json(path):
    request = Request(f"https://api.github.com/repos/{REPOSITORY}/{path}", headers={
        "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
    })
    status = headers = None
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=8) as response:
            status, headers = response.status, response.headers
            if status != 200:
                raise evidence_failure(path, "HTTP error", status, headers)
            body = response.read(256 * 1024 + 1)
    except HTTPError as error:
        raise evidence_failure(path, "HTTP error", error.code, error.headers) from None
    except (OSError, HTTPException, ValueError) as error:
        reason = error.reason if isinstance(error, URLError) else error
        category = "timeout" if isinstance(reason, (TimeoutError, socket.timeout)) else "transport error"
        raise evidence_failure(path, category, status, headers) from None
    if headers.get("Link") or len(body) > 256 * 1024:
        raise evidence_failure(path, "incomplete response", status, headers)
    try:
        return json.loads(body, object_pairs_hook=unique_object)
    except (Denied, ValueError, RecursionError):
        raise evidence_failure(path, "JSON decoding failure", status, headers) from None


def numeric_id(value):
    return type(value) is int and value > 0


def environment_scope():
    env = github_json(f"environments/{ENVIRONMENT}")
    if (env["name"] != ENVIRONMENT or not numeric_id(env["id"])
            or env["deployment_branch_policy"] != {"protected_branches": False, "custom_branch_policies": True}
            or env.get("can_admins_bypass") is True):
        raise Denied("Expected the dedicated dev-only GitHub Environment.")
    reviewers = [rule for rule in env["protection_rules"] if rule["type"] == "required_reviewers"]
    if (len(reviewers) != 1 or not numeric_id(reviewers[0]["id"])
            or [(entry["type"], entry["reviewer"]["id"]) for entry in reviewers[0]["reviewers"]]
            != [("User", OWNER_ID)]):
        raise Denied("GitHub Environment must require the configured owner reviewer.")
    policies = github_json(f"environments/{ENVIRONMENT}/deployment-branch-policies")
    branches = policies["branch_policies"]
    if (policies["total_count"] != 1 or len(branches) != 1 or branches[0]["name"] != "dev"
            or branches[0].get("type") != "branch" or not numeric_id(branches[0]["id"])):
        raise Denied("GitHub Environment must allow only the dev branch.")
    return {
        "id": env["id"], "name": ENVIRONMENT, "reviewer": OWNER_ID,
        "review_rule": reviewers[0]["id"], "branch_rule": branches[0]["id"],
    }


def verify_review(scope):
    path = f"actions/runs/{scope['run']}"
    attempt = github_json(f"{path}/attempts/1")
    if (str(attempt["id"]) != scope["run"] or attempt["run_attempt"] != 1
            or attempt["event"] != "workflow_dispatch" or attempt["head_sha"] != scope["trusted_sha"]
            or attempt["head_branch"] != "dev" or attempt["repository"]["full_name"] != REPOSITORY):
        raise Denied("GitHub run attempt did not match the reviewed scope.")
    history = github_json(f"{path}/approvals")
    expected = scope["environment"]
    matching = [
        review for review in history
        if any(env["id"] == expected["id"] or env["name"] == expected["name"]
               for env in review["environments"])
    ]
    if (len(matching) != 1 or matching[0]["state"] != "approved"
            or matching[0]["user"]["id"] != OWNER_ID
            or not any(env["id"] == expected["id"] and env["name"] == expected["name"]
                       for env in matching[0]["environments"])):
        raise Denied("Current workflow run lacks an unambiguous owner approval for the expected Environment.")


def github_gate(stage, env):
    tip = git("ls-remote", "--exit-code", "--refs", f"https://github.com/{REPOSITORY}.git", FEATURE_REF)
    sha, separator, ref = tip.partition("\t")
    if separator != "\t" or ref != FEATURE_REF:
        raise Denied("Approved feature ref could not be verified.")
    inputs = json.loads(env["DISPATCH_INPUTS"], object_pairs_hook=unique_object)
    scope = dispatch_scope(env, inputs, git("rev-parse", "HEAD"), sha)
    scope["environment"] = environment_scope()
    scope_digest = digest(scope)
    if stage == "preflight":
        with open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            summary.write("## Scope for Environment review\n\n")
            summary.write("```json\n" + json.dumps(scope, indent=2) + "\n```\n")
        with open(env["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            output.write(f"scope_digest={scope_digest}\n")
    elif stage == "execution":
        if scope_digest != env.get("APPROVED_SCOPE_DIGEST"):
            raise Denied("Execution scope differs from the scope published for review.")
        verify_review(scope)
        print("Dispatch scope and owner approval verified.")
    else:
        raise Denied("Unknown dispatch stage.")
    return scope


def terminal_frame(phase, observed):
    """Build the only accepted frame from trusted observations, never candidate output."""
    keys = ("context", "endpoint", "daemon", "installation", "project", "database")
    if (
        not all(matches(r"[!-~]+", observed.get(key)) for key in keys)
        or not matches(INSTALLATION, observed["installation"])
        or observed["endpoint"] != "unix:///var/run/docker.sock"
        or observed["project"] != "infrastructure"
        or observed["database"] != "doshka_local"
    ):
        raise Denied("Unexpected Local target.")
    if phase == "provision":
        if observed.get("fresh") is not True:
            raise Denied("Provisioning requires independently verified fresh resources.")
        context, endpoint, daemon, installation, project, database = (observed[key] for key in keys)
        phrase = f"provision {installation}"
        preview = (
            f"Local target: {context} ({endpoint}), daemon {daemon}, project {project}, database {database}.\n"
            "PostgreSQL cluster: not yet identified; resources: database container absent, pgAdmin container absent.\n"
            "Setup may initialize PostgreSQL and pgAdmin, create restricted roles and prepare uuid-ossp and grants. "
            "It will not apply application migrations.\n"
        )
    else:
        scope = {key: observed[key] for key in keys}
        if not matches(r"[0-9]+", observed.get("cluster")) or not matches(r"[!-~]+", observed.get("volume")):
            raise Denied("PostgreSQL cluster or volume could not be verified.")
        scope.update(cluster=observed["cluster"], volume=observed["volume"])
        if phase == "migrate":
            if (
                not matches("sha256:" + DIGEST, observed.get("image"))
                or type(observed.get("manifest")) is not list
                or len(observed["manifest"]) != 1
                or type(observed["manifest"][0]) is not dict
                or set(observed["manifest"][0]) != {"name", "sha256"}
                or observed["manifest"][0]["name"] != INITIAL
                or not matches(DIGEST, observed["manifest"][0]["sha256"])
                or not matches(r"[ -~]+", observed.get("started"))
                or not matches(r"[!-~]+", observed.get("address"))
                or observed.get("history") != [] or observed.get("hasHistory") is not False
            ):
                raise Denied("Unexpected migration artifact or initial catalog state.")
            scope.update(
                image=observed["image"], manifest=[{"name": INITIAL, "sha256": observed["manifest"][0]["sha256"]}],
                address=observed["address"], started=observed["started"], initial=True,
                history=[], hasHistory=False, pending=[INITIAL],
            )
        elif phase == "grant-runtime":
            if observed.get("history") != HISTORY or observed.get("grants_pending") is not True:
                raise Denied("Unexpected catalog state before Runtime grants.")
            scope.update(history=HISTORY, privileges=GRANTS)
        else:
            raise Denied("Unknown terminal phase.")
        phrase = f"{phase} {digest(scope)[:16]}"
        preview = f"Review the exact Local {phase} scope:\n" + json.dumps(scope, indent=2) + "\n"
    frame = (preview + f'Type "{phrase}" to approve: ').replace("\n", "\r\n").encode()
    return frame, (phrase + "\n").encode()


class Relay:
    """Single-use replies. The trusted caller owns PTY lifecycle and observations."""

    def __init__(self, scope):
        self.scope = scope
        self.remaining = list(PHASES)
        self.failed = False
        self.target = {}

    def reply(self, phase, fd, observe, timeout=30, deadline=None):
        if self.failed:
            raise Denied("Terminal relay is closed.")
        self.failed = True
        if not self.remaining or phase != self.remaining[0] or self.scope["authorizations"].get(phase) is not True:
            raise Denied("Unexpected or unauthorized terminal phase.")
        deadline = time.monotonic() + timeout if deadline is None else deadline
        before = observe(phase)
        if phase == "migrate" and before.get("source_sha256") != self.scope["migration_source_sha256"]:
            raise Denied("Migration source differs from the reviewed digest.")
        frame, reply = terminal_frame(phase, before)
        if any(before.get(key) != value for key, value in self.target.items()):
            raise Denied("Target changed between terminal phases.")
        offset = 0
        with selectors.DefaultSelector() as selector:
            selector.register(fd, selectors.EVENT_READ)
            while offset < len(frame):
                if not selector.select(max(0, deadline - time.monotonic())):
                    raise Denied("Timed out waiting for the exact terminal prompt.")
                chunk = os.read(fd, len(frame) + 1)
                if not chunk or frame[offset:offset + len(chunk)] != chunk:
                    raise Denied("Terminal prompt differed from the verified scope.")
                offset += len(chunk)
        if time.monotonic() >= deadline or observe(phase) != before or time.monotonic() >= deadline:
            raise Denied("Target changed or terminal approval timed out.")
        self.target = {
            key: before[key]
            for key in ("context", "endpoint", "daemon", "installation", "project", "database", "cluster", "volume")
            if key in before
        }
        self.remaining.pop(0)
        self.failed = False
        return reply


if __name__ == "__main__":
    try:
        github_gate(sys.argv[1], os.environ)
    except (Denied, KeyError, IndexError, ValueError, TypeError, AttributeError, OSError, subprocess.SubprocessError) as error:
        print(str(error) if isinstance(error, Denied) else "Unable to verify the dispatch scope.", file=sys.stderr)
        sys.exit(1)
