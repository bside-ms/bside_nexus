import type { NextRequest } from 'next/server';
import { after, NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { writeLogEntry } from '@/lib/db/logActions';
import { InvitationRequestError, requestInvitation } from '@/lib/invitation/createInvitation';
import { notifySystemAdmins } from '@/lib/invitation/notifications';
import { processInvitation } from '@/lib/invitation/process';
import { getClientIP } from '@/lib/utils/getClientIP';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { invitationCreateSchema } from '@/lib/validation/invitationSchemas';

// The response is the same with and without review.
export async function POST(req: NextRequest): Promise<NextResponse> {
    const user = await getUserSession();
    if (user === null || !isNotEmptyString(user.id)) {
        return NextResponse.json({ error: 'Du bist nicht eingeloggt.' }, { status: 401 });
    }

    const parsed = invitationCreateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
        return NextResponse.json({ error: 'Die Eingaben sind ungültig.', issues: parsed.error.issues }, { status: 400 });
    }

    const actor = { userId: user.id, ipAddress: getClientIP(req) };
    try {
        const { id, reviewRequired } = await requestInvitation(parsed.data, user.id);
        await writeLogEntry({
            ...actor,
            eventType: 'invitation.create',
            affectedUserId: null,
            affectedGroupId: null,
            description: `Einladung angelegt (${id}).`,
        });

        if (reviewRequired) {
            after(() => notifySystemAdmins('Eine neue Einladung wartet auf Prüfung.'));
        } else {
            after(() => processInvitation(id, actor));
        }

        return NextResponse.json({ success: true }, { status: 201 });
    } catch (error: unknown) {
        if (error instanceof InvitationRequestError) {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        // eslint-disable-next-line no-console
        console.error('[api/invitation]', error);
        return NextResponse.json({ error: 'Die Einladung konnte nicht angelegt werden.' }, { status: 500 });
    }
}
