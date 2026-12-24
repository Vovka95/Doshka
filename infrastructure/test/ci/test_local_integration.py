import hashlib
import io
import json
import os
import shutil
import tarfile
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, call, patch

from local_approval_relay import Denied, PHASES
from local_integration import (
    APP_IMAGES, COMPILED, MIGRATION_IMAGE, SETUP_TERMINAL_LIMIT, Scenario, VOLUMES,
    classify_setup_terminal, compiled_digest,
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

    def test_privileged_schema_probe_uses_trusted_sql_instead_of_candidate_sql(self):
        candidate = self.root / "infrastructure/postgres"
        candidate.mkdir(parents=True)
        (candidate / "local-schema-state.sql").write_text("CANDIDATE_SQL")
        self.scenario.database = Mock(return_value='{"state":"unapplied"}')
        self.assertEqual(self.scenario.schema()["state"], "unapplied")
        sql = self.scenario.database.call_args.args[0]
        self.assertIn("pg_control_system()", sql)
        self.assertNotIn("CANDIDATE_SQL", sql)

    def test_approval_subprocess_uses_remaining_prompt_budget(self):
        self.scenario.prompt_deadline = time.monotonic() + 0.05
        with self.assertRaisesRegex(Denied, "timed out"):
            self.scenario.command("Synthetic observation", ["/usr/bin/env", "sleep", "2"])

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
        report = self.run_provisioning_fixture("Starting managed Local PostgreSQL only.\n", 0)
        self.assertIn("Local setup terminal diagnostics (PostgreSQL startup).", report)

    def test_bounded_terminal_read(self):
        with patch("local_integration.terminal_read", side_effect=[b"x" * SETUP_TERMINAL_LIMIT, b"x"]) as read:
            self.assertEqual(classify_setup_terminal(123, time.monotonic() + 5),
                             (("terminal output limit exceeded",), False))
        self.assertEqual([entry.args[1] for entry in read.call_args_list], [SETUP_TERMINAL_LIMIT + 1, 1])

    def test_terminal_timeout_after_partial_read(self):
        with patch("local_integration.terminal_read", side_effect=[b"partial", Denied("synthetic-secret")]):
            self.assertEqual(classify_setup_terminal(123, time.monotonic() + 5), (("terminal timeout",), False))

    def run_provisioning_fixture(self, terminal_output, status):
        from test_local_approval_relay import TARGET, dispatch

        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            (root / "package.json").write_text('{"scripts":{"docker:setup":"node prompt.cjs"}}')
            (root / "prompt.cjs").write_text("const suffix = " + json.dumps(terminal_output) + ";\n"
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
    process.exitCode = answer === phrase ? status : 1;
});
""")
            scenario = Scenario(root, root, dispatch())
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
            scenario.observe = Mock(side_effect=observed.__getitem__)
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
