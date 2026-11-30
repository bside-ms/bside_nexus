import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { db } from '@/db';
import { keySafeCodesTable, userProfilesTable } from '@/db/schema';
import { formatProfileName, formatSafeCodeNumber } from '@/lib/key/constants';
import { KeyActionError } from '@/lib/key/errors';
import { format } from 'date-fns';

export interface SafeCodeInput {
    codeNumber: number;
    userProfileId: string | null;
    comment: string | null;
}

export interface SafeCodeListEntry {
    id: string;
    codeNumber: number;
    userProfileId: string | null;
    profileName: string | null;
    profileNumber: number | null;
    // Nexus account of the linked profile, for the audit log
    profileUserId: string | null;
    comment: string | null;
    // YYYY-MM-DD
    createdOn: string;
    // YYYY-MM-DD, null = active
    deactivatedOn: string | null;
}

interface SafeCodeFilter {
    id?: string;
    userProfileId?: string;
}

const selectSafeCodes = async (filter: SafeCodeFilter = {}): Promise<Array<SafeCodeListEntry>> => {
    const rows = await db
        .select({
            id: keySafeCodesTable.id,
            codeNumber: keySafeCodesTable.codeNumber,
            userProfileId: keySafeCodesTable.userProfileId,
            comment: keySafeCodesTable.comment,
            createdAt: keySafeCodesTable.createdAt,
            deactivatedAt: keySafeCodesTable.deactivatedAt,
            firstName: userProfilesTable.firstName,
            lastName: userProfilesTable.lastName,
            profileNumber: userProfilesTable.profileNumber,
            profileUserId: userProfilesTable.userId,
        })
        .from(keySafeCodesTable)
        .leftJoin(userProfilesTable, eq(userProfilesTable.id, keySafeCodesTable.userProfileId))
        .where(
            and(
                isNull(keySafeCodesTable.deletedAt),
                ...(filter.id === undefined ? [] : [eq(keySafeCodesTable.id, filter.id)]),
                ...(filter.userProfileId === undefined ? [] : [eq(keySafeCodesTable.userProfileId, filter.userProfileId)]),
            ),
        )
        .orderBy(asc(keySafeCodesTable.codeNumber));

    return rows.map((row) => ({
        id: row.id,
        codeNumber: row.codeNumber,
        userProfileId: row.userProfileId,
        profileName: row.firstName === null ? null : formatProfileName({ firstName: row.firstName, lastName: row.lastName }),
        profileNumber: row.profileNumber,
        profileUserId: row.profileUserId,
        comment: row.comment,
        createdOn: format(row.createdAt, 'yyyy-MM-dd'),
        deactivatedOn: row.deactivatedAt === null ? null : format(row.deactivatedAt, 'yyyy-MM-dd'),
    }));
};

export const listSafeCodes = async (): Promise<Array<SafeCodeListEntry>> => selectSafeCodes();

export const listSafeCodesOfProfile = async (userProfileId: string): Promise<Array<SafeCodeListEntry>> =>
    selectSafeCodes({ userProfileId });

const getSafeCode = async (id: string): Promise<SafeCodeListEntry | null> => {
    const [entry] = await selectSafeCodes({ id });
    return entry ?? null;
};

export interface SafeCodeProfileOption {
    id: string;
    label: string;
}

// Persons only, key safes get no safe code.
export const listSafeCodeProfileOptions = async (): Promise<Array<SafeCodeProfileOption>> => {
    const profiles = await db
        .select({
            id: userProfilesTable.id,
            firstName: userProfilesTable.firstName,
            lastName: userProfilesTable.lastName,
            profileNumber: userProfilesTable.profileNumber,
        })
        .from(userProfilesTable)
        .where(and(isNull(userProfilesTable.deleteAt), ne(userProfilesTable.profileKind, 'safe')));

    return profiles
        .map((profile) => ({
            id: profile.id,
            label: `${formatProfileName(profile)}${profile.profileNumber === null ? '' : ` (Profil-Nr. ${profile.profileNumber})`}`,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'de'));
};

// Also enforced by a unique index.
const assertCodeNumberFree = async (codeNumber: number, exceptId?: string): Promise<void> => {
    const [taken] = await db
        .select({ id: keySafeCodesTable.id })
        .from(keySafeCodesTable)
        .where(
            and(
                eq(keySafeCodesTable.codeNumber, codeNumber),
                isNull(keySafeCodesTable.deletedAt),
                ...(exceptId === undefined ? [] : [ne(keySafeCodesTable.id, exceptId)]),
            ),
        )
        .limit(1);
    if (taken !== undefined) {
        throw new KeyActionError(`Die Kennung ${formatSafeCodeNumber(codeNumber)} ist bereits vergeben.`, 409);
    }
};

const assertPersonProfile = async (userProfileId: string | null): Promise<void> => {
    if (userProfileId === null) {
        return;
    }
    const [profile] = await db
        .select({ profileKind: userProfilesTable.profileKind })
        .from(userProfilesTable)
        .where(and(eq(userProfilesTable.id, userProfileId), isNull(userProfilesTable.deleteAt)))
        .limit(1);
    if (profile === undefined) {
        throw new KeyActionError('Das Profil gibt es nicht (mehr).', 404);
    }
    if (profile.profileKind === 'safe') {
        throw new KeyActionError('Tresorcodes können nur Personen zugeordnet werden.', 400);
    }
};

/**
 * Assigns a safe code number to a profile.
 * This function is triggered by the /api/key/safe-codes endpoint.
 */
export const createSafeCode = async (input: SafeCodeInput, createdBy: string): Promise<SafeCodeListEntry> => {
    await assertCodeNumberFree(input.codeNumber);
    await assertPersonProfile(input.userProfileId);

    const id = crypto.randomUUID();
    await db.insert(keySafeCodesTable).values({ id, ...input, createdBy });

    const entry = await getSafeCode(id);
    if (entry === null) {
        throw new Error('Creating the safe code failed');
    }
    return entry;
};

export interface SafeCodeChange {
    before: SafeCodeListEntry;
    after: SafeCodeListEntry;
}

/**
 * Changes the number, profile or note of a safe code.
 * This function is triggered by the /api/key/safe-codes/[id] endpoint.
 */
export const updateSafeCode = async (id: string, input: SafeCodeInput): Promise<SafeCodeChange> => {
    const before = await getSafeCode(id);
    if (before === null) {
        throw new KeyActionError('Den Tresorcode gibt es nicht (mehr).', 404);
    }
    await assertCodeNumberFree(input.codeNumber, id);
    // An unchanged link is not checked again.
    if (input.userProfileId !== before.userProfileId) {
        await assertPersonProfile(input.userProfileId);
    }

    await db
        .update(keySafeCodesTable)
        .set({ ...input, updatedAt: new Date() })
        .where(and(eq(keySafeCodesTable.id, id), isNull(keySafeCodesTable.deletedAt)));

    const after = await getSafeCode(id);
    if (after === null) {
        throw new KeyActionError('Den Tresorcode gibt es nicht (mehr).', 404);
    }
    return { before, after };
};

/**
 * Deactivates or reactivates a safe code. It keeps its number and its profile.
 * This function is triggered by the /api/key/safe-codes/[id]/status endpoint.
 */
export const setSafeCodeActive = async (id: string, active: boolean, changedBy: string): Promise<SafeCodeListEntry> => {
    const before = await getSafeCode(id);
    if (before === null) {
        throw new KeyActionError('Den Tresorcode gibt es nicht (mehr).', 404);
    }
    if ((before.deactivatedOn === null) === active) {
        throw new KeyActionError(active ? 'Der Tresorcode ist bereits aktiv.' : 'Der Tresorcode ist bereits deaktiviert.', 409);
    }

    await db
        .update(keySafeCodesTable)
        .set(active ? { deactivatedAt: null, deactivatedBy: null } : { deactivatedAt: new Date(), deactivatedBy: changedBy })
        .where(and(eq(keySafeCodesTable.id, id), isNull(keySafeCodesTable.deletedAt)));

    const after = await getSafeCode(id);
    if (after === null) {
        throw new KeyActionError('Den Tresorcode gibt es nicht (mehr).', 404);
    }
    return after;
};

/**
 * Releases a safe code. The number is free again, the row stays as history.
 * This function is triggered by the /api/key/safe-codes/[id] endpoint.
 */
export const releaseSafeCode = async (id: string, deletedBy: string): Promise<SafeCodeListEntry> => {
    const entry = await getSafeCode(id);
    if (entry === null) {
        throw new KeyActionError('Den Tresorcode gibt es nicht (mehr).', 404);
    }
    await db
        .update(keySafeCodesTable)
        .set({ deletedAt: new Date(), deletedBy })
        .where(and(eq(keySafeCodesTable.id, id), isNull(keySafeCodesTable.deletedAt)));
    return entry;
};
