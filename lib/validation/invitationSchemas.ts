import { validateMailTemplate } from '@/lib/invitation/mailTemplate';
import { z } from '@/lib/zod';

// Empty strings from forms become null.
const optionalText = (max: number): z.ZodType<string | null> =>
    z
        .string()
        .trim()
        .max(max)
        .nullish()
        .transform((value) => (value === undefined || value === null || value === '' ? null : value));

export const MAIL_SUBJECT_MAX = 200;
export const MAIL_BODY_MAX = 10_000;
export const INVITATION_TYPE_GROUPS_MAX = 20;

const mailContentSchema = z
    .object({
        mailSubject: z.string().trim().min(1, 'Bitte gib einen Betreff an.').max(MAIL_SUBJECT_MAX),
        mailBody: z.string().trim().min(1, 'Bitte gib einen Text an.').max(MAIL_BODY_MAX),
        replyTo: optionalText(255).refine((value) => value === null || z.email().safeParse(value).success, {
            message: 'Bitte gib eine gültige Mail-Adresse an.',
        }),
    })
    .superRefine((value, ctx) => {
        const errors = validateMailTemplate(value.mailSubject, value.mailBody);
        for (const message of errors.subject) {
            ctx.addIssue({ code: 'custom', message, path: ['mailSubject'] });
        }
        for (const message of errors.body) {
            ctx.addIssue({ code: 'custom', message, path: ['mailBody'] });
        }
    });

export const invitationTypeSchema = z
    .object({
        name: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(100),
        description: optionalText(500),
        inviterGroupId: optionalText(255),
        defaultGroupIds: z
            .array(z.string().min(1).max(255))
            .max(INVITATION_TYPE_GROUPS_MAX)
            .refine((ids) => new Set(ids).size === ids.length, { message: 'Jede Gruppe darf nur einmal vorkommen.' }),
        sortOrder: z.number().int().min(0).max(999),
    })
    .and(mailContentSchema);

export type InvitationTypeInput = z.infer<typeof invitationTypeSchema>;

// Test mail with the unsaved content of the editor.
export const invitationTestMailSchema = mailContentSchema;
