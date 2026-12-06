import { isProduction } from '@/lib/environment';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import type { Transporter } from 'nodemailer';
import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';

export interface OutgoingMail {
    to: string;
    subject: string;
    text: string;
    replyTo?: string;
}

export type MailDelivery =
    | { status: 'sent'; messageId: string }
    | { status: 'redirected'; messageId: string; recipient: string }
    | { status: 'skipped'; reason: string };

const normalizeAddress = (address: string): string => address.trim().toLowerCase();

const splitList = (value: string | undefined): Array<string> =>
    (value ?? '')
        .split(',')
        .map(normalizeAddress)
        .filter((entry) => entry !== '');

const parseBoolean = (value: string | undefined): boolean => ['true', 'yes', '1', 'on'].includes((value ?? '').trim().toLowerCase());

export const getMailTestRecipient = (): string | null => {
    const recipient = (process.env.MAIL_TEST_RECIPIENT ?? '').trim();
    return recipient === '' ? null : recipient;
};

export const getMailTestAddresses = (): Array<string> => splitList(process.env.MAIL_TEST_ADDRESSES);

// Always in production. otherwise only for test addresses.
export const isRealMailAllowed = (address: string): boolean => isProduction() || getMailTestAddresses().includes(normalizeAddress(address));

export interface MailSettings {
    host: string;
    port: number;
    secure: boolean;
    user: string | null;
    from: string;
}

// Null if SMTP_HOST or MAIL_FROM is missing.
export const getMailSettings = (): MailSettings | null => {
    const host = (process.env.SMTP_HOST ?? '').trim();
    const from = (process.env.MAIL_FROM ?? '').trim();
    if (host === '' || from === '') {
        return null;
    }

    const secure = parseBoolean(process.env.SMTP_SECURE);
    const port = Number.parseInt(process.env.SMTP_PORT ?? '', 10);
    const user = (process.env.SMTP_USER ?? '').trim();

    return {
        host,
        port: Number.isNaN(port) ? (secure ? 465 : 587) : port,
        secure,
        user: user === '' ? null : user,
        from,
    };
};

let transporter: Transporter<SMTPTransport.SentMessageInfo> | null = null;

const getTransporter = (settings: MailSettings): Transporter<SMTPTransport.SentMessageInfo> => {
    transporter ??= nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        // Without SMTP_SECURE, STARTTLS is required.
        requireTLS: !settings.secure,
        auth: settings.user === null ? undefined : { user: settings.user, pass: process.env.SMTP_PASSWORD ?? '' },
    });
    return transporter;
};

/**
 * Checks the connection and the login at the SMTP server. Throws on errors.
 */
export const verifyMailConnection = async (): Promise<void> => {
    const settings = getMailSettings();
    if (settings === null) {
        throw new Error('Mailversand ist nicht konfiguriert (SMTP_HOST, MAIL_FROM).');
    }
    await getTransporter(settings).verify();
};

/**
 * Sends a plain text mail. Throws if the SMTP server rejects it.
 */
export const sendMail = async (mail: OutgoingMail): Promise<MailDelivery> => {
    const settings = getMailSettings();
    if (settings === null) {
        return { status: 'skipped', reason: 'Mailversand ist nicht konfiguriert (SMTP_HOST, MAIL_FROM).' };
    }

    const replyTo = isNotEmptyString(mail.replyTo) ? mail.replyTo : undefined;

    if (isRealMailAllowed(mail.to)) {
        const sent = await getTransporter(settings).sendMail({
            from: settings.from,
            to: mail.to,
            replyTo,
            subject: mail.subject,
            text: mail.text,
        });
        return { status: 'sent', messageId: sent.messageId };
    }

    const testRecipient = getMailTestRecipient();
    if (testRecipient === null) {
        return { status: 'skipped', reason: 'Testsystem ohne MAIL_TEST_RECIPIENT' };
    }

    const info = await getTransporter(settings).sendMail({
        from: settings.from,
        to: testRecipient,
        replyTo,
        subject: `[Test an ${mail.to}] ${mail.subject}`,
        text: `Testsystem: Diese Mail war an ${mail.to} gerichtet.\n\n${mail.text}`,
    });
    return { status: 'redirected', messageId: info.messageId, recipient: testRecipient };
};
