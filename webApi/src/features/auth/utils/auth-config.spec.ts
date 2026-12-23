import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import { setRefreshCookie, clearRefreshCookie } from './auth-cookies.utils';
import {
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
} from './jwt-token.utils';

import { AuthTokenService } from '../services/auth-token.service';
import type { AuthSessionsService } from '../services/auth-sessions.service';
import type { AuthSession } from '../entity/auth-session.entity';

// Jest does not resolve the application's src/ aliases. Reuse the real helpers
// while keeping the persistence module and its entity graph out of this suite.
jest.mock(
    'src/common/utils',
    () =>
        jest.requireActual<typeof import('../../../common/utils')>(
            '../../../common/utils',
        ),
    { virtual: true },
);
jest.mock(
    'src/common/errors/throw-api-error',
    () =>
        jest.requireActual<
            typeof import('../../../common/errors/throw-api-error')
        >('../../../common/errors/throw-api-error'),
    { virtual: true },
);
jest.mock('../services/auth-sessions.service', () => ({
    AuthSessionsService: class {},
}));

const auth = {
    accessSecret: 'a'.repeat(32),
    refreshSecret: 'b'.repeat(32),
    accessSeconds: 900,
    refreshSeconds: 86400,
    production: false,
    secure: false,
    domain: undefined,
};

test.each([false, true])(
    'refresh cookie creation and clearing share scope (production=%s)',
    (production) => {
        const cookie = jest.fn(),
            clearCookie = jest.fn();
        const res = { cookie, clearCookie } as unknown as Response;
        const domain = production ? 'api.example.invalid' : undefined;
        const config = { ...auth, production, secure: production, domain };
        setRefreshCookie(res, 'synthetic', config);
        clearRefreshCookie(res, config);
        const scope = {
            httpOnly: true,
            path: '/api/auth',
            secure: production,
            sameSite: production ? 'none' : 'lax',
            domain,
        };
        expect(cookie).toHaveBeenCalledWith('refresh_token', 'synthetic', {
            ...scope,
            maxAge: 86400000,
        });
        expect(clearCookie).toHaveBeenCalledWith('refresh_token', scope);
    },
);

test('signing uses normalized seconds and independent keys, preserving refresh rotation identifiers', async () => {
    const jwt = new JwtService();
    const access = await generateAccessToken(jwt, auth, { sub: 'synthetic' });
    const payload = { sub: 'synthetic', sid: 'session' };
    const refresh = await generateRefreshToken(jwt, auth, payload);
    const claims = jwt.verify<{ iat: number; exp: number }>(access, {
        secret: auth.accessSecret,
    });
    expect(claims.exp - claims.iat).toBe(900);
    const verified = await verifyRefreshToken(jwt, auth, refresh);
    expect(verified).toMatchObject(payload);
    const decoded = jwt.decode<{ iat: number; exp: number; jti: string }>(
        refresh,
    );
    expect(decoded.exp - decoded.iat).toBe(86400);
    expect(decoded.jti).toBeTruthy();
    await expect(verifyRefreshToken(jwt, auth, access)).rejects.toThrow();
});

test('issuance stores a 24-hour deadline and rotation does not replace the session', async () => {
    const issuedAt = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(issuedAt);
    try {
        const createSession = jest.fn((session: Partial<AuthSession>) =>
            Promise.resolve(session),
        );
        const findById = jest.fn();
        const rotateSession = jest.fn().mockResolvedValue(true);
        const service = new AuthTokenService(new JwtService(), auth, {
            createSession,
            findById,
            rotateSession,
        } as unknown as AuthSessionsService);
        const { refreshToken } = await service.issue('synthetic');
        const session = createSession.mock.calls[0][0];
        expect(session.expiresAt).toEqual(new Date(issuedAt + 86400000));
        findById.mockResolvedValue(session);
        const next = await service.refresh(refreshToken);
        expect(next.refreshToken).not.toBe(refreshToken);
        expect(createSession).toHaveBeenCalledTimes(1);
        expect(rotateSession).toHaveBeenCalledWith(
            session.id,
            session.refreshTokenHash,
            expect.any(String),
        );
    } finally {
        now.mockRestore();
    }
});
