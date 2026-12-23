import { EmailService } from 'src/infrastructure/email/email.service';
import { FakeEmailTransport } from 'src/infrastructure/email/transports/fake-email.transport';
import { mailProof } from './fixture-mail-proof';

test.each([
    ['confirm-email', 'sendEmailConfirmation'],
    ['reset-password', 'sendResetPasswordEmail'],
] as const)(
    'extracts the proof from the rendered %s link',
    async (kind, send) => {
        const mail = new FakeEmailTransport();
        const service = new EmailService(
            { mode: 'fake', frontend: 'https://app.example.invalid' },
            mail,
        );
        const proof = 'synthetic+/=proof';
        await service[send]('person@example.invalid', proof, 'Synthetic');

        expect(mailProof(mail, kind)).toBe(proof);
    },
);

test('requires the requested email action', async () => {
    const mail = new FakeEmailTransport();
    const service = new EmailService(
        { mode: 'fake', frontend: 'https://app.example.invalid' },
        mail,
    );
    await service.sendEmailConfirmation(
        'person@example.invalid',
        'synthetic',
        'Synthetic',
    );

    expect(() => mailProof(mail, 'reset-password')).toThrow(
        'Expected a synthetic reset-password email.',
    );
});
