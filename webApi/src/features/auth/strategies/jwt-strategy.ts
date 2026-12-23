import { Inject, Injectable } from '@nestjs/common';
import {
    AUTH_CONFIG,
    type AuthConfig,
} from '../../../infrastructure/config/application-config.module';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { AccessTokenPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(@Inject(AUTH_CONFIG) authConfig: AuthConfig) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            secretOrKey: authConfig.accessSecret,
        });
    }

    validate(payload: AccessTokenPayload): AccessTokenPayload {
        return { sub: payload.sub };
    }
}
