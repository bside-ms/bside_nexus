import type { ProfileName } from '@/lib/db/personNameActions';
import { getProfileNames } from '@/lib/db/personNameActions';
import type { KeycloakNameParts } from '@/lib/keycloak/userActions';
import { keycloakGetNameParts } from '@/lib/keycloak/userActions';

export interface PersonName {
    firstName: string;
    lastName: string;
}

export interface LoadedNames {
    profiles: Map<string, ProfileName>;
    keycloak: Map<string, KeycloakNameParts>;
}

const splitDisplayName = (displayName: string): PersonName => {
    const trimmed = displayName.trim();
    const index = trimmed.lastIndexOf(' ');
    return index === -1 ? { firstName: '', lastName: trimmed } : { firstName: trimmed.slice(0, index), lastName: trimmed.slice(index + 1) };
};

/**
 * First and last name for HRP lists: from the profile, otherwise from Keycloak, otherwise the split display name.
 */
export const resolveName = (names: LoadedNames, userId: string, displayName: string | null): PersonName => {
    const profileName = names.profiles.get(userId);
    if (profileName !== undefined) {
        return profileName;
    }

    const keycloakName = names.keycloak.get(userId);
    const lastName = keycloakName?.lastName ?? '';
    if (keycloakName !== undefined && lastName !== '' && lastName !== '.') {
        // A display name change in Nexus writes the full name into firstName.
        const suffix = ` ${lastName}`;
        const { firstName } = keycloakName;
        return { firstName: firstName.endsWith(suffix) ? firstName.slice(0, -suffix.length) : firstName, lastName };
    }
    return splitDisplayName(displayName ?? keycloakName?.firstName ?? '');
};

/**
 * Profile names, and Keycloak names for users without a profile.
 */
export const loadNames = async (userIds: Array<string>): Promise<LoadedNames> => {
    const profiles = await getProfileNames(userIds);
    const withoutProfile = userIds.filter((userId) => !profiles.has(userId));
    if (withoutProfile.length === 0) {
        return { profiles, keycloak: new Map() };
    }

    try {
        return { profiles, keycloak: await keycloakGetNameParts(withoutProfile) };
    } catch {
        // Without Keycloak the display name is split instead.
        return { profiles, keycloak: new Map() };
    }
};
