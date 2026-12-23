import type { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';

import type { AuthConfig } from '../../../infrastructure/config/application-config.module';
import type {
    AccessTokenPayload,
    RefreshTokenPayload,
} from '../interfaces/jwt-payload.interface';

export const generateAccessToken = (
    jwtService: JwtService,
    config: AuthConfig,
    payload: AccessTokenPayload,
) =>
    jwtService.signAsync(payload, {
        secret: config.accessSecret,
        expiresIn: config.accessSeconds,
    });

export const generateRefreshToken = (
    jwtService: JwtService,
    config: AuthConfig,
    payload: RefreshTokenPayload,
) =>
    jwtService.signAsync(payload, {
        secret: config.refreshSecret,
        expiresIn: config.refreshSeconds,
        jwtid: randomUUID(),
    });

export const verifyRefreshToken = (
    jwtService: JwtService,
    config: AuthConfig,
    refreshToken: string,
) =>
    jwtService.verifyAsync<RefreshTokenPayload>(refreshToken, {
        secret: config.refreshSecret,
    });
