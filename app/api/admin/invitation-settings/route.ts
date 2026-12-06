import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { setReviewGroupId } from '@/lib/db/invitationActions';
import { InvitationTypeError, listInvitationGroupOptions } from '@/lib/db/invitationTypeActions';
import { handleInvitationAdminRequest, writeInvitationLog } from '@/lib/invitation/adminRoute';
import { invitationSettingsSchema } from '@/lib/validation/invitationSchemas';

/**
 * Sets the review group (null = no review).
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
    return handleInvitationAdminRequest(
        req,
        invitationSettingsSchema,
        'api/admin/invitation-settings',
        'Die Einstellungen konnten nicht gespeichert werden.',
        async ({ reviewGroupId }, context) => {
            if (reviewGroupId !== null) {
                const options = await listInvitationGroupOptions();
                if (!options.some((option) => option.id === reviewGroupId)) {
                    throw new InvitationTypeError('Diese Gruppe kann nicht verwendet werden.');
                }
            }
            await setReviewGroupId(reviewGroupId, context.userId);
            await writeInvitationLog(
                context,
                'invitation.settings',
                reviewGroupId === null ? 'Prüfgruppe entfernt.' : `Prüfgruppe gesetzt (${reviewGroupId}).`,
            );
            return NextResponse.json({ success: true });
        },
    );
}
