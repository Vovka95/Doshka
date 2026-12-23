import { randomBytes, randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { DataSource, type QueryRunner } from 'typeorm';
import type { Request } from 'express';
import { AppModule } from 'src/app.module';
import { AuthService } from 'src/features/auth/auth.service';
import { CleanupService } from 'src/infrastructure/cleanup/cleanup.service';
import { startRuntime } from 'src/infrastructure/config/startup';
import { EMAIL_TRANSPORT } from 'src/infrastructure/email/email-transport';
import type { FakeEmailTransport } from 'src/infrastructure/email/transports/fake-email.transport';
import {
    assertFixtureSession,
    checkFixtureBeforeStartup,
    fixturePolicy,
} from './live-target';

const deniedOperations = {
    'create schema': 'CREATE SCHEMA fixture_denied',
    'create table': 'CREATE TABLE public.fixture_denied (id integer)',
    'alter application table':
        'ALTER TABLE public."user" ADD COLUMN denied integer',
    'drop application table': 'DROP TABLE public.auth_session',
    'create temporary table': 'CREATE TEMP TABLE fixture_denied (id integer)',
    'truncate sessions': 'TRUNCATE public.auth_session',
    'delete users': 'DELETE FROM public."user" WHERE false',
    'assume Migration': 'SET ROLE fixture_migration',
    'read migration history': 'SELECT id FROM public.migrations',
    'modify migration history': 'DELETE FROM public.migrations WHERE false',
};

async function verifyPrivileges(runner: QueryRunner) {
    const [{ restricted }] = (await runner.query(
        `SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
            AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member = roles.oid)
            AND NOT EXISTS (
                SELECT FROM pg_catalog.pg_tables
                WHERE schemaname = 'public' AND tableowner = current_user
            ) AS restricted
         FROM pg_catalog.pg_roles AS roles WHERE rolname = current_user`,
    )) as { restricted: boolean }[];
    expect(restricted).toBe(true);
    for (const [label, sql] of Object.entries(deniedOperations)) {
        await runner.startTransaction();
        try {
            let code: unknown;
            try {
                await runner.query(sql);
            } catch (error) {
                code = (error as { code?: string }).code;
            }
            expect({ operation: label, code }).toEqual({
                operation: label,
                code: '42501',
            });
        } finally {
            await runner.rollbackTransaction();
        }
    }
}

function mailProof(
    mail: FakeEmailTransport,
    kind: 'confirm-email' | 'reset-password',
) {
    const messages = mail.inspect();
    const html = messages.at(-1)?.html ?? '';
    const pattern = new RegExp(`/auth/${kind}\\?token&#x3D;([^"]+)"`);
    const proof = html.match(pattern)?.[1];
    if (!proof) throw new Error(`Expected a synthetic ${kind} email.`);
    return decodeURIComponent(proof);
}

test('Runtime denies privileged operations and supports auth and cleanup', async () => {
    const target = fixturePolicy(process.env, 'runtime');
    const frontend = 'http://db-fixture.example.invalid';
    const input = {
        ...process.env,
        PORT: '4000',
        FRONTEND_ORIGIN: frontend,
        COOKIE_SECURE: 'false',
        MAIL_MODE: 'fake',
        JWT_SECRET: randomBytes(32).toString('hex'),
        JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
        JWT_EXPIRES_IN: '15m',
        JWT_REFRESH_EXPIRES_IN: '24h',
    };
    await startRuntime(
        input,
        async (config) => {
            await checkFixtureBeforeStartup(config.database, target);
            const app = await NestFactory.create(AppModule.register(config), {
                abortOnError: false,
                logger: false,
            });
            try {
                await app.init();
                const runner = app.get(DataSource).createQueryRunner();
                try {
                    await assertFixtureSession(runner, target);
                    await verifyPrivileges(runner);

                    const auth = app.get(AuthService);
                    const mail = app.get<FakeEmailTransport>(EMAIL_TRANSPORT);
                    const request = { headers: {} } as Request;
                    const email = `fixture-user-${randomUUID()}@example.invalid`;
                    const password = 'Fixture-Password-39!';
                    const newPassword = 'Fixture-New-Password-39!';
                    await auth.signup({
                        email,
                        firstName: 'Synthetic',
                        lastName: 'Fixture',
                        password,
                        confirmPassword: password,
                    });
                    await auth.confirmEmail(mailProof(mail, 'confirm-email'));
                    const { user, refreshToken } = await auth.login(
                        { email, password },
                        request,
                    );
                    expect(user.email).toBe(email);
                    const refreshed = await auth.refreshTokens(refreshToken);
                    expect(Boolean(refreshed.accessToken)).toBe(true);

                    await auth.forgotPassword(email);
                    await auth.resetPassword({
                        token: mailProof(mail, 'reset-password'),
                        password: newPassword,
                        confirmPassword: newPassword,
                    });
                    await expect(
                        auth.login({ email, password }, request),
                    ).rejects.toMatchObject({
                        status: 401,
                    });
                    const active = await auth.login(
                        { email, password: newPassword },
                        request,
                    );
                    expect(active.user.id).toBe(user.id);
                    await expect(
                        auth.refreshTokens(refreshed.refreshToken),
                    ).rejects.toMatchObject({
                        status: 403,
                    });

                    const [oldSession] = (await runner.query(
                        `INSERT INTO public.auth_session ("userId", "refreshTokenHash", "expiresAt", "createdAt")
                     VALUES ($1, 'synthetic', now() - interval '1 day', now() - interval '8 days')
                     RETURNING id`,
                        [user.id],
                    )) as { id: string }[];
                    const [oldToken] = (await runner.query(
                        `INSERT INTO public.user_token ("userId", "type", "tokenHash", "expiresAt", "createdAt")
                     VALUES ($1, 'EMAIL_CONFIRM', $2, now() - interval '1 day', now() - interval '8 days')
                     RETURNING id`,
                        [user.id, randomUUID()],
                    )) as { id: string }[];
                    await app.get(CleanupService).handleDailyCleanup();
                    const [{ removed, retained }] = (await runner.query(
                        `SELECT NOT EXISTS (SELECT FROM public.auth_session WHERE id = $1)
                        AND NOT EXISTS (SELECT FROM public.user_token WHERE id = $2) AS removed,
                        EXISTS (SELECT FROM public.auth_session
                            WHERE "userId" = $3 AND "revokedAt" IS NULL) AS retained`,
                        [oldSession.id, oldToken.id, user.id],
                    )) as { removed: boolean; retained: boolean }[];
                    expect({ removed, retained }).toEqual({
                        removed: true,
                        retained: true,
                    });
                } finally {
                    await runner.release();
                }
            } finally {
                await app.close();
            }
        },
        {
            database: target,
            origin: {
                environment: 'test',
                frontend,
                secure: false,
                reservedProductionDomain: 'doshka.app',
            },
        },
    );
});
