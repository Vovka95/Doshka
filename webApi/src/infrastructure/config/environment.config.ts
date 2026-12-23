import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

import { ConfigurationError } from './config-error';
import type { Environment, EnvironmentInputs, Setting } from './config.types';

export function required(input: EnvironmentInputs, key: Setting): string {
    const value = input[key];
    if (!value?.trim()) {
        throw new ConfigurationError(key, 'required setting missing');
    }
    return value;
}

export function strictBoolean(input: EnvironmentInputs, key: Setting): boolean {
    const value = required(input, key);
    if (value !== 'true' && value !== 'false') {
        throw new ConfigurationError(key, 'expected true or false');
    }
    return value === 'true';
}

export function portNumber(input: EnvironmentInputs): number {
    const value = required(input, 'PORT');
    if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
        throw new ConfigurationError(
            'PORT',
            'expected a decimal port from 1 to 65535',
        );
    }
    return Number(value);
}

function selectEnvironment(input: EnvironmentInputs): Environment {
    const environment = required(input, 'APP_ENV');
    if (
        environment !== 'local' &&
        environment !== 'test' &&
        environment !== 'production'
    ) {
        throw new ConfigurationError('APP_ENV', 'unsupported environment');
    }
    return environment;
}

export function validateIdentity(input: EnvironmentInputs): Environment {
    const environment = selectEnvironment(input);
    const expected = environment === 'local' ? 'development' : environment;
    if (required(input, 'NODE_ENV') !== expected) {
        throw new ConfigurationError('NODE_ENV', 'incompatible environment');
    }
    return environment;
}

type ReadFile = (path: string) => string;

function localSettings(read: ReadFile): EnvironmentInputs {
    // Both src/infrastructure/config and dist/infrastructure/config share this root.
    const path = resolve(__dirname, '../../../.env.backend');
    let contents: string;
    try {
        contents = read(path);
    } catch (error: unknown) {
        if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 'ENOENT'
        ) {
            return {};
        }
        throw new ConfigurationError(
            'APP_ENV',
            'cannot load Local configuration',
        );
    }

    try {
        return parseEnv(contents);
    } catch {
        throw new ConfigurationError(
            'APP_ENV',
            'cannot load Local configuration',
        );
    }
}

export function loadRuntimeInputs(
    processInput: EnvironmentInputs,
    read: ReadFile = (path) => readFileSync(path, 'utf8'),
): EnvironmentInputs {
    const environment = selectEnvironment(processInput);
    const file: EnvironmentInputs =
        environment === 'local' ? localSettings(read) : {};
    if (file.APP_ENV !== undefined && file.APP_ENV !== 'local') {
        throw new ConfigurationError(
            'APP_ENV',
            'conflicting Local file identity',
        );
    }
    if (file.NODE_ENV !== undefined && file.NODE_ENV !== 'development') {
        throw new ConfigurationError(
            'NODE_ENV',
            'conflicting Local file identity',
        );
    }
    const inputs = Object.freeze({ ...file, ...processInput });
    validateIdentity(inputs);
    return inputs;
}
