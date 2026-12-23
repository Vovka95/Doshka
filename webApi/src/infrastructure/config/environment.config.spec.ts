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
