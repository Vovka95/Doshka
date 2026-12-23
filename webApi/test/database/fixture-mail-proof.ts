import type { FakeEmailTransport } from 'src/infrastructure/email/transports/fake-email.transport';

export function mailProof(
    mail: FakeEmailTransport,
    kind: 'confirm-email' | 'reset-password',
) {
    const messages = mail.inspect();
    const html = messages.at(-1)?.html ?? '';
    const pattern = new RegExp(
        `\\bhref=(['"])[^'"<>]*/auth/${kind}\\?token&#x3D;([^'"<>&]+)\\1`,
    );
    const proof = html.match(pattern)?.[2];
    if (!proof) throw new Error(`Expected a synthetic ${kind} email.`);
    return decodeURIComponent(proof);
}
