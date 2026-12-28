import type { GetEmailResponse } from 'resend';

export const EMAIL_TRANSPORT = Symbol('Email transport');

export interface EmailMessage {
    readonly from: string;
    readonly to: string;
    readonly subject: string;
    readonly html: string;
    readonly text?: string;
}

export type EmailDelivery =
    | { data: { id: string }; error: null }
    | { data: null; error: unknown };

export interface EmailTransport {
    send(message: EmailMessage): Promise<EmailDelivery>;
    getEmailById?(id: string): Promise<GetEmailResponse>;
}
