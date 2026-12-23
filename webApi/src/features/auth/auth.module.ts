import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import {
    AUTH_CONFIG,
    type AuthConfig,
} from '../../infrastructure/config/application-config.module';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthService } from './auth.service';
import { AuthTokenService } from './services/auth-token.service';
import { AuthSessionsService } from './services/auth-sessions.service';
import { OneTimeTokenService } from './services/one-time-token.service';
import { UserTokensService } from './services/user-tokens.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../../infrastructure/email/email.module';

import { AuthSession } from './entity/auth-session.entity';
import { UserToken } from './entity/user-token.entity';

import { JwtStrategy } from './strategies/jwt-strategy';

@Module({
    imports: [
        UsersModule,
        EmailModule,
        PassportModule,
        JwtModule.registerAsync({
            inject: [AUTH_CONFIG],
            useFactory: (config: AuthConfig): JwtModuleOptions => ({
                secret: config.accessSecret,
                signOptions: { expiresIn: config.accessSeconds },
            }),
        }),
        TypeOrmModule.forFeature([AuthSession, UserToken]),
    ],
    controllers: [AuthController],
    providers: [
        AuthService,
        JwtStrategy,
        AuthTokenService,
        AuthSessionsService,
        OneTimeTokenService,
        UserTokensService,
    ],
    exports: [AuthService],
})
export class AuthModule {}
