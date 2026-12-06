import { createInvitation, getLatestInvitationOfUser, hasOpenInvitation, listUsableInvitationTypes } from '@/lib/db/invitationActions';
import { getUserById, upsertUserMirror } from '@/lib/db/userActions';
import { isProduction } from '@/lib/environment';
import { isNeverActivatedAccount } from '@/lib/invitation/lifecycle';
import { formatInvitationName } from '@/lib/invitation/mailTemplate';
import { keycloakFindUserByEmail } from '@/lib/keycloak/userActions';
import { getMailTestAddresses } from '@/lib/mail/mailer';
import type { InvitationCreateInput } from '@/lib/validation/invitationSchemas';

// Expected problems with a message for the inviter. They must not depend on the review flag.
export class InvitationRequestError extends Error {}

// ToDo: members of the review group, unless they are system admins.
const requiresReview = (_userId: string): Promise<boolean> => Promise.resolve(false);

// An existing account may only be invited again if it was never activated.
const findReinvitableAccount = async (email: string): Promise<{ userId: string; previousInvitationId: string | null } | null> => {
    const account = await keycloakFindUserByEmail(email);
    if (account === null) {
        return null;
    }
    if (account.id === undefined || !(await isNeverActivatedAccount(account.id))) {
        throw new InvitationRequestError('Mit dieser Mail-Adresse gibt es schon ein Konto.');
    }

    if ((await getUserById(account.id)) === null) {
        await upsertUserMirror({
            id: account.id,
            username: account.username ?? '',
            displayName: formatInvitationName(account.firstName ?? '', account.lastName ?? null),
            email: account.email ?? email,
            enabled: account.enabled ?? false,
        });
    }
    const previous = await getLatestInvitationOfUser(account.id);
    return { userId: account.id, previousInvitationId: previous?.id ?? null };
};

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

    const existing = await findReinvitableAccount(input.email);

    const reviewRequired = await requiresReview(userId);
    const invitation = await createInvitation({
        ...input,
        invitedBy: userId,
        reviewRequired,
        userId: existing?.userId ?? null,
        previousInvitationId: existing?.previousInvitationId ?? null,
    });
    return { id: invitation.id, reviewRequired };
};
