import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { deleteInvitationType, describeInvitationType, updateInvitationType } from '@/lib/db/invitationTypeActions';
import { handleInvitationAdminRequest, writeInvitationLog } from '@/lib/invitation/adminRoute';
import { invitationTypeSchema } from '@/lib/validation/invitationSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

export async function PATCH(req: NextRequest, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleInvitationAdminRequest(
        req,
        invitationTypeSchema,
        'api/admin/invitation-types/[id]',
        'Die Einladungsart konnte nicht gespeichert werden.',
        async (input, context) => {
            const { before, after } = await updateInvitationType(id, input, context.userId);
            const mailChanged =
                before.mailSubject !== after.mailSubject || before.mailBody !== after.mailBody || before.replyTo !== after.replyTo;
            await writeInvitationLog(
                context,
                'invitation.type.update',
                `Einladungsart geändert: ${describeInvitationType(before)} → ${describeInvitationType(after)}${mailChanged ? ', Mailvorlage geändert' : ''}`,
            );
            return NextResponse.json({ success: true, id: after.id });
        },
    );
}

export async function DELETE(req: NextRequest, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleInvitationAdminRequest(
        req,
        null,
        'api/admin/invitation-types/[id]',
        'Die Einladungsart konnte nicht gelöscht werden.',
        async (_, context) => {
            const type = await deleteInvitationType(id, context.userId);
            await writeInvitationLog(context, 'invitation.type.delete', `Einladungsart gelöscht: ${describeInvitationType(type)}`);
            return NextResponse.json({ success: true });
        },
    );
}
