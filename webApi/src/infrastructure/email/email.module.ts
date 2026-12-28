import { Module } from '@nestjs/common';

import {
    MAIL_CONFIG,
    type MailConfig,
} from '../config/application-config.module';
import { ConfigurationError } from '../config/config-error';
import { EmailService } from './email.service';
import { EMAIL_TRANSPORT, type EmailTransport } from './email-transport';
import { CaptureEmailTransport } from './transports/capture-email.transport';
import { FakeEmailTransport } from './transports/fake-email.transport';
import { MailpitEmailTransport } from './transports/mailpit-email.transport';
import { ResendEmailTransport } from './transports/resend-email.transport';

@Module({
    providers: [
        {
            provide: EMAIL_TRANSPORT,
            inject: [MAIL_CONFIG],
            useFactory: (config: MailConfig): EmailTransport => {
                switch (config.mode) {
                    case 'mailpit':
                        return new MailpitEmailTransport();
                    case 'capture':
                        return new CaptureEmailTransport();
                    case 'fake':
                        return new FakeEmailTransport();
                    case 'resend':
                        return new ResendEmailTransport(config.key);
                    default:
                        throw new ConfigurationError(
                            'MAIL_MODE',
                            'unsupported mail adapter',
                        );
                }
            },
        },
        EmailService,
    ],
    exports: [EmailService],
})
export class EmailModule {}
