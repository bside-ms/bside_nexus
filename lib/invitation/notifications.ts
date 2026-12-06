import { GLOBAL_ADMIN_IDS } from '@/lib/db/groupActions';
import { getUserById } from '@/lib/db/userActions';
import { getNexusLoginUrl } from '@/lib/invitation/sampleValues';
import { sendDirectMessage } from '@/lib/mattermost/messaging';

const FOOTER = '_Antworten an diese Nachricht werden nicht gelesen._';

/**
 * DM to all system admins. Never put names or mail addresses into the message.
 */
export const notifySystemAdmins = async (message: string): Promise<void> => {
    const text = `${message}\n\n${getNexusLoginUrl()}/portal/admin/invitations\n\n${FOOTER}`;
    for (const adminId of GLOBAL_ADMIN_IDS) {
        try {
            const admin = await getUserById(adminId);
            if (admin !== null) {
                await sendDirectMessage(admin.username, text);
            }
        } catch (error: unknown) {
            // A failed notification must not fail the invitation.
            // eslint-disable-next-line no-console
            console.error('[notifySystemAdmins]', error);
        }
    }
};
