import type { Group, InvitationEntry } from '@/db/schema';
import { ACCOUNT_STATUS_GROUP_PATHS } from '@/lib/constants';
import { getGroupById } from '@/lib/db/groupActions';
import { addMemberMirror, claimInvitation, getGroupByPath, updateInvitation } from '@/lib/db/invitationActions';
import type { InvitationTypeDetails } from '@/lib/db/invitationTypeActions';
import { getInvitationType } from '@/lib/db/invitationTypeActions';
import { writeLogEntry } from '@/lib/db/logActions';
import { getUserById, upsertUserMirror } from '@/lib/db/userActions';
import { INVITATION_VALIDITY_DAYS } from '@/lib/invitation/constants';
import { reactivateAccount } from '@/lib/invitation/lifecycle';
import { formatInvitationName, renderMailTemplate } from '@/lib/invitation/mailTemplate';
import { notifySystemAdmins } from '@/lib/invitation/notifications';
import { generatePassphrase } from '@/lib/invitation/passphrase';
import { formatInvitationDate, getNexusLoginUrl } from '@/lib/invitation/sampleValues';
import type { InvitationStatus } from '@/lib/invitation/status';
import { findFreeUsername } from '@/lib/invitation/username';
import { keycloakCreateUser, keycloakFindUserByEmail, keycloakGetUser, keycloakSetTemporaryPassword } from '@/lib/keycloak/userActions';
import { keycloakAddUserToGroup } from '@/lib/keycloak/userActions';
import { sendMail } from '@/lib/mail/mailer';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { addDays } from 'date-fns';

export interface InvitationActor {
    userId: string;
    ipAddress: string;
}

// Expected problems.
class InvitationProcessingError extends Error {}

const LAST_ERROR_MAX = 1000;

const loadType = async (invitation: InvitationEntry): Promise<InvitationTypeDetails> => {
    const type = await getInvitationType(invitation.typeId);
    if (type === null) {
        throw new InvitationProcessingError('Die Einladungsart wurde gelöscht.');
    }
    return type;
};

// The invited status group and the default groups of the type.
const loadGroups = async (type: InvitationTypeDetails): Promise<Array<Group>> => {
    const invitedGroup = await getGroupByPath(ACCOUNT_STATUS_GROUP_PATHS.invited);
    if (invitedGroup === null || !isNotEmptyString(invitedGroup.memberGroup)) {
        throw new InvitationProcessingError(`Die Status-Gruppe ${ACCOUNT_STATUS_GROUP_PATHS.invited} fehlt in der Nexus-DB.`);
    }

    const groups: Array<Group> = [invitedGroup];
    for (const ref of type.defaultGroups) {
        const group = await getGroupById(ref.id);
        if (group === null || !isNotEmptyString(group.memberGroup)) {
            throw new InvitationProcessingError(`Die Standardgruppe „${ref.name}“ gibt es nicht mehr oder sie hat keine Mitgliedsgruppe.`);
        }
        groups.push(group);
    }
    return groups;
};

// Creates the account or reuses the one from an earlier attempt. Returns its id and username.
const ensureAccount = async (
    invitation: InvitationEntry,
    type: InvitationTypeDetails,
    actor: InvitationActor,
): Promise<{ userId: string; username: string }> => {
    // A retry after an error or a never activated account invited again.
    if (invitation.userId !== null) {
        const existing = await keycloakGetUser(invitation.userId);
        if (existing?.username === undefined) {
            throw new InvitationProcessingError('Das Konto zu dieser Einladung gibt es in Keycloak nicht mehr.');
        }
        await reactivateAccount(invitation.userId, actor);
        return { userId: invitation.userId, username: existing.username };
    }

    // An account with this address may have been created since the invitation was made.
    if ((await keycloakFindUserByEmail(invitation.email)) !== null) {
        throw new InvitationProcessingError('Es gibt inzwischen ein Konto mit dieser Mail-Adresse.');
    }

    const username = await findFreeUsername(invitation.firstName, invitation.lastName);
    const userId = await keycloakCreateUser({
        username,
        firstName: invitation.firstName,
        lastName: invitation.lastName,
        email: invitation.email,
    });
    await upsertUserMirror({
        id: userId,
        username,
        displayName: formatInvitationName(invitation.firstName, invitation.lastName),
        email: invitation.email,
        enabled: true,
    });
    await updateInvitation(invitation.id, { userId });
    await writeLogEntry({
        userId: actor.userId,
        ipAddress: actor.ipAddress,
        eventType: 'invitation.account',
        affectedUserId: userId,
        affectedGroupId: null,
        description: `Konto ${username} für eine Einladung angelegt (${type.name}).`,
    });

    return { userId, username };
};

const addToGroups = async (userId: string, groups: Array<Group>, actor: InvitationActor): Promise<void> => {
    for (const group of groups) {
        if (group.memberGroup === null) {
            continue;
        }
        await keycloakAddUserToGroup(userId, group.memberGroup);
        await addMemberMirror(userId, group.id);
        await writeLogEntry({
            userId: actor.userId,
            ipAddress: actor.ipAddress,
            eventType: 'group.add',
            affectedUserId: userId,
            affectedGroupId: group.id,
            description: 'Bei einer Einladung als Mitglied hinzugefügt.',
        });
    }
};

/**
 * Creates the account (or reuses it after a failed attempt),
 * sets a new temporary password, adds the groups and sends the welcome mail.
 */
export const processInvitation = async (
    invitationId: string,
    actor: InvitationActor,
    from: Array<InvitationStatus> = ['queued'],
): Promise<void> => {
    const invitation = await claimInvitation(invitationId, from);
    if (invitation === null) {
        return;
    }

    try {
        const type = await loadType(invitation);
        const groups = await loadGroups(type);
        const { userId, username } = await ensureAccount(invitation, type, actor);

        const password = generatePassphrase();
        await keycloakSetTemporaryPassword(userId, password);
        await addToGroups(userId, groups, actor);

        const sentAt = new Date();
        const expiresAt = addDays(sentAt, INVITATION_VALIDITY_DAYS);
        const inviter = await getUserById(invitation.invitedBy);
        const values = {
            vorname: invitation.firstName,
            nachname: invitation.lastName ?? '',
            name: formatInvitationName(invitation.firstName, invitation.lastName),
            benutzername: username,
            email: invitation.email,
            passwort: password,
            loginUrl: getNexusLoginUrl(),
            ablaufdatum: formatInvitationDate(expiresAt),
            eingeladenVon: inviter?.displayName ?? inviter?.username ?? '',
        };

        const delivery = await sendMail({
            to: invitation.email,
            subject: renderMailTemplate(type.mailSubject, values),
            text: renderMailTemplate(type.mailBody, values),
            replyTo: type.replyTo ?? undefined,
        });
        if (delivery.status === 'skipped') {
            throw new InvitationProcessingError(`Die Willkommensmail wurde nicht verschickt: ${delivery.reason}`);
        }

        await updateInvitation(invitation.id, { status: 'sent', sentAt, expiresAt, lastError: null });
        await writeLogEntry({
            userId: actor.userId,
            ipAddress: actor.ipAddress,
            eventType: 'invitation.send',
            affectedUserId: userId,
            affectedGroupId: null,
            description: `Willkommensmail verschickt (${type.name}).`,
        });
    } catch (error: unknown) {
        // eslint-disable-next-line no-console
        console.error('[processInvitation]', error);
        const message =
            error instanceof InvitationProcessingError
                ? error.message
                : `Unerwarteter Fehler: ${error instanceof Error ? error.message : String(error)}`;
        await updateInvitation(invitation.id, { status: 'failed', lastError: message.slice(0, LAST_ERROR_MAX) });
        await notifySystemAdmins('Eine Einladung konnte nicht verschickt werden. Details stehen in der Einladungsverwaltung.');
    }
};
