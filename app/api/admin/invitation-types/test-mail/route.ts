import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { handleInvitationAdminRequest } from '@/lib/invitation/adminRoute';
import { renderMailTemplate } from '@/lib/invitation/mailTemplate';
import { getServerSampleValues } from '@/lib/invitation/sampleValues';
import { sendMail } from '@/lib/mail/mailer';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { invitationTestMailSchema } from '@/lib/validation/invitationSchemas';

/**
 * Sends the unsaved template of the editor with sample values to the system admin's own address.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
    return handleInvitationAdminRequest(
        req,
        invitationTestMailSchema,
        'api/admin/invitation-types/test-mail',
        'Die Testmail konnte nicht gesendet werden.',
        async (input) => {
            const user = await getUserSession();
            const email = user?.email ?? '';
            if (!isNotEmptyString(email)) {
                return NextResponse.json({ error: 'Deine Mail-Adresse ist nicht bekannt.' }, { status: 400 });
            }

            const values = getServerSampleValues(user?.name ?? '');
            try {
                const delivery = await sendMail({
                    to: email,
                    subject: `[Vorschau] ${renderMailTemplate(input.mailSubject, values)}`,
                    text: renderMailTemplate(input.mailBody, values),
                    replyTo: input.replyTo ?? undefined,
                });
                return NextResponse.json({ success: true, delivery });
            } catch (error: unknown) {
                // Only system admins see this.
                const message = error instanceof Error ? error.message : 'unbekannter Fehler';
                return NextResponse.json({ error: `SMTP: ${message}` }, { status: 502 });
            }
        },
    );
}
