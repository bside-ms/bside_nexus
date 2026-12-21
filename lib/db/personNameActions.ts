import type { SQL } from 'drizzle-orm';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { userProfilesTable, usersTable } from '@/db/schema';

export interface ProfileName {
    firstName: string;
    lastName: string;
}

// Current version of a person profile: old versions carry updatedAt, deleted ones deleteAt.
const isCurrentPersonProfile = and(
    isNull(userProfilesTable.updatedAt),
    isNull(userProfilesTable.deleteAt),
    eq(userProfilesTable.profileKind, 'person'),
);

// Full name from the current profile of the user in the outer query, NULL without a profile.
const profileFullNameSql = sql<string | null>`(
    select nullif(trim(concat_ws(' ', ${userProfilesTable.firstName}, ${userProfilesTable.lastName})), '')
    from ${userProfilesTable}
    where ${userProfilesTable.userId} = ${usersTable.id} and ${isCurrentPersonProfile}
    limit 1
)`;

/**
 * HRP name of a person: from the profile, otherwise the display name from Keycloak.
 * Replaces usersTable.displayName in queries that select from usersTable.
 */
export const hrpPersonNameSql = (): SQL<string | null> => sql<string | null>`coalesce(${profileFullNameSql}, ${usersTable.displayName})`;

/**
 * Names from the current profiles. Users without a profile are missing in the map.
 */
export async function getProfileNames(userIds: Array<string>): Promise<Map<string, ProfileName>> {
    if (userIds.length === 0) {
        return new Map();
    }

    const rows = await db
        .select({ userId: userProfilesTable.userId, firstName: userProfilesTable.firstName, lastName: userProfilesTable.lastName })
        .from(userProfilesTable)
        .where(and(inArray(userProfilesTable.userId, userIds), isCurrentPersonProfile));

    const names = new Map<string, ProfileName>();
    for (const row of rows) {
        if (row.userId !== null) {
            names.set(row.userId, { firstName: row.firstName.trim(), lastName: row.lastName?.trim() ?? '' });
        }
    }
    return names;
}

export const formatProfileName = (name: ProfileName): string => [name.firstName, name.lastName].filter((part) => part !== '').join(' ');
