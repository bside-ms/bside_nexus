import type { RequestCategory } from '@/lib/request/constants';
import { z } from '@/lib/zod';

export const REQUEST_TYPES = ['key', 'transponder', 'transponder_extension'] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const isRequestType = (value: string): value is RequestType => (REQUEST_TYPES as ReadonlyArray<string>).includes(value);

// Empty strings from forms become null.
export const optionalText = (max: number): z.ZodType<string | null> =>
    z
        .string()
        .trim()
        .max(max)
        .nullish()
        .transform((value) => (value === undefined || value === null || value === '' ? null : value));

// Contact data for the receipt, same fields as a key profile.
export const recipientSchema = z.object({
    firstName: optionalText(255),
    lastName: optionalText(255),
    addressStreet: optionalText(255),
    addressHouseNumber: optionalText(50),
    addressZipCode: optionalText(20),
    addressCity: optionalText(255),
    emailAddress: optionalText(255),
    phoneNumber: optionalText(50),
});

export type RequestRecipient = z.infer<typeof recipientSchema>;

export const EMPTY_RECIPIENT: RequestRecipient = {
    firstName: null,
    lastName: null,
    addressStreet: null,
    addressHouseNumber: null,
    addressZipCode: null,
    addressCity: null,
    emailAddress: null,
    phoneNumber: null,
};

// What the receipt needs. The phone number is optional.
export const RECIPIENT_REQUIRED_FIELDS = [
    'firstName',
    'lastName',
    'addressStreet',
    'addressHouseNumber',
    'addressZipCode',
    'addressCity',
    'emailAddress',
] as const satisfies ReadonlyArray<keyof RequestRecipient>;

export const RECIPIENT_FIELD_LABELS: Record<keyof RequestRecipient, string> = {
    firstName: 'Vorname',
    lastName: 'Nachname',
    addressStreet: 'Straße',
    addressHouseNumber: 'Hausnummer',
    addressZipCode: 'PLZ',
    addressCity: 'Ort',
    emailAddress: 'E-Mail',
    phoneNumber: 'Telefon',
};

export const formatRecipientName = (recipient: Pick<RequestRecipient, 'firstName' | 'lastName'>): string =>
    [recipient.firstName ?? '', recipient.lastName ?? ''].join(' ').trim();

export const termsSchema = z.literal(true, { error: 'Bitte bestätige die Hinweise.' });

// Lookups the summaries need, filled on the server and in the browser.
export interface RequestTypeContext {
    keyTypeLabel: (keyTypeId: string) => string;
}

// A field value that an approval rule can match, e.g. keyTypeId = <id>.
export interface RuleMatch {
    field: string;
    value: string;
    scope: string;
}

export interface RuleField {
    field: string;
    label: string;
}

interface TypedRequestType<T> {
    type: RequestType;
    category: RequestCategory;
    label: string;
    description: string;
    version: number;
    schema: z.ZodType<T>;
    // Asks for contact data for the receipt
    withRecipient: boolean;
    ruleFields: Array<RuleField>;
    ruleMatches: (data: T, ctx: RequestTypeContext) => Array<RuleMatch>;
    // Short text without personal data, also used in Mattermost
    summary: (data: T, ctx: RequestTypeContext) => string;
    recipient: (data: T) => RequestRecipient | null;
}

export type ParseResult = { ok: true; data: Record<string, unknown> } | { ok: false; issues: Array<z.ZodIssue> };

export interface RequestTypeDefinition {
    type: RequestType;
    category: RequestCategory;
    label: string;
    description: string;
    version: number;
    withRecipient: boolean;
    ruleFields: Array<RuleField>;
    parse: (raw: unknown) => ParseResult;
    ruleMatches: (raw: unknown, ctx: RequestTypeContext) => Array<RuleMatch>;
    summary: (raw: unknown, ctx: RequestTypeContext) => string;
    recipient: (raw: unknown) => RequestRecipient | null;
}

// Wraps the typed logic, so the registry can work with the raw jsonb data.
export const defineRequestType = <T extends Record<string, unknown>>(definition: TypedRequestType<T>): RequestTypeDefinition => {
    const parseData = (raw: unknown): T | null => {
        const result = definition.schema.safeParse(raw);
        return result.success ? result.data : null;
    };
    return {
        type: definition.type,
        category: definition.category,
        label: definition.label,
        description: definition.description,
        version: definition.version,
        withRecipient: definition.withRecipient,
        ruleFields: definition.ruleFields,
        parse: (raw) => {
            const result = definition.schema.safeParse(raw);
            return result.success ? { ok: true, data: result.data } : { ok: false, issues: result.error.issues };
        },
        ruleMatches: (raw, ctx) => {
            const data = parseData(raw);
            return data === null ? [] : definition.ruleMatches(data, ctx);
        },
        summary: (raw, ctx) => {
            const data = parseData(raw);
            return data === null ? definition.label : definition.summary(data, ctx);
        },
        recipient: (raw) => {
            const data = parseData(raw);
            return data === null ? null : definition.recipient(data);
        },
    };
};
