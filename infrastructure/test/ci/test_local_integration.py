import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, call

from local_approval_relay import Denied, PHASES
from local_integration import APP_IMAGES, MIGRATION_IMAGE, Scenario, VOLUMES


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
        with self.assertRaisesRegex(Denied, "Volume ownership changed"):
            Scenario.stop(scenario)
        scenario.npm.assert_not_called()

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


@unittest.skipUnless(shutil.which("npm") and shutil.which("node"), "requires existing Node and npm")
class TerminalProcessTest(unittest.TestCase):
    def test_public_npm_shape_through_real_node_readline(self):
        from test_local_approval_relay import TARGET, dispatch

        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            (root / "package.json").write_text('{"scripts":{"docker:setup":"node prompt.cjs"}}')
            (root / "prompt.cjs").write_text("""
const terminal = require('node:readline/promises').createInterface({
    input: process.stdin, output: process.stderr,
});
console.error('Local target: default (unix:///var/run/docker.sock), daemon local-daemon, project infrastructure, database doshka_local.');
console.error('PostgreSQL cluster: not yet identified; resources: database container absent, pgAdmin container absent.');
console.error('Setup may initialize PostgreSQL and pgAdmin, create restricted roles and prepare uuid-ossp and grants. It will not apply application migrations.');
const phrase = 'provision 12345678-1234-4234-8234-123456789abc';
terminal.question('Type "' + phrase + '" to approve: ').then((answer) => {
    terminal.close();
    process.exitCode = answer === phrase ? 0 : 1;
});
""")
            scenario = Scenario(root, root, dispatch())
            scenario.env["PATH"] = os.environ["PATH"]
            scenario.observe = Mock(return_value={**TARGET, "fresh": True})
            scenario.setup_terminal(("provision",))


if __name__ == "__main__":
    unittest.main()
