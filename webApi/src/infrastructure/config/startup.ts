import type { EnvironmentInputs } from './config.types';
import { loadRuntimeInputs } from './environment.config';
import {
    startupConfig,
    type RuntimePolicy,
    type StartupConfig,
} from './runtime.config';

export async function startRuntime(
    input: EnvironmentInputs,
    initialize: (config: StartupConfig) => Promise<void>,
    trusted?: RuntimePolicy,
    readLocal?: (path: string) => string,
): Promise<void> {
    const config = startupConfig(loadRuntimeInputs(input, readLocal), trusted);
    await initialize(config);
}
