import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { reviewInvitation } from '@/lib/db/invitationActions';
import { handleInvitationAdminRequest, writeInvitationLog } from '@/lib/invitation/adminRoute';
import { invitationRejectSchema } from '@/lib/validation/invitationSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

/**
 * Rejects an invitation in review. No account, no mail and no message to the inviter.
 */
export async function POST(req: NextRequest, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleInvitationAdminRequest(
        req,
        invitationRejectSchema,
        'api/admin/invitations/[id]/reject',
        'Die Einladung konnte nicht abgelehnt werden.',
        async ({ note }, context) => {
            if (!(await reviewInvitation(id, context.userId, 'rejected', note))) {
                return NextResponse.json({ error: 'Die Einladung wartet nicht mehr auf eine Prüfung.' }, { status: 409 });
            }
            await writeInvitationLog(context, 'invitation.reject', `Einladung abgelehnt (${id}).`);
            return NextResponse.json({ success: true });
        },
    );
}
