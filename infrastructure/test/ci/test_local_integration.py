import hashlib
import io
import json
import os
import pty
import select
import shutil
import signal
import socket
import subprocess
import tarfile
import tempfile
import time
import unittest
from contextlib import nullcontext
from http.client import RemoteDisconnected
from pathlib import Path
from unittest.mock import Mock, call, patch

from local_approval_relay import Denied, PHASES
from local_integration import (
    APP_IMAGES, COMPILED, KEYS, MIGRATION_IMAGE, SECRET_FILES, SETUP_TERMINAL_LIMIT, Scenario, VOLUMES,
    MANUAL_RUN_OVERRIDE, Stage, classify_setup_terminal, compiled_digest, failure_message, main,
)


class IntegrationScenarioTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        location = Path(self.temp.name)
        self.scenario = Scenario(location, location, {"mode": "cumulative"})
        self.scenario.target = Mock(return_value={"daemon": "synthetic"})
        self.scenario.fresh = Mock()
        self.scenario.npm = Mock()
        self.scenario.docker = Mock()
        self.scenario.setup_terminal = Mock()
        self.scenario.command = Mock()
        self.scenario.database_checks = Mock(return_value="cluster")
        self.scenario.pgadmin = Mock(return_value=["registration"])
        self.scenario.record = Mock(return_value=b"synthetic")
        self.scenario.verify_bindings = Mock()
        self.scenario.owned = Mock(return_value=({name: "identity" for name in VOLUMES}, {}))
        self.scenario.app_start = Mock()
        self.scenario.stop = Mock()
        self.scenario.verify_no_image_changes = Mock()

    def test_failure_categories_never_render_subclass_names_or_payloads(self):
        for kind in (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError, TypeError, AttributeError,
                     Exception):
            with self.subTest(kind=kind):
                error = type("SecretSubclass", (kind,), {})("synthetic-secret")
                self.assertEqual(failure_message(Stage.MIGRATE, error),
                                 f"Local integration failed during migration approval ({kind.__name__}).")

    def test_artifact_failure_retains_inspection_stage(self):
        scenario = self.scenario
        scenario.stage = Stage.GRANT
        scenario.images = Mock(return_value={MIGRATION_IMAGE: "sha256:" + "a" * 64})
        scenario.docker.return_value = "synthetic-secret"
        with self.assertRaises(json.JSONDecodeError) as caught:
            scenario.artifact()
        self.assertEqual(failure_message(scenario.stage, caught.exception),
                         "Local integration failed during migration artifact inspection (ValueError).")

    def test_primary_failure_survives_cleanup_without_disclosing_either_error(self):
        scenario = self.scenario
        scenario.images = Mock(return_value={})
        scenario.database_checks.side_effect = KeyError("database-secret")
        scenario.stop.side_effect = OSError("cleanup-secret")
        scenario.command.side_effect = ["candidate", "", "", ""]
        root = scenario.root
        workspace = root / "workspace"
        (workspace / "candidate").mkdir(parents=True)
        runner = root / "runner"
        runner.mkdir()
        env = {"RUNNER_ENVIRONMENT": "github-hosted", "RUNNER_OS": "Linux",
               "GITHUB_WORKSPACE": str(workspace), "RUNNER_TEMP": str(runner)}
        scope = {"candidate_sha": "candidate", "authorizations": {"migrate": False}}
        system = Mock()
        system.read_text.return_value = 'VERSION_ID="24.04"'
        system.stat.return_value = Mock(st_mode=0o140000, st_uid=0)

        def path(value):
            return system if value in ("/etc/os-release", "/var/run/docker.sock") else Path(value)

        with (patch.dict(os.environ, env), patch("local_integration.github_gate", return_value=scope),
              patch("local_integration.Path", side_effect=path), patch("local_integration.Scenario", return_value=scenario),
              patch("sys.stdout", new_callable=io.StringIO) as output,
              patch("sys.stderr", new_callable=io.StringIO) as errors, self.assertRaises(SystemExit) as exit_status):
            main()
        self.assertEqual(exit_status.exception.code, 1)
        scenario.stop.assert_called_once_with()
        self.assertEqual(output.getvalue(), "Local integration failed during database verification (KeyError).\n")
        self.assertEqual(errors.getvalue(), "")

    def test_provisioning_only_uses_no_migration_or_application_start(self):
        scenario = self.scenario
        scenario.scope["mode"] = "provisioning-only"
        scenario.images = Mock(return_value={})
        scenario.run()
        scenario.setup_terminal.assert_called_once_with(("provision",), "--", "--provision-only")
        self.assertEqual(scenario.npm.call_args_list, [
            call("setup", "--", "--config-only"), call("setup", "--", "--provision-only"),
        ])
        scenario.database_checks.assert_has_calls([call(False), call(False)])
        scenario.app_start.assert_not_called()

    def test_cumulative_two_command_start_and_retention(self):
        scenario = self.scenario
        application_images = {name: "app-image" for name in APP_IMAGES}
        scenario.images = Mock(side_effect=[{}, {MIGRATION_IMAGE: "initial"}, {MIGRATION_IMAGE: "initial"},
                                            {**application_images, MIGRATION_IMAGE: "initial"},
                                            {**application_images, MIGRATION_IMAGE: "initial"}])
        scenario.run()
        scenario.setup_terminal.assert_called_once_with(PHASES)
        scenario.npm.assert_called_once_with("setup")
        self.assertEqual(scenario.app_start.call_args_list, [call("Cold", signup=True), call("Warm", signup=False)])
        scenario.stop.assert_called_once_with()
        scenario.verify_no_image_changes.assert_called_once()

    def test_idempotency_mismatch_stops_before_start(self):
        scenario = self.scenario
        scenario.images = Mock(return_value={})
        scenario.record.side_effect = [b"first", b"second"]
        with self.assertRaisesRegex(Denied, "Repeated setup changed"):
            scenario.run()
        scenario.app_start.assert_not_called()

    def test_manual_scenario_uses_prepared_fixture_without_managed_setup(self):
        scenario = self.scenario
        scenario.manual = True
        scenario.scope["mode"] = "manual-compatibility"

        def fixture():
            for name in ("infrastructure/.env", "webApi/.env.backend"):
                path = scenario.root / name
                path.parent.mkdir()
                path.write_text("synthetic fixture")

        scenario.manual_fixture = Mock(side_effect=fixture)
        images = {**dict.fromkeys(APP_IMAGES, "app"), MIGRATION_IMAGE: "initial"}
        scenario.images = Mock(side_effect=[{}, {}, {MIGRATION_IMAGE: "initial"}, images, images])
        scenario.run()
        scenario.manual_fixture.assert_called_once()
        scenario.setup_terminal.assert_not_called()
        scenario.npm.assert_not_called()
        scenario.app_start.assert_has_calls([call("Cold", signup=True), call("Warm", signup=False)])

    def test_cleanup_refuses_changed_resource_identity(self):
        scenario = self.scenario
        scenario.owned.side_effect = Denied("Volume ownership changed.")
        with self.assertRaisesRegex(Denied, r"^Local shutdown ownership verification failed\.$"):
            Scenario.stop(scenario)
        scenario.npm.assert_not_called()

    def test_cleanup_classifies_stop_command_failure(self):
        scenario = self.scenario
        scenario.owned.return_value = ({"db_data": "volume"}, {"database": "container"})
        scenario.npm.side_effect = Denied("synthetic-secret")
        with self.assertRaisesRegex(Denied, r"^Local shutdown stop command failed\.$"):
            Scenario.stop(scenario)
        scenario.npm.assert_called_once_with("stop", timeout=90)
        scenario.owned.assert_called_once_with()

    def test_cleanup_classifies_post_stop_verification_failure(self):
        for after in (({}, {}), ({"db_data": "volume"}, {"database": "container"}), OSError("synthetic-secret")):
            with self.subTest(after=after):
                scenario = self.scenario
                scenario.npm.reset_mock()
                scenario.owned.side_effect = [({"db_data": "volume"}, {"database": "container"}), after]
                with self.assertRaisesRegex(Denied, r"^Local shutdown post-stop verification failed\.$"):
                    Scenario.stop(scenario)
                scenario.npm.assert_called_once_with("stop", timeout=90)

    def test_warm_restart_rejects_retagging_an_identical_image(self):
        scenario = self.scenario
        scenario.docker.return_value = '{"Action":"tag"}'
        with self.assertRaisesRegex(Denied, "Warm startup"):
            Scenario.verify_no_image_changes(scenario, 1_000_000_000)

    def test_credential_scan_reports_generic_failure(self):
        scenario = self.scenario
        scenario.credentials = {"admin": "synthetic-admin", "runtime": "synthetic-runtime"}
        scenario.scan(b"synthetic-runtime", allowed=("runtime",))
        with self.assertRaisesRegex(Denied, r"^A synthetic credential crossed"):
            scenario.scan(b"synthetic-admin", allowed=("runtime",))


class TrustedEvidenceTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.scenario = Scenario(self.root, self.root, {"mode": "cumulative"})

    @staticmethod
    def archive(names):
        output = io.BytesIO()
        with tarfile.open(fileobj=output, mode="w") as archive:
            for name in names:
                item = tarfile.TarInfo(name)
                body = b"compiled bytes"
                item.size = len(body)
                archive.addfile(item, io.BytesIO(body))
        return output.getvalue()

    def test_compile_archive_hash_and_unexpected_files(self):
        self.assertEqual(compiled_digest(self.archive([COMPILED, COMPILED + ".map"])),
                         hashlib.sha256(b"compiled bytes").hexdigest())
        for names in ([], [COMPILED, "another.js"], [COMPILED, COMPILED], ["../" + COMPILED]):
            with self.subTest(names=names), self.assertRaises(Denied):
                compiled_digest(self.archive(names))

    def test_artifact_reads_stopped_immutable_image_without_starting(self):
        scenario = self.scenario
        image, container = "sha256:" + "a" * 64, "b" * 64
        scenario.images = Mock(return_value={MIGRATION_IMAGE: image})
        scenario.target = Mock()
        scenario.docker = Mock(side_effect=[
            json.dumps([{"Id": image, "Config": {"Volumes": None}}]), container,
            json.dumps([{"Id": container, "Image": image, "State": {"Status": "created"}, "Mounts": []}]),
            self.archive([COMPILED]), "",
        ])
        self.assertEqual(scenario.artifact()[0], image)
        self.assertEqual([invocation.args[1] for invocation in scenario.docker.call_args_list],
                         ["image", "create", "inspect", "cp", "rm"])
        self.assertEqual(scenario.docker.call_args.args[-1], container)

    def test_inspection_cleanup_preserves_primary_failure_or_reports_cleanup(self):
        scenario = self.scenario
        image, container = "sha256:" + "a" * 64, "b" * 64
        scenario.images = Mock(return_value={MIGRATION_IMAGE: image})
        valid = json.dumps([{"Id": container, "Image": image, "State": {"Status": "created"}, "Mounts": []}])
        for inspection, cleanup, expected in (
            (["inspection-secret"], Denied("Removal failed."), "migration artifact inspection (ValueError)"),
            (["inspection-secret"], OSError("cleanup-secret"), "migration artifact inspection (ValueError)"),
            ([valid, self.archive([COMPILED])], OSError("cleanup-secret"), "cleanup (OSError)"),
        ):
            with self.subTest(expected=expected, cleanup=type(cleanup).__name__):
                scenario.target = Mock()
                scenario.docker = Mock(side_effect=[
                    json.dumps([{"Id": image, "Config": {}}]), container, *inspection, cleanup,
                ])
                with self.assertRaises((ValueError, OSError)) as caught:
                    scenario.artifact()
                self.assertEqual(scenario.target.call_count, 2)
                self.assertEqual(scenario.docker.call_args.args[1:], ("rm", container))
                self.assertEqual(failure_message(scenario.stage, caught.exception),
                                 f"Local integration failed during {expected}.")

    def test_terminal_cleanup_preserves_prompt_failure_or_reports_close_failure(self):
        scenario = self.scenario
        for phases, expected in ((("migrate",), "migration approval (KeyError)"), ((), "cleanup (OSError)")):
            with self.subTest(phases=phases):
                with (patch("local_integration.tempfile.TemporaryFile", return_value=io.BytesIO()),
                      patch("local_integration.pty.fork", return_value=(123, 42)),
                      patch("local_integration.os.set_blocking"),
                      patch("local_integration.select.select", side_effect=KeyError("prompt-secret")),
                      patch("local_integration.classify_setup_terminal", return_value=([], True)),
                      patch("local_integration.os.killpg") as kill,
                      patch("local_integration.os.waitpid", side_effect=OSError("wait-secret") if phases else None,
                            return_value=(123, 0)) as wait,
                      patch("local_integration.os.close", side_effect=OSError("close-secret")) as close,
                      self.assertRaises((KeyError, OSError)) as caught):
                    scenario.setup_terminal(phases)
                if phases:
                    kill.assert_called_once_with(123, signal.SIGKILL)
                    wait.assert_called_once_with(123, 0)
                else:
                    kill.assert_not_called()
                close.assert_called_once_with(42)
                self.assertEqual(failure_message(scenario.stage, caught.exception),
                                 f"Local integration failed during {expected}.")

    def test_privileged_schema_probe_uses_trusted_sql_instead_of_candidate_sql(self):
        candidate = self.root / "infrastructure/postgres"
        candidate.mkdir(parents=True)
        (candidate / "local-schema-state.sql").write_text("CANDIDATE_SQL")
        self.scenario.database = Mock(return_value='{"state":"unapplied"}')
        self.assertEqual(self.scenario.schema()["state"], "unapplied")
        sql = self.scenario.database.call_args.args[0]
        self.assertIn("pg_control_system()", sql)
        self.assertNotIn("CANDIDATE_SQL", sql)

    def test_isolated_runs_use_only_cached_postgres_and_dedicated_secrets(self):
        scenario = self.scenario
        scenario.credentials = {key: "synthetic-" + key for key in KEYS}
        scenario.owned = Mock(return_value=({}, {}))
        scenario.images = Mock(return_value={})
        scenario.bindings = Mock(return_value={"fixture": "synthetic"})
        rendered = json.dumps({"secrets": [*SECRET_FILES.values(), "migration_database_url"]})
        scenario.docker = Mock(side_effect=[rendered, scenario.db_url("migration"), scenario.runtime_config().strip()])
        with patch.object(Path, "glob", return_value=[]):
            scenario.verify_bindings(False)
        override = self.root / "migration-probe.yml"
        prefix = [*scenario.compose(".managed", ".migration"), "-f", str(override),
                  "run", "--rm", "--no-deps", "--pull", "never", "-T", "--entrypoint", "sh"]
        expected = []
        for label, service, secret, allowed in (
            ("Migration", "migration", "migration_database_url", ("migration",)),
            ("Runtime", "doshka_web_api", "local_runtime_config", ("runtime", "accessSigning", "refreshSigning")),
        ):
            self.assertIn(f"  {service}:\n    build: !reset null\n    image: postgres:16\n    network_mode: none\n",
                          override.read_text())
            expected.append(call(f"Isolated {label} secret delivery", *prefix, service, "-ec",
                                 f'test "$(ls -1 /run/secrets)" = {secret} && cat /run/secrets/{secret}',
                                 bindings=scenario.bindings(), allowed=allowed))
        self.assertEqual(scenario.docker.call_args_list[1:], expected)

    def test_manual_run_keeps_approved_image_and_stops_before_unauthorized_grants(self):
        from test_local_approval_relay import MIGRATION

        scenario = self.scenario
        scenario.manual = True
        scenario.scope["authorizations"] = {"provision": True, "migrate": True}
        for directory in ("infrastructure", "webApi"):
            (self.root / directory).mkdir()
        scenario.fresh = Mock()
        scenario.npm = Mock()
        scenario.database = Mock(side_effect=["1", "fresh 12345", ""])
        scenario.schema = Mock(return_value={"cluster": "12345", "state": "unapplied"})
        scenario.target = Mock()
        scenario.owned = Mock(return_value=({}, {}))
        scenario.schema_scope = Mock(return_value=MIGRATION)
        scenario.docker = Mock(side_effect=["", "Migrations applied: 1"])
        with self.assertRaisesRegex(Denied, "grants were not authorized"):
            scenario.manual_fixture()
        build, run = scenario.docker.call_args_list
        self.assertEqual(build.args[1:], (*scenario.compose(".migration"), "build", "migration"))
        override = self.root / "manual-run.yml"
        self.assertEqual(override.read_text(), MANUAL_RUN_OVERRIDE)
        self.assertEqual(run.args[1:], (*scenario.compose(".migration"), "-f", str(override),
                                        "run", "--rm", "-T", "--no-deps", "--pull", "never", "migration"))
        bindings = run.kwargs["bindings"]
        self.assertNotIn("DOSHKA_LOCAL_INSTALLATION_ID", bindings)
        self.assertEqual(bindings["MIGRATION_DATABASE_URL"], scenario.db_url("migration"))
        self.assertEqual(bindings["DOSHKA_LOCAL_MIGRATION_IMAGE"], MIGRATION["image"])
        self.assertEqual(json.loads(bindings["DOSHKA_LOCAL_MIGRATION_SCOPE"])["image"], MIGRATION["image"])

    def test_manual_compose_matches_candidate_service_and_unlabeled_resources(self):
        candidate = "1292dd910be5e91b7f6020b6a54b1686dc492d17"
        repo = Path(__file__).resolve().parents[3]
        git = ["git", "-c", "protocol.allow=never"]
        if subprocess.run([*git, "cat-file", "-e", candidate], cwd=repo,
                          stderr=subprocess.DEVNULL).returncode:
            self.skipTest("requires the DSH-42 candidate in local Git history")
        infra = self.root / "infrastructure"
        infra.mkdir()
        for suffix in ("", ".manual", ".migration", ".initial-migration"):
            name = f"docker-compose{suffix}.yml"
            (infra / name).write_bytes(subprocess.check_output(
                [*git, "show", f"{candidate}:infrastructure/{name}"], cwd=repo))

        # Expose the Compose executable without inheriting the user's Docker configuration.
        compose = shutil.which("docker-compose")
        if compose:
            plugins = self.root / ".docker/cli-plugins"
            plugins.mkdir(parents=True, exist_ok=True)
            (plugins / "docker-compose").symlink_to(compose)

        image = "sha256:" + "a" * 64
        scope = json.dumps({"image": image, "initial": True})
        env = {"PATH": os.environ["PATH"], "HOME": str(self.root), **self.scenario.settings(),
               "MIGRATION_DATABASE_URL": "synthetic", "DOSHKA_LOCAL_MIGRATION_IMAGE": image,
               "DOSHKA_LOCAL_MIGRATION_SCOPE": scope}

        def render(*files, **extra):
            return json.loads(subprocess.check_output(
                ["docker", *self.scenario.compose(*files), "--profile", "migration", "config", "--format", "json"],
                cwd=self.root, env={**env, **extra}))

        (infra / "docker-compose.run.yml").write_text(MANUAL_RUN_OVERRIDE)
        manual = render(".migration", ".run")
        original = render(".manual", DATABASE_PASSWORD="synthetic", PGADMIN_PASSWORD="synthetic")
        for key in ("networks", "volumes"):
            self.assertEqual(manual[key], original[key])
            self.assertTrue(all(not resource.get("labels") for resource in manual[key].values()))
        self.assertEqual(set(manual["volumes"]), {"db_data", "pgadmin_data"})
        self.assertEqual(set(manual["networks"]), {"default"})
        service = manual["services"]["migration"]
        self.assertEqual(service["networks"], manual["services"]["database"]["networks"])
        self.assertEqual(service["image"], image)
        self.assertNotIn("build", service)
        self.assertEqual(service["environment"]["DOSHKA_LOCAL_MIGRATION_SCOPE"], scope)
        self.assertEqual(service["secrets"][0]["source"], "migration_database_url")
        self.assertEqual(manual["secrets"]["migration_database_url"]["environment"], "MIGRATION_DATABASE_URL")
        # Only the managed reference render has an installation binding.
        managed = render(".migration", ".initial-migration", DOSHKA_LOCAL_INSTALLATION_ID="managed-reference")
        reference = managed["services"]["migration"]
        reference.pop("build")
        self.assertEqual(service, reference)

    def test_process_inspection_requires_pid_and_scans_both_streams_before_exit_status(self):
        scenario = self.scenario
        scenario.credentials = {key: f"synthetic-{key}" for key in
                                ("admin", "pgadmin", "runtime", "accessSigning", "refreshSigning")}
        scenario.owned = Mock(return_value=({}, {"database": {"Id": "fixture"}}))
        scenario.env["PATH"] = str(self.root)
        docker = self.root / "docker"
        docker.write_text("""#!/bin/sh
shift 2
case "$*" in
    "exec "*"/run/secrets/local_database_admin") echo synthetic-admin ;;
    "exec "*) echo local_database_admin ;;
    "logs fixture") ;;
    "top fixture -eo pid,args")
        echo "$OUT"
        echo "$ERR" >&2
        exit 1 ;;
    *) echo synthetic-runtime ;;
esac
""")
        docker.chmod(0o700)
        for stream in ("OUT", "ERR", None):
            with self.subTest(stream=stream):
                scenario.env.update(OUT="", ERR="")
                if stream:
                    scenario.env[stream] = "synthetic-admin"
                expected = ("^A synthetic credential crossed" if stream else
                            "^Container process argument credential check failed")
                with self.assertRaisesRegex(Denied, expected):
                    scenario.verify_bindings(False)

    def test_approval_subprocess_uses_remaining_prompt_budget(self):
        self.scenario.prompt_deadline = time.monotonic() + 0.05
        with self.assertRaisesRegex(Denied, "timed out"):
            self.scenario.command("Synthetic observation", ["/usr/bin/env", "sleep", "2"])

    def test_readiness_recovers_from_transient_response_errors(self):
        scenario = self.scenario
        scenario.npm = Mock()
        scenario.database = Mock(return_value="local-ci@example.invalid")
        for error in (ConnectionResetError, RemoteDisconnected, socket.timeout):
            responses = [error("synthetic-secret"), *[nullcontext(Mock(status=200)) for _ in range(3)],
                         nullcontext(Mock(status=201))]
            with (self.subTest(error=error), patch("local_integration.HTTP.open", side_effect=responses) as request,
                  patch("local_integration.time.sleep") as sleep):
                scenario.app_start("Cold", signup=True)
                sleep.assert_called_once_with(1)
                self.assertEqual([c.args[0].get_method() for c in request.call_args_list],
                                 ["GET", "GET", "GET", "GET", "POST"])
                self.assertEqual(request.call_args_list[0].args[0].full_url, request.call_args_list[1].args[0].full_url)

    def test_persistent_readiness_errors_exhaust_existing_deadlines(self):
        scenario = self.scenario
        scenario.npm = Mock()
        for check, seconds, error, diagnostic in (
            (lambda: scenario.app_start("Cold", signup=True), 90, RemoteDisconnected, "Application"),
            (scenario.pgadmin, 60, socket.timeout, "pgAdmin"),
        ):
            with (self.subTest(service=diagnostic), patch("local_integration.time.sleep") as sleep,
                  patch("local_integration.time.monotonic", side_effect=lambda: sleep.call_count),
                  patch("local_integration.HTTP.open", side_effect=error("synthetic-secret")) as request):
                with self.assertRaisesRegex(Denied, rf"^{diagnostic} HTTP readiness failed\.$"):
                    check()
                self.assertEqual(request.call_count, seconds)
                self.assertTrue(all(c.args[0].get_method() == "GET" and c.kwargs["timeout"] == 3
                                    for c in request.call_args_list))

    def test_signup_transport_failure_is_never_retried(self):
        scenario = self.scenario
        scenario.npm = Mock()
        for error in (ConnectionResetError, RemoteDisconnected, socket.timeout):
            responses = [nullcontext(Mock(status=200)) for _ in range(3)] + [error("synthetic-secret")]
            with (self.subTest(error=error), patch("local_integration.HTTP.open", side_effect=responses) as request,
                  patch("local_integration.time.sleep") as sleep):
                with self.assertRaises(error):
                    scenario.app_start("Cold", signup=True)
                self.assertEqual([c.args[0].get_method() for c in request.call_args_list],
                                 ["GET", "GET", "GET", "POST"])
                sleep.assert_not_called()

    def test_unexpected_readiness_oserror_keeps_safe_diagnostic(self):
        with (patch("local_integration.HTTP.open", side_effect=PermissionError("synthetic-secret")),
              self.assertRaises(PermissionError) as caught):
            self.scenario.http("doshka_web_client", "/")
        self.assertEqual(failure_message(Stage.COLD, caught.exception),
                         "Local integration failed during cold startup (OSError).")

    def test_warm_readiness_requires_a_second_api_write_and_both_rows(self):
        scenario = self.scenario
        scenario.npm = Mock()
        scenario.http = Mock(return_value=True)
        scenario.database = Mock(return_value="local-ci@example.invalid\nlocal-ci-warm@example.invalid")
        scenario.app_start("Warm", signup=False)
        self.assertEqual(scenario.http.call_args.args[1], "/api/auth/signup")
        self.assertEqual(scenario.http.call_args.args[2]["email"], "local-ci-warm@example.invalid")
        scenario.database.return_value = "local-ci-warm@example.invalid"
        with self.assertRaisesRegex(Denied, "not retained"):
            scenario.app_start("Warm", signup=False)


@unittest.skipUnless(shutil.which("npm") and shutil.which("node"), "requires existing Node and npm")
class TerminalProcessTest(unittest.TestCase):
    def test_public_npm_shape_through_real_node_readline(self):
        self.run_provisioning_fixture("", 0)

    def test_known_error_and_nonzero_exit_are_classified(self):
        with self.assertRaisesRegex(Denied, r"\(PostgreSQL prerequisite verification failed, nonzero exit\)"):
            self.run_provisioning_fixture("Local PostgreSQL prerequisites could not be verified.\n", 7)

    def test_extra_prompt_with_zero_exit_is_rejected(self):
        with self.assertRaisesRegex(Denied, r"\(incomplete terminal output, exit zero\)"):
            self.run_provisioning_fixture('Type "unapproved" to approve: ', 0)

    def test_nonzero_exit_without_terminal_output_is_rejected(self):
        with self.assertRaisesRegex(Denied, r"\(nonzero exit\)"):
            self.run_provisioning_fixture("", 7)

    def test_known_error_with_zero_exit_is_rejected(self):
        with self.assertRaisesRegex(Denied, r"\(PostgreSQL prerequisite verification failed, exit zero\)"):
            self.run_provisioning_fixture("Local PostgreSQL prerequisites could not be verified.\n", 0)

    def test_secret_bearing_output_is_rejected_without_exposure(self):
        with self.assertRaisesRegex(Denied, r"^Local setup failed after confirmation \(unrecognized terminal output, exit zero\)\.$"):
            self.run_provisioning_fixture("Local PostgreSQL prerequisites could not be verified. synthetic-secret\n", 0)

    def test_reviewed_diagnostic_with_zero_exit_is_reported(self):
        report = self.run_provisioning_fixture("", 0, stdout="Starting managed Local PostgreSQL only.\n")
        self.assertIn("Local setup stdout diagnostics (PostgreSQL startup).", report)

    def test_reviewed_stdout_message_on_stderr_is_rejected(self):
        with self.assertRaisesRegex(Denied, r"\(unrecognized terminal output, exit zero\)"):
            self.run_provisioning_fixture("Starting managed Local PostgreSQL only.\n", 0)

    def test_stdout_credential_scan_precedes_progress_reporting(self):
        with self.assertRaisesRegex(Denied, r"^A synthetic credential crossed its expected delivery boundary\.$"):
            self.run_provisioning_fixture("", 0, stdout="Starting managed Local PostgreSQL only.\nsynthetic-secret\n",
                                          credential="synthetic-secret")

    def test_bounded_terminal_read(self):
        with patch("local_integration.terminal_read", side_effect=[b"x" * SETUP_TERMINAL_LIMIT, b"x"]) as read:
            self.assertEqual(classify_setup_terminal(123, time.monotonic() + 5),
                             (("terminal output limit exceeded",), False))
        self.assertEqual([entry.args[1] for entry in read.call_args_list], [SETUP_TERMINAL_LIMIT + 1, 1])

    def test_terminal_timeout_after_partial_read(self):
        with patch("local_integration.terminal_read", side_effect=[b"partial", Denied("synthetic-secret")]):
            self.assertEqual(classify_setup_terminal(123, time.monotonic() + 5), (("terminal timeout",), False))

    def test_terminal_read_error_is_classified_without_eof(self):
        with patch("local_integration.terminal_read", side_effect=OSError("synthetic-secret")):
            self.assertEqual(classify_setup_terminal(123, time.monotonic() + 5), (("terminal read failed",), False))

    def test_terminal_overflow_kills_group_before_reaping_exited_leader(self):
        lifetime_read, lifetime_write = os.pipe()
        self.addCleanup(os.close, lifetime_read)
        real_fork = pty.fork

        def fork_pty():
            pid, fd = real_fork()
            os.close(lifetime_write if pid else lifetime_read)
            return pid, fd

        def simulate_setup(*args):
            # Ignore the session leader's exit hangup and keep the slave PTY open.
            signal.signal(signal.SIGHUP, signal.SIG_IGN)
            leader_exited, leader_alive = os.pipe()
            if os.fork():
                os._exit(0)
            os.close(leader_alive)
            os.read(leader_exited, 1)
            os.write(lifetime_write, b"1")
            time.sleep(10)
            os._exit(0)

        def read_overflow(fd, length, timeout):
            # macOS can report PTY EOF as soon as the session leader exits.
            self.assertTrue(select.select([lifetime_read], [], [], min(timeout, 2))[0])
            self.assertEqual(os.read(lifetime_read, 1), b"1")
            return b"x" * length

        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            from test_local_approval_relay import dispatch

            scenario = Scenario(root, root, dispatch())
            scenario.deadline = time.monotonic() + 5
            calls = Mock()
            calls.killpg = Mock(wraps=os.killpg)
            calls.waitpid = Mock(wraps=os.waitpid)
            with (patch("local_integration.pty.fork", side_effect=fork_pty),
                  patch("local_integration.os.execvpe", side_effect=simulate_setup),
                  patch("local_integration.terminal_read", side_effect=read_overflow),
                  patch("local_integration.os.killpg", calls.killpg),
                  patch("local_integration.os.waitpid", calls.waitpid)):
                with self.assertRaisesRegex(Denied, r"\(terminal output limit exceeded, exit zero\)"):
                    scenario.setup_terminal(())
            pid = calls.killpg.call_args.args[0]
            self.assertEqual(calls.mock_calls[:2], [call.killpg(pid, signal.SIGKILL), call.waitpid(pid, os.WNOHANG)])
            self.assertTrue(select.select([lifetime_read], [], [], 1)[0])
            self.assertEqual(os.read(lifetime_read, 1), b"")

    def run_provisioning_fixture(self, terminal_output, status, *, stdout="", credential=None):
        from test_local_approval_relay import TARGET, dispatch

        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            (root / "package.json").write_text('{"scripts":{"docker:setup":"node prompt.cjs"}}')
            (root / "prompt.cjs").write_text("const suffix = " + json.dumps(terminal_output) + ";\n"
                                              "const stdout = " + json.dumps(stdout) + ";\n"
                                              "const status = " + str(status) + ";\n" + """
const terminal = require('node:readline/promises').createInterface({
    input: process.stdin, output: process.stderr,
});
console.error('Local target: default (unix:///var/run/docker.sock), daemon local-daemon, project infrastructure, database doshka_local.');
console.error('PostgreSQL cluster: not yet identified; resources: database container absent, pgAdmin container absent.');
console.error('Setup may initialize PostgreSQL and pgAdmin, create restricted roles and prepare uuid-ossp and grants. It will not apply application migrations.');
const phrase = 'provision 12345678-1234-4234-8234-123456789abc';
terminal.question('Type "' + phrase + '" to approve: ').then((answer) => {
    terminal.close();
    process.stderr.write(suffix);
    process.stdout.write(stdout);
    process.exitCode = answer === phrase ? status : 1;
});
""")
            scenario = Scenario(root, root, dispatch())
            if credential:
                scenario.credentials["admin"] = credential
            scenario.env["PATH"] = os.environ["PATH"]
            scenario.observe = Mock(return_value={**TARGET, "fresh": True})
            scenario.setup_terminal(("provision",))
            return scenario.report

    def test_real_readline_handles_migration_and_runtime_grant_prompts(self):
        from test_local_approval_relay import MIGRATION, RUNTIME, TARGET, dispatch

        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            (root / "package.json").write_text('{"scripts":{"docker:setup":"node prompt.cjs"}}')
            payloads = {
                "migrate": {
                    **TARGET, "cluster": MIGRATION["cluster"], "volume": MIGRATION["volume"],
                    "image": MIGRATION["image"], "manifest": MIGRATION["manifest"], "address": MIGRATION["address"],
                    "started": MIGRATION["started"], "initial": True, "history": [], "hasHistory": False,
                    "pending": ["InitSchema1772654285985"],
                },
                "grant-runtime": {
                    **TARGET, "cluster": RUNTIME["cluster"], "volume": RUNTIME["volume"], "history": RUNTIME["history"],
                    "privileges": ["SELECT, INSERT, UPDATE on user, user_token and auth_session",
                                   "DELETE on user_token and auth_session"],
                },
            }
            # Mirror the Local CLI serialization in Node, independently of the Python frame builder.
            (root / "prompt.cjs").write_text("const scopes = " + json.dumps(payloads) + ";\n" + """
const {createInterface} = require('node:readline/promises');
const {createHash} = require('node:crypto');
async function run() {
    for (const [phase, scope] of Object.entries(scopes)) {
        console.error('Review the exact Local ' + phase + ' scope:\\n' + JSON.stringify(scope, null, 2));
        const digest = createHash('sha256').update(JSON.stringify(scope)).digest('hex').slice(0, 16);
        const terminal = createInterface({input: process.stdin, output: process.stderr});
        const phrase = phase + ' ' + digest;
        const answer = await terminal.question('Type "' + phrase + '" to approve: ');
        terminal.close();
        if (answer !== phrase) process.exit(1);
    }
}
run();
""")
            scenario = Scenario(root, root, dispatch())
            scenario.env["PATH"] = os.environ["PATH"]
            observed = {"migrate": MIGRATION, "grant-runtime": RUNTIME}
            def observe(phase):
                self.assertEqual(scenario.stage, {"migrate": Stage.MIGRATE, "grant-runtime": Stage.GRANT}[phase])
                return observed[phase]

            scenario.observe = Mock(side_effect=observe)
            # Provisioning is covered in the preceding Node test. Start this fixture at its migration phase.
            from local_approval_relay import Relay
            relay = Relay(dispatch())
            relay.remaining.pop(0)
            with patch("local_integration.Relay", return_value=relay):
                scenario.setup_terminal(("migrate", "grant-runtime"))
            self.assertEqual(scenario.observe.call_args_list, [
                call("migrate"), call("migrate"), call("grant-runtime"), call("grant-runtime"),
            ])


if __name__ == "__main__":
    unittest.main()
