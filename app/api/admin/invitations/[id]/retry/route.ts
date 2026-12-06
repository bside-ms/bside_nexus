import type { NextRequest } from 'next/server';
import { after, NextResponse } from 'next/server';
import { getInvitation } from '@/lib/db/invitationActions';
import { handleInvitationAdminRequest, writeInvitationLog } from '@/lib/invitation/adminRoute';
import { INVITATION_STUCK_AFTER_MS } from '@/lib/invitation/constants';
import { processInvitation } from '@/lib/invitation/process';
import { isInvitationStatus } from '@/lib/invitation/status';

interface RouteContext {
    params: Promise<{ id: string }>;
}

/**
 * Runs a failed or stuck invitation again with a new temporary password.
 */
export async function POST(req: NextRequest, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleInvitationAdminRequest(
        req,
        null,
        'api/admin/invitations/[id]/retry',
        'Die Einladung konnte nicht erneut verarbeitet werden.',
        async (_, context) => {
            const invitation = await getInvitation(id);
            if (invitation === null) {
                return NextResponse.json({ error: 'Die Einladung wurde nicht gefunden.' }, { status: 404 });
            }

            const lastChange = (invitation.updatedAt ?? invitation.createdAt).getTime();
            const stuck =
                (invitation.status === 'processing' || invitation.status === 'queued') &&
                Date.now() - lastChange > INVITATION_STUCK_AFTER_MS;
            if (invitation.status !== 'failed' && !stuck) {
                return NextResponse.json(
                    { error: 'Nur fehlgeschlagene oder hängende Einladungen können erneut verarbeitet werden.' },
                    { status: 400 },
                );
            }

            await writeInvitationLog(context, 'invitation.retry', `Einladung erneut verarbeitet (${id}).`);
            const from = isInvitationStatus(invitation.status) ? [invitation.status] : [];
            after(() => processInvitation(id, context, from));
            return NextResponse.json({ success: true });
        },
    );
}
