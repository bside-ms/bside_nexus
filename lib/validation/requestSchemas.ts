import { REQUEST_ACTIONS } from '@/lib/db/requestActions';
import { REQUEST_CATEGORIES, REQUEST_SUBJECT_KINDS, REQUEST_VISIBILITIES } from '@/lib/request/constants';
import { optionalText, REQUEST_TYPES } from '@/lib/request/types/shared';
import { z } from '@/lib/zod';

// The type-specific data is checked by the type definition.
export const requestCreateSchema = z.object({
    type: z.enum(REQUEST_TYPES),
    subjectKind: z.enum(REQUEST_SUBJECT_KINDS),
    subjectUserId: z.string().min(1).nullish(),
    subjectName: optionalText(255),
    data: z.unknown(),
});

export const requestUpdateSchema = z.object({ data: z.unknown() });

export const requestActionSchema = z.object({
    action: z.enum(REQUEST_ACTIONS),
    message: optionalText(5000),
});

export const requestMessageSchema = z.object({
    visibility: z.enum(REQUEST_VISIBILITIES),
    body: z.string().trim().min(1, 'Bitte schreib eine Nachricht.').max(5000),
});

export const requestManualApprovalSchema = z
    .object({
        listId: z.string().min(1).nullable(),
        userIds: z.array(z.string().min(1)).max(20).default([]),
        note: optionalText(2000),
    })
    .refine((value) => value.listId !== null || value.userIds.length > 0, {
        message: 'Bitte wähle eine Liste oder mindestens eine Person.',
        path: ['userIds'],
    });

export const requestDecisionSchema = z.object({
    decision: z.enum(['approved', 'rejected']),
    comment: optionalText(2000),
});

export const requestPersonSchema = z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('link'), profileId: z.string().min(1) }),
    z.object({ mode: z.literal('create') }),
]);

export const approverListSchema = z.object({
    label: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(255),
    description: optionalText(2000),
});

export const approverListMemberSchema = z.object({ userId: z.string().min(1) });

export const approvalRuleSchema = z.object({
    requestType: z.enum(REQUEST_TYPES),
    field: z.string().min(1).max(50),
    value: z.string().min(1).max(255),
    listId: z.string().min(1),
});

export const categoryChannelSchema = z.object({
    category: z.enum(REQUEST_CATEGORIES),
    channelId: optionalText(50),
    sendTest: z.boolean().default(false),
});
