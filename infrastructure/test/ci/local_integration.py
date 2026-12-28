"""Disposable runner scenarios. Raw child output never reaches Actions logs."""

import errno
import hashlib
import io
import json
import os
import pty
import re
import secrets
import select
import signal
import socket
import stat
import subprocess
import tarfile
import tempfile
import time
from contextlib import contextmanager
from enum import Enum
from pathlib import Path
from urllib.error import URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from local_approval_relay import Denied, HISTORY, INITIAL, Relay, github_gate, matches, DIGEST

SOCKET = "unix:///var/run/docker.sock"
PROJECT = "infrastructure"
NETWORK = PROJECT + "_default"
VOLUMES = {"db_data": ("database", "/var/lib/postgresql/data"),
           "pgadmin_data": ("pgadmin", "/var/lib/pgadmin")}
PORTS = {"database": 5432, "pgadmin": 5050, "doshka_web_api": 4000, "doshka_web_client": 5173}
APP_IMAGES = tuple(f"{PROJECT}-{service}:latest" for service in ("doshka_web_api", "doshka_web_client"))
MIGRATION_IMAGE = PROJECT + "-migration:latest"
SOURCE = Path("webApi/src/migrations/1772654285985-InitSchema.ts")
MIGRATION_DIR = "/app/webApi/dist/migrations"
COMPILED = "1772654285985-InitSchema.js"
TRUSTED_SQL = Path(__file__).resolve().with_name("sql")
# Compose run has no --no-build. Remove inherited build targets even if a local image disappears.
PROBE_OVERRIDE = """services:
  migration:
    build: !reset null
    image: postgres:16
    network_mode: none
  doshka_web_api:
    build: !reset null
    image: postgres:16
    network_mode: none
"""
# Compose interpolates managed labels before merging overrides. Mirror only
# the approved initial migration service for the unlabeled manual project.
MANUAL_RUN_OVERRIDE = """services:
  migration:
    build: !reset null
    image: ${DOSHKA_LOCAL_MIGRATION_IMAGE:?required}
    environment:
      DOSHKA_LOCAL_MIGRATION_SCOPE: ${DOSHKA_LOCAL_MIGRATION_SCOPE:?required}
    command:
      - /bin/sh
      - -ec
      - |
        MIGRATION_DATABASE_URL="$$(cat /run/secrets/migration_database_url)"
        export MIGRATION_DATABASE_URL
        exec node dist/infrastructure/config/migration-cli.js --approved-local-batch
"""
SECRET_FILES = {"database": "local_database_admin", "pgadmin": "local_pgadmin_password",
                "doshka_web_api": "local_runtime_config"}
KEYS = {"admin", "migration", "runtime", "pgadmin", "accessSigning", "refreshSigning"}
LABEL = "com.doshka.local.installation"
SETUP_TERMINAL_LIMIT = 4096
# Exact messages reviewed at candidate a26fc255b59f122f6118ae75731e38b4d80d3e70.
SETUP_STDOUT_MESSAGES = {
    b"Starting managed Local PostgreSQL only.": "PostgreSQL startup",
    b"Preparing restricted PostgreSQL roles, extension, and grants.": "PostgreSQL provisioning",
    b"Starting managed Local pgAdmin without replacing saved registrations.": "pgAdmin startup",
    b"PostgreSQL prerequisites and pgAdmin prepared. Initial schema preparation is still required.":
        "provisioning completed",
}
SETUP_TERMINAL_ERRORS = {
    b"Local resources changed after confirmation. Review the new state and rerun setup.":
        "resources changed after confirmation",
    b"Local PostgreSQL changed after confirmation. Review the new state and rerun setup.":
        "PostgreSQL changed after confirmation",
    b"Local PostgreSQL prerequisites could not be verified.": "PostgreSQL prerequisite verification failed",
    b"Managed pgAdmin did not become ready. Preserve its volume and inspect the Local service diagnostics.":
        "pgAdmin readiness failed",
}


class Stage(Enum):
    RUNNER = "runner checks"
    SOURCE = "migration source verification"
    FIXTURE = "fixture verification"
    SETUP = "setup startup"
    PROVISION = "provision approval"
    MIGRATE = "migration approval"
    ARTIFACT = "migration artifact inspection"
    GRANT = "runtime grant approval"
    FINISH = "setup completion"
    DATABASE = "database verification"
    REGISTRATION = "pgAdmin registration"
    BINDINGS = "credential verification"
    REPEAT = "repeated setup"
    BUILD = "build context verification"
    COLD = "cold startup"
    WARM = "warm startup"
    EVENTS = "warm image verification"
    RETENTION = "retention verification"
    CLEANUP = "cleanup"
    SUMMARY = "summary writing"


def failure_message(stage, error):
    if isinstance(error, Denied):
        return str(error)
    # Never render a child exception, including its potentially dynamic subclass name.
    categories = (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError, TypeError, AttributeError)
    category = next((kind.__name__ for kind in categories if isinstance(error, kind)), "Exception")
    return f"Local integration failed during {stage.value} ({category})."


class ShutdownFailure(Denied):
    pass


class LoopbackOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = build_opener(ProxyHandler({}), LoopbackOnly())


def require(condition, diagnostic):
    if not condition:
        raise Denied(diagnostic)


def private_write(path, text):
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as file:
        file.write(text)


def retry(check, timeout, diagnostic):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(1)
    raise Denied(diagnostic)


def terminal_read(fd, length, timeout):
    if not select.select([fd], [], [], timeout)[0]:
        raise Denied("Timed out waiting for the Local terminal.")
    try:
        return os.read(fd, length)
    except OSError as error:
        if error.errno == errno.EIO:  # Linux PTY EOF
            return b""
        raise


def classify_setup_terminal(fd, deadline):
    output = bytearray()
    while len(output) <= SETUP_TERMINAL_LIMIT:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return ("terminal timeout",), False
        try:
            chunk = terminal_read(fd, SETUP_TERMINAL_LIMIT + 1 - len(output), remaining)
        except Denied:
            return ("terminal timeout",), False
        except BlockingIOError:
            continue
        except OSError:
            return ("terminal read failed",), False
        if not chunk:
            break
        output.extend(chunk)
    else:
        return ("terminal output limit exceeded",), False

    if not output:
        return (), True
    lines = bytes(output).split(b"\r\n")
    if lines.pop():
        return ("incomplete terminal output",), True
    errors = []
    for line in lines:
        if line in SETUP_TERMINAL_ERRORS:
            errors.append(SETUP_TERMINAL_ERRORS[line])
        else:
            return ("unrecognized terminal output",), True
    return tuple(dict.fromkeys(errors)), True


def compiled_digest(archive):
    """Hash the expected regular file without extracting or running image contents."""
    expected_files = {COMPILED, COMPILED + ".map", COMPILED.removesuffix(".js") + ".d.ts"}
    seen = set()
    checksum = None
    try:
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:") as files:
            for member in files:
                name = member.name.removeprefix("./")
                if member.isdir() and name in (".", "migrations"):
                    continue
                name = name.removeprefix("migrations/")
                require(member.isfile() and name in expected_files and name not in seen,
                        "Unexpected file in the compiled Migration directory.")
                seen.add(name)
                if name == COMPILED:
                    checksum = hashlib.sha256(files.extractfile(member).read()).hexdigest()
    except (tarfile.TarError, EOFError, OSError):
        raise Denied("Compiled Migration archive could not be verified.") from None
    require(checksum is not None, "Expected compiled Migration file is missing.")
    return checksum


class Scenario:
    def __init__(self, root, home, scope):
        self.root, self.home, self.scope = root, home, scope
        self.env = {
            "PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": str(home),
            "DOCKER_CONFIG": str(home / ".docker"), "TERM": "dumb",
            "LANG": "C.UTF-8", "npm_config_loglevel": "silent",
        }
        self.manual = scope["mode"] == "manual-compatibility"
        self.credentials = {}
        self.installation = None
        self.daemon = None
        self.owned_volumes = None
        self.verified_fresh = False
        self.report = []
        self.approved_artifact = None
        self.deadline = time.monotonic() + 22 * 60
        self.stage = Stage.RUNNER
        self.prompt_deadline = None

    def scan(self, data, allowed=()):
        require(not any(value.encode() in data for key, value in self.credentials.items() if key not in allowed),
                "A synthetic credential crossed its expected delivery boundary.")

    def remaining(self, limit):
        deadline = min(self.deadline, self.prompt_deadline or self.deadline)
        remaining = min(limit, deadline - time.monotonic())
        require(remaining > 0, "Local integration deadline expired.")
        return remaining

    def command(self, label, args, timeout=20, data=None, bindings=None, allowed=(), probe=False, binary=False):
        command_deadline = time.monotonic() + self.remaining(timeout)
        with tempfile.TemporaryFile(dir=self.home) as output, tempfile.TemporaryFile(dir=self.home) as errors:
            child = subprocess.Popen(
                args, cwd=self.root, env={**self.env, **(bindings or {})}, start_new_session=True,
                stdin=subprocess.PIPE if data is not None else subprocess.DEVNULL,
                stdout=output, stderr=errors,
            )
            try:
                child.communicate(data, timeout=max(0, command_deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                child.wait()
                raise Denied(f"{label} timed out.") from None
            require(output.tell() + errors.tell() <= 8 * 1024 * 1024, f"{label} exceeded the diagnostic limit.")
            errors.seek(0)
            self.scan(errors.read(), allowed)
            output.seek(0)
            raw = output.read()
        self.scan(raw, allowed)
        require(probe or child.returncode == 0, f"{label} failed. Inspect the reviewed fixture and runner prerequisites.")
        if child.returncode != 0:
            return None
        return raw if binary else raw.decode().strip()

    def docker(self, label, *args, **options):
        return self.command(label, ["docker", "--host", SOCKET, *args], **options)

    def npm(self, command, *flags, timeout=120):
        return self.command(f"Local {command}", ["npm", "run", f"docker:{command}", *flags], timeout=timeout)

    def target(self):
        context = self.command("Docker context check", ["docker", "context", "show"])
        endpoint = self.command("Docker endpoint check", [
            "docker", "context", "inspect", context, "--format", "{{.Endpoints.docker.Host}}",
        ])
        require(context == "default" and endpoint == SOCKET, "Expected the default runner-local Docker socket.")
        identity = self.docker("Docker daemon check", "info", "--format", "{{.ID}}|{{.OSType}}|{{.Name}}|{{.KernelVersion}}")
        daemon, platform, host, kernel = identity.split("|")
        require(matches(r"[\w:-]+", daemon) and platform == "linux" and host == socket.gethostname()
                and kernel == os.uname().release and self.daemon in (None, daemon), "Docker daemon identity changed or does not belong to this runner.")
        return dict(context=context, endpoint=endpoint, daemon=daemon, project=PROJECT, database="doshka_local")

    def fresh(self):
        self.target()
        for args in (("ps", "-aq"), ("volume", "ls", "-q")):
            require(not self.docker("Empty daemon check", *args), "Docker daemon already has containers or volumes.")
        networks = self.docker("Empty network check", "network", "ls", "--format", "{{.Name}}").splitlines()
        require(set(networks) == {"bridge", "host", "none"}, "Docker daemon already has custom networks.")
        for port in PORTS.values():
            with socket.socket() as listener:
                listener.bind(("127.0.0.1", port))

    def images(self):
        rows = self.docker("Image inventory", "image", "ls", "--no-trunc",
                           "--format", "{{.Repository}}:{{.Tag}}|{{.ID}}").splitlines()
        return dict(row.split("|") for row in rows)

    def record(self):
        directory = self.home / ".doshka/local"
        fingerprint = hashlib.sha256(json.dumps([self.daemon, PROJECT], separators=(",", ":")).encode()).hexdigest()
        path = directory / (fingerprint + ".json")
        for item, mode in ((directory.parent, 0o700), (directory, 0o700), (path, 0o600)):
            info = item.lstat()
            require(not item.is_symlink() and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == mode,
                    "Managed credential store permissions or ownership changed.")
        raw = path.read_bytes()
        record = json.loads(raw)
        require(record.get("checkout") == str(self.root) and record.get("daemon") == self.daemon
                and record.get("project") == PROJECT and record.get("database") == "doshka_local",
                "Managed record does not identify this checkout and daemon.")
        credentials = record["credentials"]
        require(set(credentials) == KEYS and len(set(credentials.values())) == len(KEYS)
                and all(matches(r"[A-Za-z0-9_-]{43}", value) for value in credentials.values()),
                "Managed credential record is invalid.")
        self.credentials = credentials
        self.installation = record["id"]
        marker = (self.root / "infrastructure/.env").read_bytes()
        require(f"DOSHKA_LOCAL_INSTALLATION_ID={self.installation}".encode() in marker.splitlines(),
                "Checkout installation marker differs from its protected record.")
        self.scan(marker)
        return raw

    def owned(self):
        self.target()
        volumes = {}
        for row in self.docker("Volume inventory", "volume", "ls", "--format", "{{.Name}}").splitlines():
            short = row.removeprefix(PROJECT + "_")
            require(short in VOLUMES and row == f"{PROJECT}_{short}", "Unexpected Docker volume.")
            entry = json.loads(self.docker("Volume identity", "volume", "inspect", row))[0]
            labels = entry["Labels"] or {}
            require(labels.get("com.docker.compose.project") == PROJECT and labels.get("com.docker.compose.volume") == short
                    and labels.get(LABEL) == self.installation and entry["Driver"] == "local",
                    "Volume ownership changed.")
            volumes[short] = f"{entry['CreatedAt']}|local|{short}|{PROJECT}|{self.installation}"
        networks = set(self.docker("Network inventory", "network", "ls", "--format", "{{.Name}}").splitlines())
        require(not networks - {"bridge", "host", "none", NETWORK}, "Unexpected Docker network.")
        network = None
        if NETWORK in networks:
            network = json.loads(self.docker("Network identity", "network", "inspect", NETWORK))[0]
            labels = network["Labels"] or {}
            require(labels.get("com.docker.compose.project") == PROJECT and labels.get(LABEL) == self.installation,
                    "Network ownership changed.")
        containers = {}
        for identifier in self.docker("Container inventory", "ps", "-aq", "--no-trunc").splitlines():
            container = json.loads(self.docker("Container identity", "inspect", identifier,
                                               allowed=("admin", "pgadmin") if self.manual else ()))[0]
            labels = container["Config"]["Labels"]
            service = labels.get("com.docker.compose.service")
            require(service in PORTS and service not in containers
                    and labels.get("com.docker.compose.project") == PROJECT and labels.get(LABEL) == self.installation
                    and labels.get("com.docker.compose.project.working_dir") == str(self.root / "infrastructure")
                    and container["Name"] == f"/{PROJECT}-{service}-1",
                    "Container ownership changed.")
            require(network and set(container["NetworkSettings"]["Networks"]) == {NETWORK},
                    "Unexpected container network.")
            attached = container["NetworkSettings"]["Networks"][NETWORK]
            require(attached["NetworkID"] == network["Id"], "Container network identity changed.")
            port = {"pgadmin": 80}.get(service, PORTS[service])
            require(container["HostConfig"]["PortBindings"] ==
                    {f"{port}/tcp": [{"HostIp": "127.0.0.1", "HostPort": str(PORTS[service])}]},
                    "Unexpected container port binding.")
            expected_mounts = {
                (f"{PROJECT}_{volume}", destination) for volume, (owner, destination) in VOLUMES.items()
                if owner == service and volume in volumes
            }
            volume_mounts = [(mount["Name"], mount["Destination"]) for mount in container["Mounts"]
                             if mount["Type"] == "volume"]
            require(len(volume_mounts) == len(expected_mounts) == (1 if service in ("database", "pgadmin") else 0)
                    and set(volume_mounts) == expected_mounts, "Container volume identity changed.")
            references = {
                "database": {"postgres:16"}, "pgadmin": {"dpage/pgadmin4", "dpage/pgadmin4:latest"},
            }.get(service, {f"{PROJECT}-{service}", f"{PROJECT}-{service}:latest"})
            require(container["Config"]["Image"] in references, "Container image did not match its Local service.")
            containers[service] = container
        if self.owned_volumes is not None:
            require(volumes == self.owned_volumes, "Retained volume identity changed.")
        return volumes, containers

    def database(self, sql, key="admin", extra="", readonly=True, probe=False):
        _, containers = self.owned()
        db = containers["database"]
        address = db["NetworkSettings"]["Networks"][NETWORK]["IPAddress"]
        role = "doshka_" + key
        script = (
            'IFS= read -r PGPASSWORD; export PGPASSWORD PGSSLMODE=disable PGCONNECT_TIMEOUT=3; '
            'umask 077; file=$(mktemp); trap \'rm -f "$file"\' EXIT; '
            'printf "%s\\n" "$1" > "$file"; shift; '
            'psql -X -w -qAt -v ON_ERROR_STOP=1 -v ECHO=none -f "$file" "$@"'
        )
        if readonly:
            sql = "BEGIN READ ONLY; SET LOCAL statement_timeout = '5s';\n" + sql + "\nROLLBACK;"
        return self.docker(
            "PostgreSQL catalog or login probe", "exec", "-i", db["Id"], "sh", "-ec", script, "ci-psql", sql,
            "-h", "database", "-p", "5432", "-d", "doshka_local", "-U", role,
            "-v", "local_admin=doshka_admin", "-v", f"local_address={address}",
            data=(self.credentials[key] + "\n" + extra).encode(), timeout=30, probe=probe,
        )

    def schema(self):
        sql = (TRUSTED_SQL / "local-schema-state.sql").read_text()
        return json.loads(self.database(sql + "\n\\echo :schema_result"))

    @contextmanager
    def cleanup_after(self, cleanup):
        """Always attempt cleanup. Only a standalone cleanup failure replaces the stage."""
        completed = False
        try:
            yield
            completed = True
        finally:
            try:
                cleanup()
            except Exception:
                if completed:
                    self.stage = Stage.CLEANUP
                    raise

    def artifact(self):
        previous = self.stage
        self.stage = Stage.ARTIFACT
        image = self.images().get(MIGRATION_IMAGE)
        require(matches("sha256:" + DIGEST, image), "Initial Migration image is unavailable.")
        self.target()
        image_info = json.loads(self.docker("Migration image description", "image", "inspect", image))[0]
        require(image_info["Id"] == image and not image_info["Config"].get("Volumes"),
                "Migration image identity changed or declares unexpected volumes.")
        container = self.docker("Create stopped Migration inspection container", "create", "--pull", "never",
                                "--network", "none", "--read-only", "--entrypoint", "/ci-inspection-only", image)
        require(matches(r"[0-9a-f]{64}", container), "Migration inspection container identity is invalid.")

        def remove_container():
            self.target()
            self.docker("Remove stopped Migration inspection container", "rm", container)

        with self.cleanup_after(remove_container):
            info = json.loads(self.docker("Inspect stopped Migration inspection container", "inspect", container))[0]
            require(info["Id"] == container and info["Image"] == image and info["State"]["Status"] == "created"
                    and not info["Mounts"], "Migration inspection container has unexpected state or mounts.")
            archive = self.docker("Read compiled Migration files as an archive",
                                  "cp", f"{container}:{MIGRATION_DIR}/.", "-", binary=True)
            checksum = compiled_digest(archive)
        self.stage = previous
        return image, [{"name": INITIAL, "sha256": checksum}]

    def observe(self, phase):
        self.record()
        target = {**self.target(), "installation": self.installation}
        volumes, containers = self.owned()
        if phase == "provision":
            self.fresh()
            return {**target, "fresh": True}
        scope = self.schema_scope(phase, target, volumes, containers)
        if phase == "grant-runtime":
            require(self.artifact() == self.approved_artifact, "Approved Migration image or manifest changed before grants.")
        return scope

    def schema_scope(self, phase, target, volumes, containers):
        state = self.schema()
        database = containers["database"]
        scope = {**target, "volume": volumes["db_data"], "cluster": state["cluster"],
                 "container": database["Id"], "network": database["NetworkSettings"]["Networks"][NETWORK]["NetworkID"]}
        if phase == "migrate":
            require(state["state"] == "unapplied" and state["history"] is None, "Initial migration history is unexpected.")
            source = hashlib.sha256((self.root / SOURCE).read_bytes()).hexdigest()
            require(source == self.scope["migration_source_sha256"], "Initial migration source digest changed.")
            image, manifest = self.artifact()
            address = containers["database"]["NetworkSettings"]["Networks"][NETWORK]["IPAddress"]
            return dict(scope, image=image, manifest=manifest, address=address, started=state["started"],
                        history=[], hasHistory=False, source_sha256=source)
        require(state["state"] == "grants-pending" and state["history"] == HISTORY,
                "Initial ownership, history, or pending grants differ from the reviewed scope.")
        return dict(scope, history=state["history"], grants_pending=True)

    def setup_terminal(self, phases, *args):
        relay = Relay(self.scope)
        with tempfile.TemporaryFile(dir=self.home) as output:
            pid, fd = pty.fork()
            if pid == 0:
                try:
                    os.chdir(self.root)
                    os.dup2(output.fileno(), 1)
                    os.execvpe("npm", ["npm", "run", "docker:setup", *args], self.env)
                finally:
                    os._exit(127)

            def reap_setup():
                if pid is not None:
                    try:
                        os.killpg(pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    os.waitpid(pid, 0)

            with self.cleanup_after(lambda: os.close(fd)), self.cleanup_after(reap_setup):
                os.set_blocking(fd, False)
                for phase, wait in zip(phases, (270, 650, 90)):
                    self.stage = {"provision": Stage.PROVISION, "migrate": Stage.MIGRATE,
                                  "grant-runtime": Stage.GRANT}[phase]
                    require(select.select([fd], [], [], min(wait, max(0, self.deadline - time.monotonic())))[0],
                            "Local setup did not reach its expected approval phase.")
                    observations = []

                    def observe(current_phase):
                        observed = self.observe(current_phase)
                        observations.append(observed)
                        return observed

                    self.prompt_deadline = min(self.deadline, time.monotonic() + 30)
                    try:
                        reply = relay.reply(phase, fd, observe, deadline=self.prompt_deadline)
                        if phase == "migrate":
                            self.approved_artifact = (observations[-1]["image"], observations[-1]["manifest"])
                        require(select.select([], [fd], [], self.remaining(30))[1],
                                "Timed out sending the Local terminal confirmation.")
                        require(os.write(fd, reply[:-1] + b"\r") == len(reply),
                                "Local terminal confirmation was incomplete.")
                        # Node readline's dumb TTY echoes the confirmation, then CR + CRLF.
                        expected = reply[:-1] + b"\r\r\n"
                        offset = 0
                        while offset < len(expected):
                            chunk = terminal_read(fd, len(expected) - offset, self.remaining(30))
                            require(chunk and expected[offset:offset + len(chunk)] == chunk,
                                    "Unexpected Local terminal output after confirmation.")
                            offset += len(chunk)
                        self.remaining(30)
                    finally:
                        self.prompt_deadline = None
                self.stage = Stage.FINISH
                until = min(self.deadline, time.monotonic() + 120)
                categories, reached_eof = classify_setup_terminal(fd, until)
                cleanup_signaled = False
                if not reached_eof:
                    # The terminal can still belong to a descendant after npm exits.
                    # Signal the group while the unreaped child still reserves its PID.
                    try:
                        os.killpg(pid, signal.SIGKILL)
                        cleanup_signaled = True
                    except ProcessLookupError:
                        pass
                exit_category = "exit status unavailable"
                exit_ok = False
                exit_deadline = min(self.deadline, time.monotonic() + 3)
                while time.monotonic() < exit_deadline:
                    waited, status = os.waitpid(pid, os.WNOHANG)
                    if waited:
                        pid = None
                        code = os.waitstatus_to_exitcode(status)
                        exit_ok = code == 0
                        if cleanup_signaled and code == -signal.SIGKILL:
                            exit_category = "SIGKILL after group cleanup request"
                        elif code < 0:
                            exit_category = "terminated by signal"
                        else:
                            exit_category = "exit zero" if exit_ok else "nonzero exit"
                        break
                    time.sleep(max(0, min(0.05, exit_deadline - time.monotonic())))
                require(reached_eof and not categories and exit_ok,
                        "Local setup failed after confirmation (" + ", ".join((*categories, exit_category)) + ").")
                require(output.tell() <= 8 * 1024 * 1024, "Local setup diagnostic limit exceeded.")
                output.seek(0)
                stdout = output.read(8 * 1024 * 1024 + 1)
                self.scan(stdout)
                progress = dict.fromkeys(
                    SETUP_STDOUT_MESSAGES[line] for line in stdout.split(b"\n")[:-1]
                    if line in SETUP_STDOUT_MESSAGES
                )
                if progress:
                    self.report.append("Local setup stdout diagnostics (" + ", ".join(progress) + ").")

    def settings(self):
        return dict(FRONTEND_PORT="5173", PORT="4000", DATABASE_PORT="5432", PGADMIN_PORT="5050",
                    DATABASE_NAME="doshka_local", DATABASE_USERNAME="doshka_admin", PGADMIN_EMAIL="pgadmin@example.com")

    def compose(self, *files):
        return ["compose", "--project-name", PROJECT, "--env-file", "/dev/null",
                *[item for name in ("", *files) for item in ("-f", f"infrastructure/docker-compose{name}.yml")]]

    def database_checks(self, ready):
        state = self.schema()
        expected_state = "ready" if ready else "unapplied"
        require(state["state"] == expected_state and state["history"] == (HISTORY if ready else None),
                "Schema, extension, ownership, Runtime grants, or migration history differed from expectations.")
        for role in ("runtime", "migration"):
            require(self.database("SELECT current_user, current_database(), public.uuid_generate_v4() IS NOT NULL;",
                                  key=role) == f"doshka_{role}|doshka_local|t", "Restricted database login failed.")
        if ready:
            require(self.database('SELECT count(*) >= 0 FROM public."user";', key="runtime") == "t",
                    "Runtime cannot read the application table.")
            require(self.database(
                """DO $$ BEGIN
                PERFORM 1 FROM public.migrations;
                RAISE EXCEPTION 'Runtime can read private migration history';
                EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;""",
                key="runtime") == "", "Runtime migration-history denial was not verified.")
        return state["cluster"]

    def http(self, service, route, body=None, expected=200):
        request = Request(f"http://127.0.0.1:{PORTS[service]}{route}",
                          data=None if body is None else json.dumps(body).encode(),
                          headers={"Content-Type": "application/json"})
        try:
            with HTTP.open(request, timeout=3) as response:
                return response.status == expected
        except URLError:
            return False
        except (ConnectionResetError, socket.timeout):
            # RemoteDisconnected is a ConnectionResetError. Only readiness GETs can retry.
            if request.get_method() != "GET":
                raise
            return False

    def pgadmin(self):
        retry(lambda: self.http("pgadmin", "/misc/ping"), 60, "pgAdmin HTTP readiness failed.")
        _, containers = self.owned()
        script = """
import json, sqlite3
db = sqlite3.connect('file:/var/lib/pgadmin/pgadmin4.db?mode=ro', uri=True)
db.row_factory = sqlite3.Row
rows = db.execute('select * from server order by id').fetchall()
print(json.dumps([[r['id'], r['name'], r['host'], r['port'], r['maintenance_db'], r['username'],
                   any(bool(r[k]) for k in ('password', 'passfile') if k in r.keys())] for r in rows]))
"""
        rows = json.loads(self.docker("Saved pgAdmin registration", "exec", containers["pgadmin"]["Id"],
                                      "/venv/bin/python3", "-c", script))
        require(len(rows) == 1 and rows[0][1:6] == ["doshka_db", "database", 5432, "doshka_local", "doshka_admin"]
                and (self.manual or rows[0][6] is False), "Saved pgAdmin registration did not match the Local fixture.")
        return rows

    def bindings(self):
        admin, runtime, keys = self.credentials["admin"], self.runtime_config(), self.credentials
        preset = (self.root / "infrastructure/pgadmin/servers.json").read_text()
        return {
            **self.settings(), "DOSHKA_LOCAL_INSTALLATION_ID": self.installation,
            "DOSHKA_DB_ADMIN_SECRET": admin, "DOSHKA_PGADMIN_SECRET": keys["pgadmin"],
            "DOSHKA_RUNTIME_CONFIG_SECRET": runtime, "DOSHKA_PGADMIN_PRESET": preset,
            "MIGRATION_DATABASE_URL": self.db_url("migration"),
        }

    def db_url(self, role):
        return f"postgresql://doshka_{role}:{self.credentials[role]}@database:5432/doshka_local"

    def runtime_config(self):
        return "\n".join([
            f"DATABASE_URL={self.db_url('runtime')}", "DATABASE_SSL=false", "DATABASE_SYNCHRONIZE=false",
            "FRONTEND_ORIGIN=http://localhost:5173", "COOKIE_SECURE=false",
            f"JWT_SECRET={self.credentials['accessSigning']}", f"JWT_REFRESH_SECRET={self.credentials['refreshSigning']}",
            "JWT_EXPIRES_IN=15m", "JWT_REFRESH_EXPIRES_IN=24h", "MAIL_MODE=capture",
            "EMAIL_FROM=sender@example.invalid", "",
        ])

    def verify_bindings(self, apps):
        if self.manual:
            return
        _, containers = self.owned()
        expected_values = {"database": self.credentials["admin"], "pgadmin": self.credentials["pgadmin"],
                           "doshka_web_api": self.runtime_config().strip()}
        allowed = {"database": ("admin",), "pgadmin": ("pgadmin",),
                   "doshka_web_api": ("runtime", "accessSigning", "refreshSigning")}
        for service, container in containers.items():
            names = self.docker("Service secret mount list", "exec", "-u", "0", container["Id"], "sh", "-ec",
                                'if test -d /run/secrets; then ls -1 /run/secrets; fi').splitlines()
            require(names == ([SECRET_FILES[service]] if service in SECRET_FILES else []), "Unexpected service secret mount.")
            if service in expected_values:
                value = self.docker("Service-specific credential delivery", "exec", "-u", "0", container["Id"],
                                    "cat", "/run/secrets/" + SECRET_FILES[service], allowed=allowed[service])
                require(value == expected_values[service], "Service credential delivery did not match its dedicated binding.")
            self.docker("Service log credential check", "logs", container["Id"])
            self.docker("Container process argument credential check", "top", container["Id"], "-eo", "pid,args")
        files = [*self.compose(".managed", ".migration"), "--profile", "migration"]
        rendered = json.loads(self.docker("Rendered Compose credential check", *files, "config", "--format", "json",
                                          bindings=self.bindings()))
        require(set(rendered["secrets"]) == {*SECRET_FILES.values(), "migration_database_url"},
                "Unexpected rendered secret definitions.")
        for reference in set((*APP_IMAGES, MIGRATION_IMAGE)) & self.images().keys():
            self.docker("Built image metadata credential check", "image", "inspect", reference)
            self.docker("Built image history credential check", "image", "history", "--no-trunc", reference)
        for process in Path("/proc").glob("[0-9]*/cmdline"):
            try:
                if process.stat().st_uid == os.getuid():
                    self.scan(process.read_bytes())
            except (FileNotFoundError, ProcessLookupError, PermissionError):
                continue
        if not apps:
            require("doshka_web_api" not in containers and "doshka_web_client" not in containers,
                    "Prerequisite setup started application containers.")
        # Use a cached data-service image to check the real Migration Compose mount without starting its executor.
        override = self.home / "migration-probe.yml"
        if not override.exists():
            private_write(override, PROBE_OVERRIDE)
        actual = self.docker(
            "Isolated Migration secret delivery", *self.compose(".managed", ".migration"), "-f", str(override),
            "run", "--rm", "--no-deps", "--pull", "never", "-T", "--entrypoint", "sh", "migration",
            "-ec", 'test "$(ls -1 /run/secrets)" = migration_database_url && cat /run/secrets/migration_database_url',
            bindings=self.bindings(), allowed=("migration",),
        )
        require(actual == self.db_url("migration"), "Migration service did not receive its dedicated credential.")
        if not apps:
            actual = self.docker(
                "Isolated Runtime secret delivery", *self.compose(".managed", ".migration"), "-f", str(override),
                "run", "--rm", "--no-deps", "--pull", "never", "-T", "--entrypoint", "sh",
                "doshka_web_api", "-ec",
                'test "$(ls -1 /run/secrets)" = local_runtime_config && cat /run/secrets/local_runtime_config',
                bindings=self.bindings(), allowed=allowed["doshka_web_api"],
            )
            require(actual == self.runtime_config().strip(), "Runtime service did not receive its dedicated credentials.")

    def manual_fixture(self):
        self.fresh()
        require(self.scope["authorizations"].get("provision") is True, "Manual fixture provisioning was not authorized.")
        self.credentials = {key: secrets.token_urlsafe(32) for key in KEYS}
        settings = {**self.settings(), "DATABASE_PASSWORD": self.credentials["admin"],
                    "PGADMIN_PASSWORD": self.credentials["pgadmin"]}
        private_write(self.root / "infrastructure/.env", "".join(f"{key}={value}\n" for key, value in settings.items()))
        private_write(self.root / "webApi/.env.backend", self.runtime_config())
        self.npm("db:start", timeout=240)
        retry(lambda: self.database("SELECT 1;", probe=True) == "1", 60, "Manual PostgreSQL fixture did not start.")
        inventory = (TRUSTED_SQL / "local-inventory.sql").read_text()
        before = self.database(inventory + "\n\\echo :catalog_state :catalog_cluster")
        fresh, cluster = before.split()
        require(fresh == "fresh" and matches(r"[0-9]+", cluster), "Manual fixture catalog is not fresh.")
        provision = (TRUSTED_SQL / "local-provision.sql").read_text()
        keys = self.credentials
        fresh_check = (
            inventory + f"\nSELECT 1 / ((:'catalog_state' = 'fresh' AND :'catalog_cluster' = '{cluster}')::integer) "
            "AS verified\n\\gset ci_\n"
        )
        self.database("BEGIN; SET LOCAL lock_timeout = '5s';\n" + fresh_check + provision + "\nCOMMIT;", readonly=False,
                      extra=f"{keys['runtime']}\n{keys['runtime']}\n{keys['migration']}\n{keys['migration']}\n")
        state = self.schema()
        require(state["cluster"] == cluster and state["state"] == "unapplied", "Manual fixture prerequisites differ.")
        require(self.scope["authorizations"].get("migrate") is True, "Manual fixture migration was not authorized.")
        self.docker("Manual Migration image build", *self.compose(".migration"), "build", "migration",
                    bindings=self.settings(), timeout=600)
        volumes, containers = self.owned()
        scope = self.schema_scope("migrate", self.target(), volumes, containers)
        require(scope["cluster"] == cluster, "Manual fixture cluster changed before migration.")
        batch = {key: scope[key] for key in ("image", "manifest", "address", "started", "history", "hasHistory")}
        batch.update(initial=True, pending=[INITIAL])
        bindings = {**self.settings(), "MIGRATION_DATABASE_URL": self.db_url("migration"),
                    "DOSHKA_LOCAL_MIGRATION_IMAGE": scope["image"], "DOSHKA_LOCAL_MIGRATION_SCOPE": json.dumps(batch)}
        override = self.home / "manual-run.yml"
        private_write(override, MANUAL_RUN_OVERRIDE)
        applied = self.docker("Approved manual fixture migration", *self.compose(".migration"),
                              "-f", str(override), "run", "--rm", "-T", "--no-deps", "--pull", "never", "migration",
                              bindings=bindings, timeout=90)
        require("Migrations applied: 1" in applied, "Manual fixture did not apply exactly one migration.")
        require(self.scope["authorizations"].get("grant-runtime") is True, "Manual fixture grants were not authorized.")
        volumes, containers = self.owned()
        checked = self.schema_scope("grant-runtime", self.target(), volumes, containers)
        require(checked["cluster"] == cluster and checked["volume"] == scope["volume"],
                "Manual fixture target changed before Runtime grants.")
        grant = (TRUSTED_SQL / "local-runtime-grants.sql").read_text()
        state_sql = (TRUSTED_SQL / "local-schema-state.sql").read_text()
        check = (
            state_sql + f"\nSELECT 1 / ((:'schema_result'::jsonb->>'cluster' = '{cluster}' "
            "AND :'schema_result'::jsonb->>'state' = 'grants-pending')::integer) AS verified\n\\gset ci_\n"
        )
        self.database(
            "BEGIN; SET LOCAL lock_timeout = '5s';\n"
            "SELECT 1 / (pg_try_advisory_xact_lock(1146049352, 1)::integer) AS locked\n\\gset ci_\n"
            + check + grant + "\nCOMMIT;", readonly=False,
        )

    def app_start(self, label, signup):
        started = time.monotonic()
        self.npm("dev", timeout=615 if label == "Cold" else 90)
        elapsed = time.monotonic() - started

        def ready():
            return all(self.http(service, route) for service, route in (
                ("doshka_web_client", "/"), ("doshka_web_api", "/api/docs-json"), ("pgadmin", "/misc/ping"),
            ))

        retry(ready, 90, "Application HTTP readiness failed.")
        email = "local-ci@example.invalid" if signup else "local-ci-warm@example.invalid"
        body = {"firstName": "Local", "lastName": "CI", "email": email,
                "password": "Disposable-Local-123!", "confirmPassword": "Disposable-Local-123!"}
        require(self.http("doshka_web_api", "/api/auth/signup", body, 201), "Database-backed API signup failed.")
        records = self.database(
            """SELECT email FROM public."user"
               WHERE email IN ('local-ci@example.invalid', 'local-ci-warm@example.invalid');""",
            key="runtime",
        ).splitlines()
        expected = {"local-ci@example.invalid", email}
        require(len(records) == len(expected) and set(records) == expected,
                "Expected cold and warm API records were not retained in PostgreSQL.")
        self.report.append(f"{label} startup: command {elapsed:.1f}s, readiness {time.monotonic() - started:.1f}s.")

    def verify_no_image_changes(self, since_ns):
        def timestamp(value):
            seconds, nanos = divmod(value, 1_000_000_000)
            return f"{seconds}.{nanos:09d}"

        events = self.docker(
            "Warm-start image events", "events", "--since", timestamp(since_ns),
            "--until", timestamp(time.time_ns()), "--filter", "type=image", "--format", "{{json .}}",
        )
        require(not any(json.loads(row).get("Action") in {"build", "import", "load", "pull", "tag", "untag"}
                        for row in events.splitlines()), "Warm startup pulled, built, or retagged an image.")

    def stop(self):
        try:
            volumes, containers = self.owned()
        except Exception:
            raise ShutdownFailure("Local shutdown ownership verification failed.") from None
        if volumes or containers:
            try:
                self.npm("stop", timeout=90)
            except Exception:
                raise ShutdownFailure("Local shutdown stop command failed.") from None
        try:
            after, stopped = self.owned()
            require(after == volumes and not stopped, "Local shutdown changed volumes or left containers running.")
        except Exception:
            raise ShutdownFailure("Local shutdown post-stop verification failed.") from None

    def run(self):
        self.stage = Stage.FIXTURE
        self.daemon = self.target()["daemon"]
        self.fresh()
        self.verified_fresh = True
        require(not set((*APP_IMAGES, MIGRATION_IMAGE)) & self.images().keys(), "Fixture application images already exist.")
        self.stage = Stage.SETUP
        mode = self.scope["mode"]
        if self.manual:
            self.manual_fixture()
        elif mode == "provisioning-only":
            self.npm("setup", "--", "--config-only")
            for image in ("postgres:16", "dpage/pgadmin4:latest"):
                self.docker("Prerequisite image pull", "pull", image, timeout=180)
            self.setup_terminal(("provision",), "--", "--provision-only")
        else:
            self.setup_terminal(("provision", "migrate", "grant-runtime"))

        self.stage = Stage.DATABASE
        ready = mode != "provisioning-only"
        cluster = self.database_checks(ready)
        require(not set(APP_IMAGES) & self.images().keys(), "Setup built the application images before docker:dev.")
        if self.manual:
            manual_files = [(self.root / name).read_bytes() for name in ("infrastructure/.env", "webApi/.env.backend")]
        if not self.manual:
            self.stage = Stage.REGISTRATION
            registration = self.pgadmin()
            self.owned_volumes, _ = self.owned()
            require(set(self.owned_volumes) == set(VOLUMES), "Managed setup did not retain both volumes.")
            credentials = self.record()
            self.stage = Stage.BINDINGS
            self.verify_bindings(False)
            self.report.append(
                "Managed credential checks sampled service mounts, running-service diagnostics, Compose, "
                "build inputs, and available image metadata. Transient Migration exposure and saved layers remain open."
            )
            self.stage = Stage.REPEAT
            self.npm("setup", *(("--", "--provision-only") if not ready else ()))
            require(credentials == self.record() and self.database_checks(ready) == cluster
                    and self.pgadmin() == registration, "Repeated setup changed credentials, catalog, or registration.")
        if not self.manual:
            self.stage = Stage.BUILD
            self.command("Build-context credential boundary", [
                "node", "--test", "infrastructure/test/container-build-boundaries.test.cjs",
            ], timeout=120, bindings={
                "CONTAINER_BUILD_DOCKER_SOCKET": "/var/run/docker.sock",
                "CONTAINER_BUILD_PROBE_ONLY": "1",
            })
        if not ready:
            require(MIGRATION_IMAGE not in self.images(), "Provisioning-only setup created a Migration image.")
            self.report.append("Provisioning verified. Application tables and migration history are absent.")
            return

        self.stage = Stage.COLD
        migration = self.images().get(MIGRATION_IMAGE)
        self.app_start("Cold", signup=True)
        images = self.images()
        require(set(APP_IMAGES) <= images.keys() and images.get(MIGRATION_IMAGE) == migration,
                "First docker:dev did not build the missing application images or changed the Migration artifact.")
        registration = self.pgadmin()
        self.owned_volumes, _ = self.owned()
        require(set(self.owned_volumes) == set(VOLUMES), "The Local stack did not create both named volumes.")
        self.stage = Stage.BINDINGS
        self.verify_bindings(True)
        self.stage = Stage.CLEANUP
        self.stop()
        self.stage = Stage.WARM
        warm_since = time.time_ns()
        self.app_start("Warm", signup=False)
        self.stage = Stage.EVENTS
        self.verify_no_image_changes(warm_since)
        self.stage = Stage.RETENTION
        after = self.images()
        require(all(after.get(name) == images.get(name) for name in (*APP_IMAGES, MIGRATION_IMAGE))
                and self.database_checks(True) == cluster and self.pgadmin() == registration,
                "Warm startup changed images, schema, cluster, or pgAdmin registration.")
        if self.manual:
            require(not (self.home / ".doshka").exists() and manual_files ==
                    [(self.root / name).read_bytes() for name in ("infrastructure/.env", "webApi/.env.backend")],
                    "Manual environment was changed or adopted.")
        else:
            require(credentials == self.record(), "Managed startup changed stored credentials.")
        self.report.append("Runtime access, application persistence, pgAdmin registration, and volume retention verified.")


def main():
    scenario = None
    original_failure = None
    try:
        scope = github_gate("execution", os.environ)
        require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted" and os.environ.get("RUNNER_OS") == "Linux",
                "Expected a disposable GitHub-hosted Linux runner.")
        require('VERSION_ID="24.04"' in Path("/etc/os-release").read_text().splitlines()
                and stat.S_ISSOCK(Path("/var/run/docker.sock").stat().st_mode)
                and Path("/var/run/docker.sock").stat().st_uid == 0,
                "Expected Ubuntu 24.04 and its local Docker socket.")
        workspace = Path(os.environ["GITHUB_WORKSPACE"]).resolve()
        root = workspace / "candidate"
        require(root.resolve() == root and root.is_dir(), "Candidate checkout is unavailable or redirected.")
        temp = Path(os.environ["RUNNER_TEMP"]).resolve()
        require(temp != workspace and workspace not in temp.parents, "Private runner directory overlaps the checkout.")
        with tempfile.TemporaryDirectory(prefix="doshka-ci-", dir=temp) as location:
            scenario = Scenario(root, Path(location), scope)
            require(scenario.command("Candidate commit verification", ["/usr/bin/git", "rev-parse", "HEAD"]) ==
                    scope["candidate_sha"], "Candidate checkout does not match the approved commit.")
            require(not scenario.command("Candidate checkout inventory", [
                "/usr/bin/git", "status", "--porcelain", "--untracked-files=all", "--ignored",
            ]), "Candidate checkout contains files outside the reviewed tree.")
            scenario.command("Runner Docker service check", ["/usr/bin/systemctl", "is-active", "--quiet", "docker.service"])
            scenario.command("Node Local configuration support", [
                "node", "-e", "if (typeof require('node:util').parseEnv !== 'function') process.exit(1)",
            ])
            if scope["authorizations"]["migrate"]:
                scenario.stage = Stage.SOURCE
                require(hashlib.sha256((root / SOURCE).read_bytes()).hexdigest() == scope["migration_source_sha256"],
                        "Candidate migration source does not match the reviewed digest.")
            try:
                scenario.run()
            except Exception as error:
                original_failure = failure_message(scenario.stage, error)
                if scenario.verified_fresh:
                    scenario.stage = Stage.CLEANUP
                    try:
                        scenario.deadline = time.monotonic() + 115
                        scenario.stop()
                    except ShutdownFailure as error:
                        print(f"{error} Runner disposal will retire the fixture.")
                raise
            scenario.stage = Stage.CLEANUP
            scenario.deadline = time.monotonic() + 115
            scenario.stop()
            scenario.stage = Stage.SUMMARY
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
                summary.write("\n## Local integration results\n\n")
                for line in scenario.report:
                    summary.write(f"- {line}\n")
            scenario.stage = Stage.CLEANUP
    except Exception as error:
        print(original_failure or failure_message(scenario.stage if scenario else Stage.RUNNER, error))
        raise SystemExit(1) from None
