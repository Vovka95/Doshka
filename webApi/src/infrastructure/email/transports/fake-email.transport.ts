import type {
    EmailDelivery,
    EmailMessage,
    EmailTransport,
} from '../email-transport';

export class FakeEmailTransport implements EmailTransport {
    private readonly messages: Readonly<EmailMessage & { id: string }>[] = [];
    private failOnNextSend = false;

    inspect() {
        return [...this.messages];
    }

    reset() {
        this.messages.length = 0;
        this.failOnNextSend = false;
    }

    failNextSend() {
        this.failOnNextSend = true;
    }

    send(message: EmailMessage): Promise<EmailDelivery> {
        if (this.failOnNextSend) {
            this.failOnNextSend = false;
            return Promise.resolve({
                data: null,
                error: 'Simulated delivery failure',
            });
        }
        const id = `fake-${this.messages.length + 1}`;
        this.messages.push(Object.freeze({ ...message, id }));
        return Promise.resolve({ data: { id }, error: null });
    }
}
