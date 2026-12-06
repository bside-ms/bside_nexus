import type { Group, InvitationEntry } from '@/db/schema';
import { ACCOUNT_STATUS_GROUP_PATHS, ACCOUNT_STATUS_ROOT } from '@/lib/constants';
import {
    addMemberMirror,
    countStaleInvitations,
    finishInvitation,
    getGroupByMembershipGroup,
    getGroupByPath,
    listInvitationsToExpire,
    listSentInvitations,
    removeMemberMirror,
} from '@/lib/db/invitationActions';
import { writeLogEntry } from '@/lib/db/logActions';
import { setUserMirrorEnabled } from '@/lib/db/userActions';
import { INVITATION_VALIDITY_DAYS } from '@/lib/invitation/constants';
import { notifySystemAdmins } from '@/lib/invitation/notifications';
import type { KeycloakUserGroup } from '@/lib/keycloak/userActions';
import {
    keycloakAddUserToGroup,
    keycloakGetUser,
    keycloakHasPassword,
    keycloakListUserGroups,
    keycloakRemovePassword,
    keycloakRemoveUserFromGroup,
    keycloakSetUserEnabled,
} from '@/lib/keycloak/userActions';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { subDays } from 'date-fns';

// Audit log "IP address" of changes made by the background job or the login event.
export const SYSTEM_IP_ADDRESS = 'system';

// Stale review or failed invitations trigger the daily reminder after this time.
const REMINDER_AFTER_DAYS = 2;

export interface MembershipActor {
    userId: string;
    ipAddress: string;
}

const getStatusGroup = async (path: string): Promise<Group & { memberGroup: string }> => {
    const group = await getGroupByPath(path);
    if (group === null || !isNotEmptyString(group.memberGroup)) {
        throw new Error(`Status group ${path} is missing in the Nexus DB (run populate).`);
    }
    return { ...group, memberGroup: group.memberGroup };
};

const isUnderStatusRoot = (path: string): boolean => path.startsWith(`${ACCOUNT_STATUS_ROOT}/`);

/**
 * Removes the account from a status group if it is a member. Keycloak, DB mirror and audit log.
 */
export const leaveStatusGroup = async (
    userId: string,
    path: string,
    memberships: Array<KeycloakUserGroup>,
    actor: MembershipActor,
    reason: string,
): Promise<void> => {
    const group = await getStatusGroup(path);
    if (!memberships.some((membership) => membership.id === group.memberGroup)) {
        return;
    }
    await keycloakRemoveUserFromGroup(userId, group.memberGroup);
    await removeMemberMirror(userId, group.id);
    await writeLogEntry({ ...actor, eventType: 'group.remove', affectedUserId: userId, affectedGroupId: group.id, description: reason });
};

const joinStatusGroup = async (
    userId: string,
    path: string,
    memberships: Array<KeycloakUserGroup>,
    actor: MembershipActor,
    reason: string,
): Promise<void> => {
    const group = await getStatusGroup(path);
    if (memberships.some((membership) => membership.id === group.memberGroup)) {
        return;
    }
    await keycloakAddUserToGroup(userId, group.memberGroup);
    await addMemberMirror(userId, group.id);
    await writeLogEntry({ ...actor, eventType: 'group.add', affectedUserId: userId, affectedGroupId: group.id, description: reason });
};

/**
 * True if the account is in /kontostatus/nie-aktiviert (live from Keycloak).
 */
export const isNeverActivatedAccount = async (userId: string): Promise<boolean> => {
    const group = await getStatusGroup(ACCOUNT_STATUS_GROUP_PATHS.neverActivated);
    const memberships = await keycloakListUserGroups(userId);
    return memberships.some((membership) => membership.id === group.memberGroup);
};

/**
 * Before a new invitation to an existing account: leave "nie-aktiviert" and enable the account.
 */
export const reactivateAccount = async (userId: string, actor: MembershipActor): Promise<void> => {
    const memberships = await keycloakListUserGroups(userId);
    await leaveStatusGroup(userId, ACCOUNT_STATUS_GROUP_PATHS.neverActivated, memberships, actor, 'Erneut eingeladen.');
    const user = await keycloakGetUser(userId);
    if (user?.enabled !== true) {
        await keycloakSetUserEnabled(userId, true);
        await setUserMirrorEnabled(userId, true);
        await writeLogEntry({
            ...actor,
            eventType: 'invitation.reactivate',
            affectedUserId: userId,
            affectedGroupId: null,
            description: 'Konto für eine erneute Einladung aktiviert.',
        });
    }
};

/**
 * Activated = the temporary password has been replaced (no UPDATE_PASSWORD, but a password).
 * Null if the account no longer exists.
 */
const isAccountActivated = async (userId: string): Promise<boolean | null> => {
    const user = await keycloakGetUser(userId);
    if (user === null) {
        return null;
    }
    if ((user.requiredActions ?? []).includes('UPDATE_PASSWORD')) {
        return false;
    }
    return keycloakHasPassword(userId);
};

const acceptInvitation = async (invitation: InvitationEntry, userId: string): Promise<boolean> => {
    const actor = { userId, ipAddress: SYSTEM_IP_ADDRESS };
    const memberships = await keycloakListUserGroups(userId);
    await leaveStatusGroup(userId, ACCOUNT_STATUS_GROUP_PATHS.invited, memberships, actor, 'Einladung angenommen.');

    if (!(await finishInvitation(invitation.id, invitation.status, { status: 'accepted', acceptedAt: new Date() }))) {
        return false;
    }
    await writeLogEntry({
        ...actor,
        eventType: 'invitation.accept',
        affectedUserId: userId,
        affectedGroupId: null,
        description: 'Einladung angenommen (Passwort geändert).',
    });
    return true;
};

/**
 * Marks a sent invitation as accepted once the account has its own password.
 */
export const checkAcceptance = async (invitation: InvitationEntry): Promise<boolean> => {
    if (invitation.status !== 'sent' || invitation.userId === null) {
        return false;
    }
    if ((await isAccountActivated(invitation.userId)) !== true) {
        return false;
    }
    return acceptInvitation(invitation, invitation.userId);
};

/**
 * Accepts open invitations of the user right away. Called on login, never throws.
 */
export const acceptInvitationsOnLogin = async (userId: string): Promise<void> => {
    try {
        for (const invitation of await listSentInvitations(userId)) {
            await checkAcceptance(invitation);
        }
    } catch (error: unknown) {
        // eslint-disable-next-line no-console
        console.error('[acceptInvitationsOnLogin]', error);
    }
};

// Removes all groups except the status groups, moves the account to "nie-aktiviert", disables it and drops the password.
const retireAccount = async (userId: string): Promise<void> => {
    const actor = { userId, ipAddress: SYSTEM_IP_ADDRESS };
    const memberships = await keycloakListUserGroups(userId);

    for (const membership of memberships) {
        if (isUnderStatusRoot(membership.path)) {
            continue;
        }
        await keycloakRemoveUserFromGroup(userId, membership.id);
        const group = await getGroupByMembershipGroup(membership.id);
        if (group !== null) {
            await removeMemberMirror(userId, group.id);
        }
        await writeLogEntry({
            ...actor,
            eventType: 'group.remove',
            affectedUserId: userId,
            affectedGroupId: group?.id ?? null,
            description: `Einladung verfallen, aus ${membership.path} entfernt.`,
        });
    }

    await leaveStatusGroup(userId, ACCOUNT_STATUS_GROUP_PATHS.invited, memberships, actor, 'Einladung verfallen.');
    await joinStatusGroup(userId, ACCOUNT_STATUS_GROUP_PATHS.neverActivated, memberships, actor, 'Einladung verfallen.');

    await keycloakSetUserEnabled(userId, false);
    await keycloakRemovePassword(userId);
    await setUserMirrorEnabled(userId, false);
};

/**
 * Expires an invitation. A never activated account is retired; an activated one is left alone.
 * Returns the resulting status, or null if another process changed the invitation meanwhile.
 */
export const expireInvitation = async (invitation: InvitationEntry): Promise<'expired' | 'accepted' | null> => {
    const { userId } = invitation;
    let accountNote = 'ohne Konto';

    if (userId !== null) {
        const activated = await isAccountActivated(userId);
        if (activated === true && invitation.status === 'sent') {
            return (await acceptInvitation(invitation, userId)) ? 'accepted' : null;
        }
        // Invitations that were never approved have not changed the (re-invited) account.
        const neverProcessed = invitation.status === 'in_review' || invitation.status === 'rejected';
        if (neverProcessed) {
            accountNote = 'Konto unverändert, Einladung nie freigegeben';
        } else if (activated === false) {
            await retireAccount(userId);
            accountNote = 'Konto deaktiviert';
        } else {
            // The account is gone or in use (e.g. activated by other means). Leave it as it is.
            accountNote = activated === null ? 'Konto existiert nicht mehr' : 'Konto bleibt, es ist schon aktiviert';
        }
    }

    if (!(await finishInvitation(invitation.id, invitation.status, { status: 'expired', expiredAt: new Date() }))) {
        return null;
    }
    await writeLogEntry({
        userId: userId ?? invitation.invitedBy,
        ipAddress: SYSTEM_IP_ADDRESS,
        eventType: 'invitation.expire',
        affectedUserId: userId,
        affectedGroupId: null,
        description: `Einladung verfallen (vorher ${invitation.status}, ${accountNote}).`,
    });
    return 'expired';
};

export interface InvitationJobResult {
    accepted: number;
    expired: number;
    errors: number;
    reminded: number | null;
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Background job: acceptance, expiry and (optionally) the reminder to system admins.
 * This function is triggered by the db/invitationJobs.ts script (npm run invitations:jobs).
 */
export const runInvitationJobs = async (options: { reminder: boolean }): Promise<InvitationJobResult> => {
    const result: InvitationJobResult = { accepted: 0, expired: 0, errors: 0, reminded: null };
    const now = new Date();

    for (const invitation of await listSentInvitations()) {
        try {
            if (await checkAcceptance(invitation)) {
                result.accepted += 1;
            }
        } catch (error: unknown) {
            result.errors += 1;
            // eslint-disable-next-line no-console
            console.error(`[invitations] acceptance check of ${invitation.id} failed:`, describeError(error));
        }
    }

    // A failed expiry is retried in the next run.
    for (const invitation of await listInvitationsToExpire(now, subDays(now, INVITATION_VALIDITY_DAYS))) {
        try {
            const status = await expireInvitation(invitation);
            if (status === 'expired') {
                result.expired += 1;
            } else if (status === 'accepted') {
                result.accepted += 1;
            }
        } catch (error: unknown) {
            result.errors += 1;
            // eslint-disable-next-line no-console
            console.error(`[invitations] expiry of ${invitation.id} failed:`, describeError(error));
        }
    }

    if (options.reminder) {
        const stale = await countStaleInvitations(subDays(now, REMINDER_AFTER_DAYS));
        result.reminded = stale;
        if (stale > 0) {
            await notifySystemAdmins(
                stale === 1
                    ? `Eine Einladung wartet seit mehr als ${REMINDER_AFTER_DAYS} Tagen auf eine Prüfung oder ist fehlgeschlagen.`
                    : `${stale} Einladungen warten seit mehr als ${REMINDER_AFTER_DAYS} Tagen auf eine Prüfung oder sind fehlgeschlagen.`,
            );
        }
    }

    return result;
};
