import { Module, type DynamicModule } from '@nestjs/common';
import type { RuntimeConfig } from './runtime.config';

export const AUTH_CONFIG = Symbol('Auth configuration');
export const DATABASE_CONFIG = Symbol('Runtime database configuration');
export const MAIL_CONFIG = Symbol('Mail configuration');

export type AuthConfig = RuntimeConfig['auth'];
export type MailConfig = RuntimeConfig['mail'] &
    Pick<RuntimeConfig, 'frontend'>;

@Module({})
export class ApplicationConfigModule {
    static register(config: RuntimeConfig): DynamicModule {
        const mail: MailConfig = Object.freeze({
            ...config.mail,
            frontend: config.frontend,
        });
        return {
            module: ApplicationConfigModule,
            global: true,
            providers: [
                { provide: AUTH_CONFIG, useValue: config.auth },
                { provide: DATABASE_CONFIG, useValue: config.database },
                { provide: MAIL_CONFIG, useValue: mail },
            ],
            exports: [AUTH_CONFIG, DATABASE_CONFIG, MAIL_CONFIG],
        };
    }
}
