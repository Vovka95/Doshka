import type { CookieOptions, Request, Response } from 'express';
import type { AuthConfig } from '../../../infrastructure/config/application-config.module';

const REFRESH_COOKIE = 'refresh_token';

function refreshCookieScope(config: AuthConfig): CookieOptions {
    return {
        httpOnly: true,
        secure: config.secure,
        sameSite: config.production ? 'none' : 'lax',
        path: '/api/auth',
        domain: config.domain,
    };
}

export const setRefreshCookie = (
    res: Response,
    token: string,
    config: AuthConfig,
) => {
    res.cookie(REFRESH_COOKIE, token, {
        ...refreshCookieScope(config),
        maxAge: config.refreshSeconds * 1000,
    });
};

export const clearRefreshCookie = (res: Response, config: AuthConfig) => {
    res.clearCookie(REFRESH_COOKIE, refreshCookieScope(config));
};

export const getRefreshCookie = (req: Request) =>
    req.cookies?.[REFRESH_COOKIE] as string | undefined;
