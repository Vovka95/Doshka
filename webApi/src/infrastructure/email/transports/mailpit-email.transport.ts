import { createTransport } from 'nodemailer';
import type {
    EmailDelivery,
    EmailMessage,
    EmailTransport,
} from '../email-transport';

export class MailpitEmailTransport implements EmailTransport {
    private readonly smtp = createTransport({
        host: 'mailpit',
        port: 1025,
        secure: false,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
        logger: false,
        debug: false,
    });

    async send(message: EmailMessage): Promise<EmailDelivery> {
        try {
            const { messageId } = await this.smtp.sendMail(message);
            return { data: { id: messageId }, error: null };
        } catch {
            // SMTP errors can contain addresses or message content.
            return { data: null, error: 'Email capture failed' };
        }
    }
}
