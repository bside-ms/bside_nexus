import type UserRepresentation from '@keycloak/keycloak-admin-client/lib/defs/userRepresentation';
import { isNil } from 'lodash-es';
import getClient from '@/lib/keycloak/getClient';

// Improving our DX since some fields are always set, also declaring our custom attributes here.
export type AugmentedUserRepresentation = UserRepresentation &
    Required<Pick<UserRepresentation, 'id' | 'username' | 'firstName' | 'email' | 'emailVerified'>> & {
        attributes: {
            redmineId?: string;
            mattermostId?: string;
        };
    };

export const augmentUser = (user: UserRepresentation): AugmentedUserRepresentation | null => {
    if (
        isNil(user.id) ||
        isNil(user.username) ||
        isNil(user.firstName) ||
        isNil(user.email) ||
        isNil(user.emailVerified) ||
        isNil(user.enabled)
    ) {
        return null;
    }

    return {
        ...user,
        id: user.id,
        username: user.username,
        firstName: user.firstName,
        email: user.email,
        emailVerified: user.emailVerified,
        enabled: user.enabled,
        attributes: {
            redmineId: Array.isArray(user.attributes?.redmineId) ? user.attributes.redmineId[0] : undefined,
            mattermostId: Array.isArray(user.attributes?.mattermostId) ? user.attributes.mattermostId[0] : undefined,
        },
    };
};

export const keycloakGetAllUsers = async (): Promise<Array<UserRepresentation>> => {
    return (await getClient()).users.find({ first: 0, max: 9999 });
};

export const keycloakRemoveUserFromGroup = async (userId: string, groupId: string): Promise<string> => {
    return (await getClient()).users.delFromGroup({ id: userId, groupId });
};

export const keycloakAddUserToGroup = async (userId: string, groupId: string): Promise<string> => {
    return (await getClient()).users.addToGroup({ id: userId, groupId });
};

export interface KeycloakNameParts {
    firstName: string;
    lastName: string;
}

export const keycloakGetNameParts = async (userIds: Array<string>): Promise<Map<string, KeycloakNameParts>> => {
    const client = await getClient();
    const users = await Promise.all(userIds.map(async (id) => client.users.findOne({ id })));

    const names = new Map<string, KeycloakNameParts>();
    for (const user of users) {
        if (!isNil(user?.id)) {
            names.set(user.id, { firstName: user.firstName?.trim() ?? '', lastName: user.lastName?.trim() ?? '' });
        }
    }
    return names;
};

// Exact match on the mail address.
export const keycloakFindUserByEmail = async (email: string): Promise<UserRepresentation | null> => {
    const normalized = email.trim().toLowerCase();
    const users = await (await getClient()).users.find({ email: normalized, exact: true, max: 5 });
    return users.find((user) => (user.email ?? '').toLowerCase() === normalized) ?? null;
};

export const keycloakUsernameExists = async (username: string): Promise<boolean> => {
    const users = await (await getClient()).users.find({ username, exact: true, max: 5 });
    return users.some((user) => user.username === username);
};

export const keycloakGetUser = async (userId: string): Promise<UserRepresentation | null> =>
    (await (await getClient()).users.findOne({ id: userId })) ?? null;

export interface KeycloakNewUser {
    username: string;
    firstName: string;
    lastName: string | null;
    email: string;
}

/**
 * Creates an enabled account with a verified mail address and returns its id.
 */
export const keycloakCreateUser = async ({ username, firstName, lastName, email }: KeycloakNewUser): Promise<string> => {
    const { id } = await (
        await getClient()
    ).users.create({
        username,
        firstName,
        ...(lastName === null ? {} : { lastName }),
        email,
        emailVerified: true,
        enabled: true,
    });
    return id;
};

// A temporary password makes Keycloak ask for a new one at the first login (UPDATE_PASSWORD).
export const keycloakSetTemporaryPassword = async (userId: string, password: string): Promise<void> => {
    await (await getClient()).users.resetPassword({ id: userId, credential: { type: 'password', value: password, temporary: true } });
};

export interface KeycloakUserGroup {
    id: string;
    path: string;
}

// Direct group memberships of an account.
export const keycloakListUserGroups = async (userId: string): Promise<Array<KeycloakUserGroup>> => {
    const groups = await (await getClient()).users.listGroups({ id: userId, first: 0, max: 1000, briefRepresentation: true });
    return groups.flatMap((group) => (group.id === undefined || group.path === undefined ? [] : [{ id: group.id, path: group.path }]));
};

export const keycloakSetUserEnabled = async (userId: string, enabled: boolean): Promise<void> => {
    await (await getClient()).users.update({ id: userId }, { enabled });
};

export const keycloakHasPassword = async (userId: string): Promise<boolean> => {
    const credentials = await (await getClient()).users.getCredentials({ id: userId });
    return credentials.some((credential) => credential.type === 'password');
};

export const keycloakRemovePassword = async (userId: string): Promise<void> => {
    const client = await getClient();
    const credentials = await client.users.getCredentials({ id: userId });
    for (const credential of credentials) {
        if (credential.type === 'password' && credential.id !== undefined) {
            await client.users.deleteCredential({ id: userId, credentialId: credential.id });
        }
    }
};
