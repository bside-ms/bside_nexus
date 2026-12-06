import { and, desc, eq, inArray, isNotNull, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import type { Group, InvitationEntry } from '@/db/schema';
import { groupsTable, invitationSettingsTable, invitationsTable, invitationTypesTable, membersTable, usersTable } from '@/db/schema';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import type { InvitationTypeDetails } from '@/lib/db/invitationTypeActions';
import { listInvitationTypes } from '@/lib/db/invitationTypeActions';
import type { InvitationStatus } from '@/lib/invitation/status';
import { isInvitationStatus, OPEN_INVITATION_STATUSES } from '@/lib/invitation/status';
import { v4 as uuidv4 } from 'uuid';

export interface InvitationTypeOption {
    id: string;
    name: string;
    description: string | null;
}

/**
 * Invitation types the user may use.
 */
export const listUsableInvitationTypes = async (userId: string): Promise<Array<InvitationTypeDetails>> => {
    const types = await listInvitationTypes();
    if (isGlobalAdmin(userId)) {
        return types;
    }

    const memberships = await db.select({ groupId: membersTable.groupId }).from(membersTable).where(eq(membersTable.userId, userId));
    const groupIds = new Set(memberships.map((membership) => membership.groupId));
    return types.filter((type) => type.inviterGroup !== null && groupIds.has(type.inviterGroup.id));
};

export const getGroupByPath = async (path: string): Promise<Group | null> => {
    const [group] = await db
        .select()
        .from(groupsTable)
        .where(and(eq(groupsTable.path, path), isNull(groupsTable.deletedAt)))
        .limit(1);
    return group ?? null;
};

export const hasOpenInvitation = async (email: string): Promise<boolean> => {
    const [row] = await db
        .select({ id: invitationsTable.id })
        .from(invitationsTable)
        .where(
            and(
                eq(sql`lower(${invitationsTable.email})`, email.trim().toLowerCase()),
                inArray(invitationsTable.status, [...OPEN_INVITATION_STATUSES]),
            ),
        )
        .limit(1);
    return row !== undefined;
};

export interface NewInvitation {
    typeId: string;
    firstName: string;
    lastName: string | null;
    email: string;
    invitedBy: string;
    reviewRequired: boolean;
    // Set when a never activated account is invited again.
    userId: string | null;
    previousInvitationId: string | null;
}

export const createInvitation = async (input: NewInvitation): Promise<InvitationEntry> => {
    const [row] = await db
        .insert(invitationsTable)
        .values({ id: uuidv4(), ...input, status: input.reviewRequired ? 'in_review' : 'queued' })
        .returning();
    if (row === undefined) {
        throw new Error('Failed to insert invitation');
    }
    return row;
};

export const getInvitation = async (id: string): Promise<InvitationEntry | null> => {
    const [row] = await db.select().from(invitationsTable).where(eq(invitationsTable.id, id)).limit(1);
    return row ?? null;
};

/**
 * Moves the invitation from one of the given statuses to "processing".
 */
export const claimInvitation = async (id: string, from: Array<InvitationStatus>): Promise<InvitationEntry | null> => {
    const [row] = await db
        .update(invitationsTable)
        .set({ status: 'processing', updatedAt: new Date() })
        .where(and(eq(invitationsTable.id, id), inArray(invitationsTable.status, from)))
        .returning();
    return row ?? null;
};

export const updateInvitation = async (
    id: string,
    values: Partial<Pick<InvitationEntry, 'status' | 'userId' | 'sentAt' | 'expiresAt' | 'lastError'>>,
): Promise<void> => {
    await db
        .update(invitationsTable)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(invitationsTable.id, id));
};

/**
 * Final transition (accepted or expired).
 */
export const finishInvitation = async (
    id: string,
    from: string,
    values: Pick<InvitationEntry, 'status'> & Partial<Pick<InvitationEntry, 'acceptedAt' | 'expiredAt'>>,
): Promise<boolean> => {
    const rows = await db
        .update(invitationsTable)
        .set({ ...values, updatedAt: new Date() })
        .where(and(eq(invitationsTable.id, id), eq(invitationsTable.status, from)))
        .returning({ id: invitationsTable.id });
    return rows.length > 0;
};

export const listSentInvitations = async (userId?: string): Promise<Array<InvitationEntry>> =>
    db
        .select()
        .from(invitationsTable)
        .where(and(eq(invitationsTable.status, 'sent'), userId === undefined ? undefined : eq(invitationsTable.userId, userId)));

// Sent ones after their expiry date.
// all other unfinished ones by their creation date.
export const listInvitationsToExpire = async (now: Date, createdBefore: Date): Promise<Array<InvitationEntry>> =>
    db
        .select()
        .from(invitationsTable)
        .where(
            or(
                and(eq(invitationsTable.status, 'sent'), isNotNull(invitationsTable.expiresAt), lt(invitationsTable.expiresAt, now)),
                and(notInArray(invitationsTable.status, ['sent', 'accepted', 'expired']), lt(invitationsTable.createdAt, createdBefore)),
            ),
        );

// Invitations waiting for a system admin (review or error) since before the given time.
export const countStaleInvitations = async (before: Date): Promise<number> => {
    const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(invitationsTable)
        .where(
            and(
                inArray(invitationsTable.status, ['in_review', 'failed']),
                lt(sql`coalesce(${invitationsTable.updatedAt}, ${invitationsTable.createdAt})`, before),
            ),
        );
    return row?.count ?? 0;
};

export const getLatestInvitationOfUser = async (userId: string): Promise<InvitationEntry | null> => {
    const [row] = await db
        .select()
        .from(invitationsTable)
        .where(eq(invitationsTable.userId, userId))
        .orderBy(desc(invitationsTable.createdAt))
        .limit(1);
    return row ?? null;
};

export interface InvitationListEntry {
    id: string;
    typeName: string;
    firstName: string;
    lastName: string | null;
    email: string;
    invitedByName: string;
    reviewRequired: boolean;
    status: InvitationStatus;
    lastError: string | null;
    reviewNote: string | null;
    userId: string | null;
    createdAt: Date;
    updatedAt: Date | null;
    sentAt: Date | null;
    expiresAt: Date | null;
    acceptedAt: Date | null;
}

const inviters = alias(usersTable, 'inviters');

const selectInvitations = async (invitedBy?: string): Promise<Array<InvitationListEntry>> => {
    const rows = await db
        .select({
            id: invitationsTable.id,
            typeName: invitationTypesTable.name,
            firstName: invitationsTable.firstName,
            lastName: invitationsTable.lastName,
            email: invitationsTable.email,
            invitedByName: inviters.displayName,
            invitedByUsername: inviters.username,
            reviewRequired: invitationsTable.reviewRequired,
            status: invitationsTable.status,
            lastError: invitationsTable.lastError,
            reviewNote: invitationsTable.reviewNote,
            userId: invitationsTable.userId,
            createdAt: invitationsTable.createdAt,
            updatedAt: invitationsTable.updatedAt,
            sentAt: invitationsTable.sentAt,
            expiresAt: invitationsTable.expiresAt,
            acceptedAt: invitationsTable.acceptedAt,
        })
        .from(invitationsTable)
        .innerJoin(invitationTypesTable, eq(invitationTypesTable.id, invitationsTable.typeId))
        .innerJoin(inviters, eq(inviters.id, invitationsTable.invitedBy))
        .where(invitedBy === undefined ? undefined : eq(invitationsTable.invitedBy, invitedBy))
        .orderBy(desc(invitationsTable.createdAt));

    return rows.map(({ invitedByUsername, ...row }) => ({
        ...row,
        invitedByName: row.invitedByName ?? invitedByUsername,
        // Unknown values would only come from manual edits.
        status: isInvitationStatus(row.status) ? row.status : 'failed',
    }));
};

// Only for the inviter's own list.
export const listInvitationsOfInviter = async (userId: string): Promise<Array<InvitationListEntry>> => selectInvitations(userId);

// System admins only.
export const listAllInvitations = async (): Promise<Array<InvitationListEntry>> => selectInvitations();

// Mirror entry for a membership Nexus has just set in Keycloak. Already existing entries stay as they are.
export const addMemberMirror = async (userId: string, groupId: string): Promise<void> => {
    await db.insert(membersTable).values({ userId, groupId, isAdmin: false }).onConflictDoNothing();
};

export const removeMemberMirror = async (userId: string, groupId: string): Promise<void> => {
    await db.delete(membersTable).where(and(eq(membersTable.userId, userId), eq(membersTable.groupId, groupId)));
};

// The Nexus group a Keycloak mitglieder/admin subgroup belongs to.
export const getGroupByMembershipGroup = async (keycloakGroupId: string): Promise<Group | null> => {
    const [group] = await db
        .select()
        .from(groupsTable)
        .where(
            and(
                or(eq(groupsTable.memberGroup, keycloakGroupId), eq(groupsTable.adminGroup, keycloakGroupId)),
                isNull(groupsTable.deletedAt),
            ),
        )
        .limit(1);
    return group ?? null;
};

export const isGroupMember = async (userId: string, groupId: string): Promise<boolean> => {
    const [row] = await db
        .select({ userId: membersTable.userId })
        .from(membersTable)
        .where(and(eq(membersTable.userId, userId), eq(membersTable.groupId, groupId)))
        .limit(1);
    return row !== undefined;
};

/**
 * Decision of a system admin on an invitation in review. Returns false if it is no longer in review.
 */
export const reviewInvitation = async (
    id: string,
    reviewerId: string,
    decision: 'queued' | 'rejected',
    note: string | null,
): Promise<boolean> => {
    const now = new Date();
    const rows = await db
        .update(invitationsTable)
        .set({ status: decision, reviewedBy: reviewerId, reviewedAt: now, reviewNote: note, updatedAt: now })
        .where(and(eq(invitationsTable.id, id), eq(invitationsTable.status, 'in_review')))
        .returning({ id: invitationsTable.id });
    return rows.length > 0;
};

const SETTINGS_ID = 'default';

export const getReviewGroupId = async (): Promise<string | null> => {
    const [row] = await db
        .select({ reviewGroupId: invitationSettingsTable.reviewGroupId })
        .from(invitationSettingsTable)
        .where(eq(invitationSettingsTable.id, SETTINGS_ID))
        .limit(1);
    return row?.reviewGroupId ?? null;
};

export const setReviewGroupId = async (reviewGroupId: string | null, userId: string): Promise<void> => {
    const values = { reviewGroupId, updatedAt: new Date(), updatedBy: userId };
    await db
        .insert(invitationSettingsTable)
        .values({ id: SETTINGS_ID, ...values })
        .onConflictDoUpdate({ target: invitationSettingsTable.id, set: values });
};
