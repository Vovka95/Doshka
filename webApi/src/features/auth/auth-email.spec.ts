import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EmailModule } from '../../infrastructure/email/email.module';
import { EMAIL_TRANSPORT } from '../../infrastructure/email/email-transport';
import type { FakeEmailTransport } from '../../infrastructure/email/transports/fake-email.transport';
import { MAIL_CONFIG } from '../../infrastructure/config/application-config.module';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { AuthTokenService } from './services/auth-token.service';
import { OneTimeTokenService } from './services/one-time-token.service';
import { UserTokensService } from './services/user-tokens.service';
import { AUTH_MESSAGE } from './constants';

jest.mock('bcrypt', () => ({
    hash: jest.fn().mockResolvedValue('synthetic-password-hash'),
}));
jest.mock('resend', () => ({
    Resend: jest.fn(() => {
        throw new Error('Auth email tests must never construct Resend');
    }),
}));

test('auth responses expose only delivery IDs and preserve the failure response', async () => {
    const logger = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
    const signup = {
        email: 'person@example.invalid',
        firstName: 'Synthetic',
        lastName: 'User',
        password: 'Synthetic-password-1',
        confirmPassword: 'Synthetic-password-1',
    };
    const user = {
        id: 'synthetic-user',
        email: signup.email,
        firstName: signup.firstName,
    };
    const findByEmail = jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValue(user);
    const app = await Test.createTestingModule({
        imports: [EmailModule],
        providers: [
            AuthService,
            OneTimeTokenService,
            { provide: AuthTokenService, useValue: {} },
            {
                provide: UsersService,
                useValue: {
                    findByEmail,
                    createUser: jest.fn().mockResolvedValue(user),
                },
            },
            {
                provide: UserTokensService,
                useValue: {
                    canSend: jest.fn().mockResolvedValue(true),
                    createAndInvalidatePrevious: jest
                        .fn()
                        .mockResolvedValue(undefined),
                },
            },
        ],
    })
        .useMocker((token) =>
            token === MAIL_CONFIG
                ? { mode: 'fake', frontend: 'https://app.example.invalid' }
                : undefined,
        )
        .compile();
    try {
        const auth = app.get(AuthService);
        const mailbox = app.get<FakeEmailTransport>(EMAIL_TRANSPORT);
        await expect(auth.signup(signup)).resolves.toEqual({
            message: AUTH_MESSAGE.CONFIRMATION_EMAIL_SENT,
            data: { id: 'fake-1' },
        });
        await expect(auth.forgotPassword(signup.email)).resolves.toEqual({
            message: AUTH_MESSAGE.RESET_PASSWORD_EMAIL_SENT_IF_EXISTS,
            data: { id: 'fake-2' },
        });
        expect(mailbox.inspect().map((message) => message.html)).toEqual([
            expect.stringContaining('/auth/confirm-email?token&#x3D;'),
            expect.stringContaining('/auth/reset-password?token&#x3D;'),
        ]);

        mailbox.failNextSend();
        await expect(auth.forgotPassword(signup.email)).resolves.toEqual({
            message: AUTH_MESSAGE.RESET_PASSWORD_EMAIL_SENT_IF_EXISTS,
        });
        expect(mailbox.inspect()).toHaveLength(2);
    } finally {
        logger.mockRestore();
        await app.close();
    }
});
