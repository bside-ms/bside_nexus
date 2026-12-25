import { defineRequestType, optionalText, recipientSchema, termsSchema } from '@/lib/request/types/shared';
import { z } from '@/lib/zod';

export const TRANSPONDER_REASONS = ['kv', 'gmbh', 'cafe', 'freiraum', 'lastenradflotte', 'nuev', 'active', 'other'] as const;
export type TransponderReason = (typeof TRANSPONDER_REASONS)[number];

export const TRANSPONDER_REASON_LABELS: Record<TransponderReason, string> = {
    kv: 'Mitarbeit im Kulturverein (KV)',
    gmbh: 'Mitarbeit in der GmbH',
    cafe: 'Café',
    freiraum: 'Freiraum',
    lastenradflotte: 'Lastenradflotte',
    nuev: 'Nutzungsüberlassungsvertrag für einen Raum',
    active: 'Aktiv in der B-Side',
    other: 'Sonstiges',
};

// The DG has no electronic access.
export const TRANSPONDER_DOORS = ['eg', 'og', 'proberaeume', 'fahrrad'] as const;
export type TransponderDoor = (typeof TRANSPONDER_DOORS)[number];

export const TRANSPONDER_DOOR_LABELS: Record<TransponderDoor, string> = {
    eg: 'EG',
    og: 'OG',
    proberaeume: 'Proberäume',
    fahrrad: 'Fahrrad',
};

// Doors that go with a reason. For a NÜV, the rehearsal rooms only if the person uses them.
const REASON_DOORS: Record<TransponderReason, ReadonlyArray<TransponderDoor>> = {
    kv: ['eg', 'og', 'proberaeume'],
    gmbh: ['eg', 'og', 'proberaeume'],
    cafe: ['eg', 'og', 'proberaeume'],
    freiraum: ['eg', 'og'],
    lastenradflotte: ['fahrrad'],
    nuev: ['eg', 'og', 'proberaeume'],
    active: ['eg', 'og', 'proberaeume'],
    other: [],
};

// These reasons need a short explanation (room, group, ...).
export const TRANSPONDER_REASON_DETAIL_LABELS: Partial<Record<TransponderReason, string>> = {
    nuev: 'Raum oder Vertragspartei',
    active: 'Gruppe oder Tätigkeit',
    other: 'Begründung',
};

export const TRANSPONDER_PRICE_HINT = 'Transponder kosten uns im Einkauf ungefähr 15 €.';

export const transponderDoorsFor = (reason: TransponderReason, usesRehearsalRooms: boolean | null): Array<TransponderDoor> =>
    reason === 'nuev' && usesRehearsalRooms !== true
        ? REASON_DOORS.nuev.filter((door) => door !== 'proberaeume')
        : [...REASON_DOORS[reason]];

// Doors that a reason allows at most (used to check extensions).
export const transponderAllowedDoors = (reason: TransponderReason): ReadonlyArray<TransponderDoor> => REASON_DOORS[reason];

export const transponderCostBearer = (reason: TransponderReason, nuevFirstTransponder: boolean | null): string => {
    switch (reason) {
        case 'kv': {
            return 'KV';
        }
        case 'gmbh':
        case 'cafe': {
            return 'GmbH';
        }
        case 'freiraum':
        case 'lastenradflotte': {
            return 'die Person selbst';
        }
        case 'nuev': {
            return nuevFirstTransponder === true ? 'GmbH (erster Transponder zum Vertrag)' : 'die Person selbst';
        }
        default: {
            return 'entscheiden die Bearbeitenden';
        }
    }
};

const reasonSchema = z.enum(TRANSPONDER_REASONS, { error: 'Bitte wähle einen Grund.' });

const reasonDetailRefinement = <T extends { reason: TransponderReason; reasonDetail: string | null }>(data: T): boolean =>
    TRANSPONDER_REASON_DETAIL_LABELS[data.reason] === undefined || data.reasonDetail !== null;

const reasonDetailIssue = { message: 'Bitte ergänze deine Angabe zum Grund.', path: ['reasonDetail'] };

export const transponderRequestSchema = z
    .object({
        recipient: recipientSchema,
        quantity: z.coerce.number().int().min(1).max(3),
        reason: reasonSchema,
        reasonDetail: optionalText(1000),
        nuevFirstTransponder: z.boolean().nullable(),
        nuevUsesRehearsalRooms: z.boolean().nullable(),
        termsAccepted: termsSchema,
    })
    .refine(reasonDetailRefinement, reasonDetailIssue);

export type TransponderRequestData = z.infer<typeof transponderRequestSchema>;

export const transponderRequestType = defineRequestType<TransponderRequestData>({
    type: 'transponder',
    category: 'keys',
    label: 'Transponder',
    description: 'Ein neuer Transponder für dich oder eine andere Person.',
    version: 1,
    schema: transponderRequestSchema,
    withRecipient: true,
    ruleFields: [{ field: 'reason', label: 'Grund' }],
    ruleMatches: (data) => [{ field: 'reason', value: data.reason, scope: TRANSPONDER_REASON_LABELS[data.reason] }],
    summary: (data) => `${data.quantity}× Transponder, ${TRANSPONDER_REASON_LABELS[data.reason]}`,
    recipient: (data) => data.recipient,
});

export const transponderExtensionSchema = z
    .object({
        transponderSerial: z.string().trim().min(1, 'Bitte gib die Nummer des Transponders an.').max(50),
        doors: z.array(z.enum(TRANSPONDER_DOORS)).min(1, 'Bitte wähle mindestens eine Tür.'),
        reason: reasonSchema,
        reasonDetail: optionalText(1000),
    })
    .refine(reasonDetailRefinement, reasonDetailIssue);

export type TransponderExtensionData = z.infer<typeof transponderExtensionSchema>;

export const transponderExtensionType = defineRequestType<TransponderExtensionData>({
    type: 'transponder_extension',
    category: 'keys',
    label: 'Transponder erweitern',
    description: 'Weitere Türen für einen vorhandenen Transponder.',
    version: 1,
    schema: transponderExtensionSchema,
    withRecipient: false,
    ruleFields: [{ field: 'reason', label: 'Grund' }],
    // A door that does not go with the reason is a case for the handlers.
    ruleMatches: (data) =>
        data.doors.every((door) => transponderAllowedDoors(data.reason).includes(door))
            ? [{ field: 'reason', value: data.reason, scope: TRANSPONDER_REASON_LABELS[data.reason] }]
            : [],
    summary: (data) =>
        `Transponder erweitern um ${data.doors.map((door) => TRANSPONDER_DOOR_LABELS[door]).join(', ')}, ${TRANSPONDER_REASON_LABELS[data.reason]}`,
    recipient: () => null,
});
