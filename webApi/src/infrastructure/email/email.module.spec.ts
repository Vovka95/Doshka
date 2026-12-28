import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { Resend } from 'resend';
import {
    MAIL_CONFIG,
    type MailConfig,
} from '../config/application-config.module';
import { EmailModule } from './email.module';
import { EmailService } from './email.service';
import { EMAIL_TRANSPORT, type EmailMessage } from './email-transport';
import { FakeEmailTransport } from './transports/fake-email.transport';

jest.mock('resend', () => ({ Resend: jest.fn() }));
jest.mock('node:fs/promises', () => ({
    ...jest.requireActual<typeof fs>('node:fs/promises'),
    rename: jest.fn(jest.requireActual<typeof fs>('node:fs/promises').rename),
}));

const frontend = 'http://localhost:5173';
const sender = 'test-sender@example.invalid';
const recipient = 'test-recipient@example.invalid';
const proof = 'synthetic +/&?';
let logSpy: jest.SpiedFunction<Logger['log']>;
let errorSpy: jest.SpiedFunction<Logger['error']>;

function createModule(config: MailConfig) {
    return Test.createTestingModule({ imports: [EmailModule] })
        .useMocker((token) => (token === MAIL_CONFIG ? config : undefined))
        .compile();
}

beforeEach(() => {
    errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
    logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
    jest.mocked(Resend).mockReset();
});

afterEach(() => jest.restoreAllMocks());

test('capture writes both messages privately, fails closed, and removes its mailbox on shutdown', async () => {
    const app = await createModule({ mode: 'capture', frontend, sender });
    let directory = '';
    try {
        await app.init();
        const prefix = 'Email capture directory: ';
        const notice = logSpy.mock.calls
            .map(([message]: [unknown, ...unknown[]]) => message)
            .find(
                (message): message is string =>
                    typeof message === 'string' && message.startsWith(prefix),
            );
        expect(notice).toBeDefined();
        directory = notice!.slice(prefix.length);
        expect((await fs.stat(directory)).mode & 0o777).toBe(0o700);

        const service = app.get(EmailService);
        const confirmation = await service.sendEmailConfirmation(
            recipient,
            proof,
            'Synthetic',
        );
        const reset = await service.sendResetPasswordEmail(
            recipient,
            proof,
            'Synthetic',
        );
        expect(confirmation).toEqual({
            id: expect.any(String) as jest.AsymmetricMatcher,
        });
        expect(reset).toEqual({
            id: expect.any(String) as jest.AsymmetricMatcher,
        });
        expect(confirmation).not.toEqual(reset);

        for (const [result, subject, route] of [
            [confirmation, 'Confirm your email', 'confirm-email'],
            [reset, 'Reset your Doshka password', 'reset-password'],
        ] as const) {
            const file = join(directory, `${result!.id}.json`);
            expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
            expect(
                JSON.parse(await fs.readFile(file, 'utf8')) as EmailMessage,
            ).toEqual({
                from: `Doshka Team <${sender}>`,
                to: recipient,
                subject,
                html: expect.stringContaining(
                    `${frontend}/auth/${route}?token&#x3D;${encodeURIComponent(proof)}`,
                ) as jest.AsymmetricMatcher,
            });
        }

        jest.mocked(fs.rename).mockRejectedValueOnce(
            new Error('synthetic disk failure'),
        );
        await expect(
            service.sendEmailConfirmation(recipient, proof, 'Synthetic'),
        ).resolves.toBeNull();
        expect((await fs.readdir(directory)).sort()).toEqual(
            [confirmation, reset]
                .map((message) => `${message!.id}.json`)
                .sort(),
        );
        expect(errorSpy).toHaveBeenCalledWith(
            'Failed to send confirmation email',
            'Email capture failed',
        );
        await expect(service.getEmailById('synthetic-id')).resolves.toBeNull();
        expect(Resend).not.toHaveBeenCalled();
    } finally {
        await app.close();
    }
    await expect(fs.stat(directory)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('fake mailboxes are isolated, inspectable, resettable, and can fail one send', async () => {
    const first = await createModule({ mode: 'fake', frontend });
    const second = await createModule({ mode: 'fake', frontend, sender });
    try {
        const mailbox = first.get<FakeEmailTransport>(EMAIL_TRANSPORT);
        const otherMailbox = second.get<FakeEmailTransport>(EMAIL_TRANSPORT);
        const service = first.get(EmailService);
        mailbox.failNextSend();
        await expect(
            service.sendEmailConfirmation(recipient, proof, 'Synthetic'),
        ).resolves.toBeNull();
        expect(mailbox.inspect()).toEqual([]);

        await expect(
            service.sendResetPasswordEmail(recipient, proof, 'Synthetic'),
        ).resolves.toEqual({ id: 'fake-1' });
        expect(mailbox.inspect()).toEqual([
            {
                id: 'fake-1',
                from: 'Doshka Team <sender@example.invalid>',
                to: recipient,
                subject: 'Reset your Doshka password',
                html: expect.stringContaining(
                    `${frontend}/auth/reset-password?token&#x3D;${encodeURIComponent(proof)}`,
                ) as jest.AsymmetricMatcher,
            },
        ]);
        expect(otherMailbox.inspect()).toEqual([]);
        await expect(
            second
                .get(EmailService)
                .sendEmailConfirmation(recipient, proof, 'Synthetic'),
        ).resolves.toEqual({ id: 'fake-1' });
        expect(otherMailbox.inspect()[0]?.from).toBe(`Doshka Team <${sender}>`);

        mailbox.failNextSend();
        mailbox.reset();
        expect(mailbox.inspect()).toEqual([]);
        await expect(
            service.sendEmailConfirmation(recipient, proof, 'Synthetic'),
        ).resolves.toEqual({ id: 'fake-1' });
        expect(Resend).not.toHaveBeenCalled();
    } finally {
        await Promise.all([first.close(), second.close()]);
    }
});

test('Resend preserves the production payload, provider response and lookup', async () => {
    const data = { id: 'synthetic-provider-id' };
    const send = jest.fn().mockResolvedValue({ data, error: null });
    const get = jest.fn().mockResolvedValue({ data, error: null });
    jest.mocked(Resend).mockImplementation(
        () => ({ emails: { send, get } }) as unknown as Resend,
    );
    const app = await createModule({
        mode: 'resend',
        key: 'synthetic-key',
        frontend: 'https://app.example.invalid',
        sender,
    });
    try {
        const service = app.get(EmailService);
        await expect(
            service.sendEmailConfirmation(recipient, proof, 'Synthetic'),
        ).resolves.toBe(data);
        expect(Resend).toHaveBeenCalledTimes(1);
        expect(Resend).toHaveBeenCalledWith('synthetic-key');
        expect(send).toHaveBeenCalledWith({
            from: `Doshka Team <${sender}>`,
            to: recipient,
            subject: 'Confirm your email',
            html: expect.stringContaining(
                `https://app.example.invalid/auth/confirm-email?token&#x3D;${encodeURIComponent(proof)}`,
            ) as jest.AsymmetricMatcher,
        });
        await expect(service.getEmailById(data.id)).resolves.toEqual({
            data,
            error: null,
        });
        expect(get).toHaveBeenCalledWith(data.id);

        const error = { message: 'synthetic provider failure' };
        send.mockResolvedValueOnce({ data: null, error });
        await expect(
            service.sendResetPasswordEmail(recipient, proof, 'Synthetic'),
        ).resolves.toBeNull();
        expect(errorSpy).toHaveBeenCalledWith(
            'Failed to send reset password email',
            error,
        );
    } finally {
        await app.close();
    }
});

test('unsupported transport mode fails closed even if it reaches module wiring', async () => {
    const invalid = { mode: 'unknown', frontend } as unknown as MailConfig;
    await expect(createModule(invalid)).rejects.toThrow('MAIL_MODE');
    expect(Resend).not.toHaveBeenCalled();
});

const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn<
    { sendMail: typeof mockSendMail },
    [unknown]
>(() => ({ sendMail: mockSendMail }));
jest.mock('nodemailer', () => ({
    createTransport: (options: unknown) => mockCreateTransport(options),
}));

test('managed capture sends both alternatives only to Mailpit and sanitizes failures', async () => {
    const app = await createModule({ mode: 'mailpit', frontend, sender });
    try {
        const service = app.get(EmailService);
        expect(mockCreateTransport).toHaveBeenCalledWith(
            expect.objectContaining({
                host: 'mailpit',
                port: 1025,
                logger: false,
                debug: false,
            }),
        );
        mockSendMail.mockResolvedValue({ messageId: 'synthetic-id' });
        for (const [route, method] of [
            ['confirm-email', 'sendEmailConfirmation'],
            ['reset-password', 'sendResetPasswordEmail'],
        ] as const) {
            const url = `${frontend}/auth/${route}?token=${encodeURIComponent(proof)}`;
            expect(await service[method](recipient, proof, 'Test')).toEqual({
                id: 'synthetic-id',
            });
            expect(mockSendMail).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    from: `Doshka Team <${sender}>`,
                    to: recipient,
                    html: expect.stringContaining(
                        url.replace('=', '&#x3D;'),
                    ) as jest.AsymmetricMatcher,
                    text: expect.stringContaining(
                        url,
                    ) as jest.AsymmetricMatcher,
                }),
            );
        }
        mockSendMail.mockRejectedValueOnce(new Error(proof));
        expect(
            await service.sendEmailConfirmation(recipient, proof, 'Test'),
        ).toBeNull();
        expect(errorSpy).toHaveBeenCalledWith(
            'Failed to send confirmation email',
            'Email capture failed',
        );
        expect(mockSendMail).toHaveBeenCalledTimes(3);
        expect(Resend).not.toHaveBeenCalled();
    } finally {
        await app.close();
    }
});
