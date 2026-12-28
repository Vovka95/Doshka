import { resolve } from 'node:path';
import { configurationDiagnostic, ConfigurationError } from './config-error';
import {
    loadRuntimeInputs,
    validateIdentity,
    required,
    strictBoolean,
    portNumber,
} from './environment.config';

const local = { APP_ENV: 'local', NODE_ENV: 'development' };
const canary = 'synthetic-private-value';

describe('environment selection', () => {
    test.each([
        ['local', 'development'],
        ['test', 'test'],
        ['production', 'production'],
    ])('%s accepts only %s', (APP_ENV, expected) => {
        expect(validateIdentity({ APP_ENV, NODE_ENV: expected })).toBe(APP_ENV);
        for (const NODE_ENV of [
            'development',
            'test',
            'production',
            undefined,
            '',
            'preview',
        ]) {
            if (NODE_ENV !== expected) {
                expect(() => validateIdentity({ APP_ENV, NODE_ENV })).toThrow(
                    'NODE_ENV',
                );
            }
        }
    });

    test.each([undefined, '', ' ', 'Local', 'preview', 'local '])(
        'invalid selector %s cannot select a file',
        (APP_ENV) => {
            const read = jest.fn(() => 'APP_ENV=local');
            expect(() => loadRuntimeInputs({ APP_ENV }, read)).toThrow(
                'APP_ENV',
            );
            expect(read).not.toHaveBeenCalled();
        },
    );

    test.each(['test', 'production'])(
        '%s never inherits Local settings',
        (APP_ENV) => {
            const read = jest.fn(() => 'PORT=4000');
            const input = { APP_ENV, NODE_ENV: APP_ENV };
            expect(loadRuntimeInputs(input, read)).toEqual(input);
            expect(() => loadRuntimeInputs({ APP_ENV }, read)).toThrow(
                'NODE_ENV',
            );
            expect(read).not.toHaveBeenCalled();
        },
    );

    test('explicit Local selection uses a fixed workspace path and process precedence', () => {
        const read = jest.fn(
            () =>
                'NODE_ENV=development\nPORT=4000\nJWT_SECRET="  literal $PORT  "',
        );
        const input = { APP_ENV: 'local', PORT: '4100' };
        const loaded = loadRuntimeInputs(input, read);
        expect(read).toHaveBeenCalledWith(
            resolve(__dirname, '../../../.env.backend'),
        );
        expect(loaded).toEqual({
            ...local,
            PORT: '4100',
            JWT_SECRET: '  literal $PORT  ',
        });
        expect(input).toEqual({ APP_ENV: 'local', PORT: '4100' });
        expect(Object.isFrozen(loaded)).toBe(true);
    });

    test('blank process setting cannot fall through to a file value', () => {
        const loaded = loadRuntimeInputs(
            { ...local, PORT: '' },
            () => 'PORT=4000',
        );
        expect(() => required(loaded, 'PORT')).toThrow('PORT');
    });

    test('a manual settings file cannot select managed capture', () => {
        expect(() =>
            loadRuntimeInputs(local, () => 'DOSHKA_MANAGED_RUNTIME=true'),
        ).toThrow('APP_ENV');
    });

    test('managed Local selects only the fixed Runtime secret', () => {
        const read = jest.fn(() => `JWT_SECRET=${canary}`);
        const input = { ...local, DOSHKA_MANAGED_RUNTIME: 'true' };
        expect(loadRuntimeInputs(input, read).JWT_SECRET).toBe(canary);
        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith('/run/secrets/local_runtime_config');
    });

    test.each(['test', 'production'])(
        '%s rejects managed selection without reading a secret',
        (APP_ENV) => {
            const read = jest.fn();
            expect(() =>
                loadRuntimeInputs(
                    {
                        APP_ENV,
                        NODE_ENV: APP_ENV,
                        DOSHKA_MANAGED_RUNTIME: 'true',
                    },
                    read,
                ),
            ).toThrow('setting forbidden for this process');
            expect(read).not.toHaveBeenCalled();
        },
    );

    test('managed Local refuses a missing secret instead of falling back to manual configuration', () => {
        const read = jest.fn(() => {
            throw Object.assign(new Error(canary), { code: 'ENOENT' });
        });
        expect(() =>
            loadRuntimeInputs(
                { ...local, DOSHKA_MANAGED_RUNTIME: 'true' },
                read,
            ),
        ).toThrow('cannot load Local configuration');
        expect(read).toHaveBeenCalledTimes(1);
    });

    test.each([
        'MIGRATION_DATABASE_URL',
        'POSTGRES_PASSWORD',
        'DOSHKA_DB_ADMIN_SECRET',
    ])('managed Runtime rejects %s in the secret', (key) => {
        expect(() =>
            loadRuntimeInputs(
                { ...local, DOSHKA_MANAGED_RUNTIME: 'true' },
                () => `${key}=${canary}`,
            ),
        ).toThrow('setting forbidden for this process');
    });

    test('managed credential fields cannot be overridden by process bindings', () => {
        expect(() =>
            loadRuntimeInputs(
                {
                    ...local,
                    DOSHKA_MANAGED_RUNTIME: 'true',
                    DATABASE_URL: canary,
                },
                () => 'DATABASE_SSL=false',
            ),
        ).toThrow('setting forbidden for this process');
    });

    test.each(['APP_ENV=test', 'NODE_ENV=production'])(
        'Local file conflict %s',
        (line) => {
            expect(() => loadRuntimeInputs(local, () => line)).toThrow(
                ConfigurationError,
            );
        },
    );

    test('only an absent file permits process-only Local operation', () => {
        const missing = Object.assign(new Error(), { code: 'ENOENT' });
        expect(
            loadRuntimeInputs(local, () => {
                throw missing;
            }),
        ).toEqual(local);
        expect(() =>
            loadRuntimeInputs(local, () => {
                throw new Error(canary);
            }),
        ).toThrow(ConfigurationError);
    });
});

describe('strict setting parsers', () => {
    test('preserves original material and rejects blanks', () => {
        expect(required({ JWT_SECRET: '  key  ' }, 'JWT_SECRET')).toBe(
            '  key  ',
        );
        for (const JWT_SECRET of [undefined, '', '  ']) {
            expect(() => required({ JWT_SECRET }, 'JWT_SECRET')).toThrow(
                'JWT_SECRET',
            );
        }
    });
    test('exact boolean literals only', () => {
        expect(strictBoolean({ DATABASE_SSL: 'false' }, 'DATABASE_SSL')).toBe(
            false,
        );
        expect(strictBoolean({ DATABASE_SSL: 'true' }, 'DATABASE_SSL')).toBe(
            true,
        );
        for (const DATABASE_SSL of [
            undefined,
            '',
            'True',
            'FALSE',
            '0',
            '1',
            ' true',
        ]) {
            expect(() =>
                strictBoolean({ DATABASE_SSL }, 'DATABASE_SSL'),
            ).toThrow('DATABASE_SSL');
        }
    });
    test('canonical listener ports in range', () => {
        expect(portNumber({ PORT: '1' })).toBe(1);
        expect(portNumber({ PORT: '65535' })).toBe(65535);
        for (const PORT of [
            undefined,
            '',
            '0',
            '-1',
            '01',
            '1.0',
            '1e3',
            ' 1',
            '65536',
        ]) {
            expect(() => portNumber({ PORT })).toThrow('PORT');
        }
    });
});

test('diagnostics expose only safe names and reasons', () => {
    for (const check of [
        () => validateIdentity({ APP_ENV: canary }),
        () => portNumber({ PORT: canary }),
        () =>
            loadRuntimeInputs(local, () => {
                throw new Error(canary);
            }),
    ]) {
        expect(check).toThrow(ConfigurationError);
        try {
            check();
        } catch (error) {
            expect(configurationDiagnostic(error)).toMatch(/APP_ENV|PORT/);
            expect(configurationDiagnostic(error)).not.toContain(canary);
            expect(String(error)).not.toContain(canary);
        }
    }
    expect(configurationDiagnostic(new Error(canary))).not.toContain(canary);
});
