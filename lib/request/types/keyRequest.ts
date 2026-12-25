import { defineRequestType, optionalText, recipientSchema, termsSchema } from '@/lib/request/types/shared';
import { z } from '@/lib/zod';

export const KEY_REQUEST_MAX_POSITIONS = 8;

export const KEY_COST_BEARERS = ['self', 'other'] as const;
export type KeyCostBearer = (typeof KEY_COST_BEARERS)[number];

// Approximate purchase prices, as on the paper form.
export const KEY_PRICE_HINT = 'Einzelschlüssel kosten uns in der Anschaffung ungefähr 32 €, Gruppenschlüssel ungefähr 35 €.';

const positionSchema = z
    .object({
        // null = the person does not know the key type
        keyTypeId: z.string().min(1).nullable(),
        quantity: z.coerce.number().int().min(1).max(10),
        room: optionalText(255),
    })
    .refine((position) => position.keyTypeId !== null || position.room !== null, {
        message: 'Bitte wähle eine Schließung oder beschreibe den Raum.',
        path: ['room'],
    });

export const keyRequestSchema = z
    .object({
        recipient: recipientSchema,
        positions: z.array(positionSchema).min(1, 'Bitte gib mindestens einen Schlüssel an.').max(KEY_REQUEST_MAX_POSITIONS),
        reason: z.string().trim().min(3, 'Bitte beschreibe, wofür die Schlüssel gebraucht werden.').max(2000),
        costBearer: z.enum(KEY_COST_BEARERS),
        costBearerText: optionalText(500),
        termsAccepted: termsSchema,
    })
    .refine((data) => data.costBearer === 'self' || data.costBearerText !== null, {
        message: 'Bitte gib an, wer die Kosten trägt.',
        path: ['costBearerText'],
    });

export type KeyRequestData = z.infer<typeof keyRequestSchema>;

export const keyRequestType = defineRequestType<KeyRequestData>({
    type: 'key',
    category: 'keys',
    label: 'Schlüssel',
    description: 'Neue Schlüssel für dich oder eine andere Person.',
    version: 1,
    schema: keyRequestSchema,
    withRecipient: true,
    ruleFields: [{ field: 'keyTypeId', label: 'Schließung' }],
    ruleMatches: (data, ctx) =>
        data.positions.flatMap((position) =>
            position.keyTypeId === null
                ? []
                : [{ field: 'keyTypeId', value: position.keyTypeId, scope: ctx.keyTypeLabel(position.keyTypeId) }],
        ),
    summary: (data, ctx) =>
        data.positions
            .map(
                (position) =>
                    `${position.quantity}× ${position.keyTypeId === null ? 'Schließung unbekannt' : ctx.keyTypeLabel(position.keyTypeId)}`,
            )
            .join(', '),
    recipient: (data) => data.recipient,
});
