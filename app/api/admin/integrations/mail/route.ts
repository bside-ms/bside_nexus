import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { getNexusEnvironment, NEXUS_ENVIRONMENT_LABELS } from '@/lib/environment';
import { sendMail, verifyMailConnection } from '@/lib/mail/mailer';
import { handleSystemAdminPost } from '@/lib/systemAdminRoute';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { z } from '@/lib/zod';

const schema = z.object({});

/**
 * Checks the SMTP login and sends a test mail to the system admin's own address.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
    return handleSystemAdminPost(req, schema, 'api/admin/integrations/mail', 'Die Testmail konnte nicht gesendet werden.', async () => {
        const user = await getUserSession();
        const email = user?.email ?? '';
        if (!isNotEmptyString(email)) {
            return NextResponse.json({ success: false, error: 'Deine Mail-Adresse ist nicht bekannt.' }, { status: 400 });
        }

        const environment = NEXUS_ENVIRONMENT_LABELS[getNexusEnvironment()];
        const time = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });

        try {
            await verifyMailConnection();
            const delivery = await sendMail({
                to: email,
                subject: 'Testmail aus Nexus',
                text: `Testmail aus Nexus (${environment}), ausgelöst am ${time}.\n\nAntworten auf diese Mail werden nicht gelesen.`,
            });
            return NextResponse.json({ success: true, delivery });
        } catch (error: unknown) {
            // Only system admins see this. The message helps with wrong hosts, ports or credentials.
            const message = error instanceof Error ? error.message : 'unbekannter Fehler';
            return NextResponse.json({ success: false, error: `SMTP: ${message}` }, { status: 502 });
        }
    });
}
