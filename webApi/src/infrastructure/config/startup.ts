import type { INestApplication } from '@nestjs/common';
import type { EnvironmentInputs } from './config.types';
import { loadRuntimeInputs } from './environment.config';
import {
    runtimeConfig,
    type RuntimePolicy,
    type RuntimeConfig,
} from './runtime.config';

export async function startRuntime(
    input: EnvironmentInputs,
    initialize: (config: RuntimeConfig) => Promise<void>,
    trusted?: RuntimePolicy,
    readLocal?: (path: string) => string,
): Promise<void> {
    const config = runtimeConfig(loadRuntimeInputs(input, readLocal), trusted);
    await initialize(config);
}

export async function startApplication(
    app: Pick<INestApplication, 'listen' | 'close'>,
    port: number,
    configure: () => void,
): Promise<void> {
    try {
        configure();
        await app.listen(port);
    } catch (error: unknown) {
        try {
            await app.close();
        } catch {
            // Preserve the startup failure and keep shutdown details out of diagnostics.
        }
        throw error;
    }
}
