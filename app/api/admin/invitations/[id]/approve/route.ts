import type { NextRequest } from 'next/server';
import { after, NextResponse } from 'next/server';
import { reviewInvitation } from '@/lib/db/invitationActions';
import { handleInvitationAdminRequest, writeInvitationLog } from '@/lib/invitation/adminRoute';
import { processInvitation } from '@/lib/invitation/process';

interface RouteContext {
    params: Promise<{ id: string }>;
}

/**
 * Approves an invitation in review and processes it right away.
 */
export async function POST(req: NextRequest, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleInvitationAdminRequest(
        req,
        null,
        'api/admin/invitations/[id]/approve',
        'Die Einladung konnte nicht freigegeben werden.',
        async (_, context) => {
            if (!(await reviewInvitation(id, context.userId, 'queued', null))) {
                return NextResponse.json({ error: 'Die Einladung wartet nicht mehr auf eine Prüfung.' }, { status: 409 });
            }
            await writeInvitationLog(context, 'invitation.approve', `Einladung freigegeben (${id}).`);
            after(() => processInvitation(id, context));
            return NextResponse.json({ success: true });
        },
    );
}
