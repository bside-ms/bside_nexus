import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { createInvitationType, describeInvitationType } from '@/lib/db/invitationTypeActions';
import { handleInvitationAdminRequest, writeInvitationLog } from '@/lib/invitation/adminRoute';
import { invitationTypeSchema } from '@/lib/validation/invitationSchemas';

export async function POST(req: NextRequest): Promise<NextResponse> {
    return handleInvitationAdminRequest(
        req,
        invitationTypeSchema,
        'api/admin/invitation-types',
        'Die Einladungsart konnte nicht angelegt werden.',
        async (input, context) => {
            const type = await createInvitationType(input, context.userId);
            await writeInvitationLog(context, 'invitation.type.create', `Einladungsart angelegt: ${describeInvitationType(type)}`);
            return NextResponse.json({ success: true, id: type.id }, { status: 201 });
        },
    );
}
