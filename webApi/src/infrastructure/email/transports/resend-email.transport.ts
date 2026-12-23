import { Resend } from 'resend';
import type { EmailMessage, EmailTransport } from '../email-transport';

export class ResendEmailTransport implements EmailTransport {
    private readonly resend: Resend;

    constructor(key: string) {
        this.resend = new Resend(key);
    }

    send(message: EmailMessage) {
        return this.resend.emails.send(message);
    }

    getEmailById(id: string) {
        return this.resend.emails.get(id);
    }
}
