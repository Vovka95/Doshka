import {
    Logger,
    type OnApplicationShutdown,
    type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
    EmailDelivery,
    EmailMessage,
    EmailTransport,
} from '../email-transport';

export class CaptureEmailTransport
    implements EmailTransport, OnModuleInit, OnApplicationShutdown
{
    private readonly logger = new Logger(CaptureEmailTransport.name);
    private directory?: string;

    async onModuleInit() {
        this.directory = await mkdtemp(join(tmpdir(), 'doshka-mail-'));
        this.logger.log(`Email capture directory: ${this.directory}`);
    }

    async onApplicationShutdown() {
        if (!this.directory) return;
        const directory = this.directory;
        this.directory = undefined;
        try {
            await rm(directory, { recursive: true, force: true });
        } catch {
            this.logger.warn('Could not remove the email capture directory');
        }
    }

    async send(message: EmailMessage): Promise<EmailDelivery> {
        const directory = this.directory;
        if (!directory)
            return { data: null, error: 'Email capture unavailable' };
        const id = randomUUID();
        const pending = join(directory, `${id}.tmp`);
        try {
            await writeFile(pending, JSON.stringify(message), {
                mode: 0o600,
                flag: 'wx',
            });
            await rename(pending, join(directory, `${id}.json`));
            return { data: { id }, error: null };
        } catch {
            await rm(pending, { force: true }).catch(() => undefined);
            return { data: null, error: 'Email capture failed' };
        }
    }
}
