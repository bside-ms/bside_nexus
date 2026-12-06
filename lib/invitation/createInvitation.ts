import { createInvitation, hasOpenInvitation, listUsableInvitationTypes } from '@/lib/db/invitationActions';
import { isProduction } from '@/lib/environment';
import { keycloakFindUserByEmail } from '@/lib/keycloak/userActions';
import { getMailTestAddresses } from '@/lib/mail/mailer';
import type { InvitationCreateInput } from '@/lib/validation/invitationSchemas';

// Expected problems with a message for the inviter. They must not depend on the review flag.
export class InvitationRequestError extends Error {}

// ToDo: members of the review group, unless they are system admins.
const requiresReview = (_userId: string): Promise<boolean> => Promise.resolve(false);

/**
 * Checks the request and stores the invitation.
 */
export const requestInvitation = async (input: InvitationCreateInput, userId: string): Promise<{ id: string; reviewRequired: boolean }> => {
    const types = await listUsableInvitationTypes(userId);
    if (!types.some((type) => type.id === input.typeId)) {
        throw new InvitationRequestError('Diese Einladungsart steht dir nicht zur Verfügung.');
    }

    if (!isProduction() && !getMailTestAddresses().includes(input.email)) {
        throw new InvitationRequestError('Im Testsystem kannst du nur an Testadressen (MAIL_TEST_ADDRESSES) einladen.');
    }

    if (await hasOpenInvitation(input.email)) {
        throw new InvitationRequestError('An diese Mail-Adresse gibt es schon eine offene Einladung.');
    }

    // ToDo: accounts in /kontostatus/nie-aktiviert can be invited again.
    if ((await keycloakFindUserByEmail(input.email)) !== null) {
        throw new InvitationRequestError('Mit dieser Mail-Adresse gibt es schon ein Konto.');
    }

    const reviewRequired = await requiresReview(userId);
    const invitation = await createInvitation({ ...input, invitedBy: userId, reviewRequired });
    return { id: invitation.id, reviewRequired };
};
