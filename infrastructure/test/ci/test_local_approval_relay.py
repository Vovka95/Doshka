import copy
import json
import os
import pty
import socket
import termios
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

import local_approval_relay as gate

SHA = "a" * 40
SOURCE = "b" * 64
ENV = {
    "GITHUB_EVENT_NAME": "workflow_dispatch",
    "GITHUB_REPOSITORY": gate.REPOSITORY,
    "GITHUB_REF": "refs/heads/dev",
    "GITHUB_RUN_ATTEMPT": "1",
    "GITHUB_RUN_ID": "123",
    "GITHUB_SHA": "c" * 40,
}
INPUTS = {
    "candidate_sha": SHA, "mode": "cumulative", "provision": True, "migrate": True,
    "grant_runtime": True, "migration_source_sha256": SOURCE,
}
TARGET = {
    "context": "default", "endpoint": "unix:///var/run/docker.sock", "daemon": "local-daemon",
    "installation": "12345678-1234-4234-8234-123456789abc", "project": "infrastructure",
    "database": "doshka_local",
}
MIGRATION = {
    **TARGET, "cluster": "12345", "volume": "fixture-volume", "source_sha256": SOURCE,
    "image": "sha256:" + "d" * 64, "manifest": [{"name": gate.INITIAL, "sha256": "e" * 64}],
    "address": "172.20.0.2", "started": "1772654285.123456", "history": [], "hasHistory": False,
}
RUNTIME = {
    **TARGET, "cluster": "12345", "volume": "fixture-volume",
    "history": [{"name": "InitSchema1772654285985", "timestamp": "1772654285985"}],
    "grants_pending": True,
}
PROVISION_FRAME = (
    'Local target: default (unix:///var/run/docker.sock), daemon local-daemon, project infrastructure, database doshka_local.\r\n'
    'PostgreSQL cluster: not yet identified; resources: database container absent, pgAdmin container absent.\r\n'
    'Setup may initialize PostgreSQL and pgAdmin, create restricted roles and prepare uuid-ossp and grants. It will not apply application migrations.\r\n'
    'Type "provision 12345678-1234-4234-8234-123456789abc" to approve: '
).encode()


def dispatch(inputs=INPUTS, env=ENV, tip=SHA):
    return gate.dispatch_scope(env, inputs, ENV["GITHUB_SHA"], tip)


ENVIRONMENT = {
    "id": 99, "name": gate.ENVIRONMENT,
    "deployment_branch_policy": {"protected_branches": False, "custom_branch_policies": True},
    "protection_rules": [{"id": 29, "type": "required_reviewers",
                          "reviewers": [{"type": "User", "reviewer": {"id": gate.OWNER_ID}}]}],
}
BRANCHES = {"total_count": 1, "branch_policies": [{"id": 31, "name": "dev", "type": "branch"}]}
RUN = {"id": 123, "run_attempt": 1, "head_sha": ENV["GITHUB_SHA"], "head_branch": "dev",
       "event": "workflow_dispatch", "repository": {"full_name": gate.REPOSITORY}}
REVIEW = {"state": "approved", "user": {"id": gate.OWNER_ID},
          "environments": [{"name": gate.ENVIRONMENT, "id": 99}]}


def api_fixture(path):
    env_path = f"environments/{gate.ENVIRONMENT}"
    return copy.deepcopy({
        env_path: ENVIRONMENT,
        env_path + "/deployment-branch-policies": BRANCHES,
        "actions/runs/123/attempts/1": RUN,
        "actions/runs/123/approvals": [REVIEW],
    }[path])


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        opener = patch.object(gate, "build_opener")
        self.open = opener.start().return_value.open
        self.addCleanup(opener.stop)
        self.response = self.open.return_value.__enter__.return_value
        self.response.status = 200
        self.response.headers = {"Set-Cookie": "private"}

    def denial(self, path, expected):
        with self.assertRaises(gate.Denied) as caught:
            gate.github_json(path)
        self.assertEqual(str(caught.exception), f"GitHub approval evidence could not be verified ({expected}).")

    def test_http_error_exposes_only_selected_numeric_metadata(self):
        headers = {"X-RateLimit-Limit": "60", "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1800000000",
                   "Retry-After": "30", "Authorization": "Bearer private", "Set-Cookie": "private",
                   "Location": "https://private.invalid", "X-Other": "123"}
        self.open.side_effect = HTTPError("https://private.invalid", 429, "private", headers, None)
        self.denial("actions/runs/123/approvals", "approvals, HTTP error, status=429, X-RateLimit-Limit=60, "
                    "X-RateLimit-Remaining=0, X-RateLimit-Reset=1800000000, Retry-After=30")
        self.open.assert_called_once()
        self.assertEqual(self.open.call_args.kwargs, {"timeout": 8})

    def test_unknown_path_and_malformed_metadata_are_suppressed(self):
        headers = {"X-RateLimit-Limit": "12345678901", "X-RateLimit-Remaining": "1\nprivate",
                   "Retry-After": "private", "X-RateLimit-Reset": "-1"}
        self.open.side_effect = HTTPError("https://private.invalid", 403, "private", headers, None)
        self.denial("actions/runs/123/approvals?token=private", "unknown, HTTP error, status=403")

    def test_transport_and_timeout_failures(self):
        for error, category in [(URLError("private"), "transport error"), (ConnectionResetError("private"), "transport error"),
                                (TimeoutError("private"), "timeout"), (URLError(socket.timeout("private")), "timeout")]:
            with self.subTest(category=category):
                self.open.side_effect = error
                self.denial(f"environments/{gate.ENVIRONMENT}", f"environment, {category}")
        self.open.side_effect = None
        self.response.read.side_effect = socket.timeout("private")
        self.denial(f"environments/{gate.ENVIRONMENT}/deployment-branch-policies", "branch-policies, timeout, status=200")

    def test_invalid_json_and_duplicate_keys_never_expose_body(self):
        for body in (b"private", b"\xffprivate", b'{"private":1,"private":2}'):
            self.response.read.return_value = body
            self.denial("actions/runs/123/attempts/1", "run-attempt, JSON decoding failure, status=200")

    def test_response_guards_and_success(self):
        path = "actions/runs/123/approvals"
        self.response.status = 302
        self.denial(path, "approvals, HTTP error, status=302")
        self.assertIsNone(gate.NoRedirect().redirect_request(None, None, 302, "", {}, "https://private.invalid"))
        self.response.status = 200
        self.response.read.return_value = b" " * (256 * 1024 + 1)
        self.denial(path, "approvals, incomplete response, status=200")
        self.response.read.assert_called_once_with(256 * 1024 + 1)
        self.response.read.return_value = b"[]"
        self.response.headers["Link"] = "https://private.invalid"
        self.denial(path, "approvals, incomplete response, status=200")
        del self.response.headers["Link"]
        self.assertEqual(gate.github_json(path), [])


class DispatchTest(unittest.TestCase):
    def setUp(self):
        api = patch.object(gate, "github_json", side_effect=api_fixture)
        api.start()
        self.addCleanup(api.stop)

    def test_mode_combinations(self):
        self.assertEqual(dispatch()["candidate_sha"], SHA)
        self.assertEqual(dispatch({**INPUTS, "mode": "manual-compatibility"})["attempt"], 1)
        provisioning = dispatch({"candidate_sha": SHA, "mode": "provisioning-only", "provision": True})
        self.assertEqual(provisioning["authorizations"], dict(zip(gate.PHASES, (True, False, False))))

    def test_missing_or_extra_permissions_deny(self):
        for changes in (
            {"provision": False}, {"migrate": False}, {"grant_runtime": False},
            {"migrate": "true"}, {"mode": "provisioning-only"}, {"migration_source_sha256": ""},
            {"override": True}, {"candidate_sha": SHA[:7]}, {"mode": []},
        ):
            with self.subTest(changes=changes), self.assertRaises(gate.Denied):
                dispatch({**INPUTS, **changes})

    def test_wrong_ref_repository_event_attempt_and_tip_deny(self):
        for key, value in (
            ("GITHUB_RUN_ATTEMPT", "2"), ("GITHUB_REF", gate.FEATURE_REF),
            ("GITHUB_REPOSITORY", "fork/Doshka"), ("GITHUB_EVENT_NAME", "push"),
            ("GITHUB_SHA", SHA),
        ):
            with self.subTest(key=key), self.assertRaises(gate.Denied):
                dispatch(env={**ENV, key: value})
        with self.assertRaises(gate.Denied):
            dispatch(tip=SOURCE[:40])

    def test_duplicate_dispatch_input_denied(self):
        with self.assertRaises(gate.Denied):
            json.loads('{"provision":false,"provision":true}', object_pairs_hook=gate.unique_object)

    def test_revalidation_binds_inputs_run_and_feature_tip(self):
        with tempfile.TemporaryDirectory() as directory:
            summary, output = (Path(directory) / name for name in ("summary", "output"))
            env = {
                **ENV, "DISPATCH_INPUTS": json.dumps(INPUTS),
                "GITHUB_STEP_SUMMARY": summary, "GITHUB_OUTPUT": output,
            }
            replies = [f"{SHA}\t{gate.FEATURE_REF}", ENV["GITHUB_SHA"]]
            with patch.object(gate, "git", side_effect=replies):
                gate.github_gate("preflight", env)
            self.assertIn(SHA, summary.read_text())
            self.assertIn('"grant-runtime": true', summary.read_text())
            env["APPROVED_SCOPE_DIGEST"] = output.read_text().strip().split("=", 1)[1]
            with patch.object(gate, "git", side_effect=replies), patch("builtins.print") as report:
                gate.github_gate("execution", env)
                report.assert_called_once_with("Dispatch scope and owner approval verified.")
            for change in (
                {"GITHUB_RUN_ID": "124"}, {"APPROVED_SCOPE_DIGEST": SHA},
                {"DISPATCH_INPUTS": json.dumps({**INPUTS, "mode": "manual-compatibility"})},
            ):
                with patch.object(gate, "git", side_effect=replies), self.assertRaises(gate.Denied):
                    gate.github_gate("execution", {**env, **change})


    def test_missing_or_unprotected_environment_and_branch_drift(self):
        for payload, branches in (
            ({**ENVIRONMENT, "name": "other"}, BRANCHES),
            ({**ENVIRONMENT, "protection_rules": []}, BRANCHES),
            ({**ENVIRONMENT, "can_admins_bypass": True}, BRANCHES),
            (ENVIRONMENT, {**BRANCHES, "total_count": 2}),
            (ENVIRONMENT, {"total_count": 1, "branch_policies": [{"id": 1, "name": "dev", "type": "tag"}]}),
            (ENVIRONMENT, {"total_count": 1, "branch_policies": [{"id": 1, "name": "*", "type": "branch"}]}),
        ):
            with self.subTest(payload=payload, branches=branches), \
                    patch.object(gate, "github_json", side_effect=[payload, branches]), self.assertRaises(gate.Denied):
                gate.environment_scope()
        with patch.object(gate, "github_json", side_effect=gate.Denied("Unavailable")), self.assertRaises(gate.Denied):
            gate.environment_scope()

    def test_review_rejects_wrong_owner_environment_attempt_and_ambiguity(self):
        scope = {**dispatch(), "environment": gate.environment_scope()}
        gate.verify_review(scope)
        for attempt, reviews in (
            ({**RUN, "run_attempt": 2}, [REVIEW]), ({**RUN, "head_sha": SHA}, [REVIEW]),
            (RUN, []), (RUN, [REVIEW, {**REVIEW, "state": "rejected"}]),
            (RUN, [{**REVIEW, "user": {"id": 1}}]),
            (RUN, [{**REVIEW, "environments": [{"name": gate.ENVIRONMENT, "id": 100}]}]),
        ):
            with self.subTest(attempt=attempt, reviews=reviews), \
                    patch.object(gate, "github_json", side_effect=[attempt, reviews]), self.assertRaises(gate.Denied):
                gate.verify_review(scope)

    def test_environment_identity_is_part_of_the_review_digest(self):
        first = {**dispatch(), "environment": gate.environment_scope()}
        with patch.object(gate, "github_json", side_effect=[{**ENVIRONMENT, "id": 100}, BRANCHES]):
            second = {**dispatch(), "environment": gate.environment_scope()}
        self.assertNotEqual(gate.digest(first), gate.digest(second))


class RelayTest(unittest.TestCase):
    def setUp(self):
        self.relay = gate.Relay(dispatch())

    def answer(self, phase, observed, wire, second=None):
        read, write = os.pipe()
        try:
            os.write(write, wire)
            snapshots = iter([observed, observed if second is None else second])
            return self.relay.reply(phase, read, lambda _: next(snapshots), timeout=0.01)
        finally:
            os.close(read)
            os.close(write)

    def provision(self):
        return self.answer("provision", {**TARGET, "fresh": True}, PROVISION_FRAME)

    def test_exact_phases_and_single_use(self):
        self.assertEqual(self.provision(), b"provision 12345678-1234-4234-8234-123456789abc\n")
        for phase, observed in (("migrate", MIGRATION), ("grant-runtime", RUNTIME)):
            frame, reply = gate.terminal_frame(phase, observed)
            self.assertEqual(self.answer(phase, observed, frame), reply)
        with self.assertRaises(gate.Denied):
            self.provision()

    def test_provision_frame_through_pseudo_terminal(self):
        master, slave = pty.openpty()
        try:
            settings = termios.tcgetattr(slave)
            settings[3] &= ~termios.ECHO
            termios.tcsetattr(slave, termios.TCSANOW, settings)
            os.write(slave, PROVISION_FRAME.replace(b"\r\n", b"\n"))
            reply = self.relay.reply("provision", master, lambda _: {**TARGET, "fresh": True})
            self.assertEqual(reply, b"provision 12345678-1234-4234-8234-123456789abc\n")
        finally:
            os.close(master)
            os.close(slave)

    def test_denied_phase_and_phase_order(self):
        with self.assertRaises(gate.Denied):
            self.answer("migrate", MIGRATION, b"")
        self.relay = gate.Relay(dispatch({"candidate_sha": SHA, "mode": "provisioning-only", "provision": True}))
        self.provision()
        with self.assertRaises(gate.Denied):
            self.answer("migrate", MIGRATION, b"")

    def test_unknown_extra_or_missing_terminal_output(self):
        for wire in (b"unknown prompt", PROVISION_FRAME + b"extra", b"", PROVISION_FRAME[:-1]):
            self.relay = gate.Relay(dispatch())
            with self.subTest(wire=wire), self.assertRaises(gate.Denied):
                self.answer("provision", {**TARGET, "fresh": True}, wire)
            with self.assertRaisesRegex(gate.Denied, "closed"):
                self.provision()

    def test_target_drift_after_prompt_and_between_phases(self):
        observed = {**TARGET, "fresh": True}
        with self.assertRaisesRegex(gate.Denied, "Target changed"):
            self.answer("provision", observed, PROVISION_FRAME, second={**observed, "daemon": "drift"})
        self.relay = gate.Relay(dispatch())
        self.provision()
        with self.assertRaisesRegex(gate.Denied, "between terminal phases"):
            self.answer("migrate", {**MIGRATION, "daemon": "drift"}, b"")

    def test_migration_drift(self):
        for change in (
            {"image": "sha256:" + "f" * 64},
            {"manifest": [{"name": gate.INITIAL, "sha256": "f" * 64}]},
            {"history": [gate.INITIAL]}, {"hasHistory": True}, {"source_sha256": "f" * 64},
        ):
            self.relay = gate.Relay(dispatch())
            self.provision()
            frame, _ = gate.terminal_frame("migrate", MIGRATION)
            with self.subTest(change=change), self.assertRaises(gate.Denied):
                self.answer("migrate", {**MIGRATION, **change}, frame)

    def test_runtime_history_and_scope(self):
        for change in ({"cluster": "999"}, {"grants_pending": False}, {"history": []}):
            self.relay = gate.Relay(dispatch())
            self.provision()
            self.answer("migrate", MIGRATION, gate.terminal_frame("migrate", MIGRATION)[0])
            frame, _ = gate.terminal_frame("grant-runtime", RUNTIME)
            with self.subTest(change=change), self.assertRaises(gate.Denied):
                self.answer("grant-runtime", {**RUNTIME, **change}, frame)


if __name__ == "__main__":
    unittest.main()
