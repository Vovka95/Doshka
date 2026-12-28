import { Inject, Injectable, Logger } from '@nestjs/common';
import {
    MAIL_CONFIG,
    type MailConfig,
} from '../config/application-config.module';
import { EMAIL_TRANSPORT, type EmailTransport } from './email-transport';
import { join } from 'path';

import { renderEmailTemplate } from './utils/email-templates';

@Injectable()
export class EmailService {
    private readonly templateDir: string;
    private readonly logger = new Logger(EmailService.name);

    constructor(
        @Inject(MAIL_CONFIG) private readonly config: MailConfig,
        @Inject(EMAIL_TRANSPORT) private readonly transport: EmailTransport,
    ) {
        this.templateDir = join(__dirname, 'templates');
    }

    private get frontendOrigin() {
        return this.config.frontend;
    }

    private get from() {
        return `Doshka Team <${'sender' in this.config ? this.config.sender : 'sender@example.invalid'}>`;
    }

    async getEmailById(id: string) {
        return this.transport.getEmailById?.(id) ?? null;
    }

    async sendEmailConfirmation(to: string, token: string, firstName: string) {
        const confirmEmailUrl = `${this.frontendOrigin}/auth/confirm-email?token=${encodeURIComponent(token)}`;

        const html = await renderEmailTemplate(
            this.templateDir,
            'confirm-email',
            {
                confirmEmailUrl,
                firstName,
            },
        );

        const { data, error } = await this.transport.send({
            from: this.from,
            to,
            subject: 'Confirm your email',
            html,
            ...(this.config.mode === 'mailpit' && {
                text: `Confirm your email: ${confirmEmailUrl}`,
            }),
        });

        if (error) {
            this.logger.error('Failed to send confirmation email', error);
            return null;
        }

        return data;
    }

    async sendResetPasswordEmail(to: string, token: string, firstName: string) {
        const resetPasswordUrl = `${this.frontendOrigin}/auth/reset-password?token=${encodeURIComponent(token)}`;

        const html = await renderEmailTemplate(
            this.templateDir,
            'reset-password',
            {
                resetPasswordUrl,
                firstName,
            },
        );

        const { data, error } = await this.transport.send({
            from: this.from,
            to,
            subject: 'Reset your Doshka password',
            html,
            ...(this.config.mode === 'mailpit' && {
                text: `Reset your Doshka password: ${resetPasswordUrl}`,
            }),
        });

        if (error) {
            this.logger.error('Failed to send reset password email', error);
            return null;
        }

        return data;
    }
}
