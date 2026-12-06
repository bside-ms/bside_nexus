import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/db';
import type { Group } from '@/db/schema';
import { groupsTable, invitationTypeGroupsTable, invitationTypesTable } from '@/db/schema';
import { getAllGroups, isArchivedGroup } from '@/lib/db/groupActions';
import { isStatusGroup } from '@/lib/groupOverview';
import type { InvitationTypeInput } from '@/lib/validation/invitationSchemas';
import { v4 as uuidv4 } from 'uuid';

// Expected errors with a message for the user.
export class InvitationTypeError extends Error {}

export interface InvitationGroupOption {
    id: string;
    label: string;
    path: string;
}

export interface InvitationTypeGroupRef {
    id: string;
    name: string;
}

export interface InvitationTypeDetails {
    id: string;
    name: string;
    description: string | null;
    inviterGroup: InvitationTypeGroupRef | null;
    defaultGroups: Array<InvitationTypeGroupRef>;
    mailSubject: string;
    mailBody: string;
    replyTo: string | null;
    sortOrder: number;
}

const groupLabel = (group: Group, groupsById: Map<string, Group>): string => {
    const parent = group.parentGroup === null ? undefined : groupsById.get(group.parentGroup);
    return parent === undefined ? group.displayName : `${parent.displayName} › ${group.displayName}`;
};

// Groups with a member group. Archived and status groups are left out.
export const listInvitationGroupOptions = async (): Promise<Array<InvitationGroupOption>> => {
    const groups = await getAllGroups();
    const groupsById = new Map(groups.map((group) => [group.id, group]));

    return groups
        .filter((group) => group.memberGroup !== null && !isArchivedGroup(group) && !isStatusGroup(group))
        .map((group) => ({ id: group.id, label: groupLabel(group, groupsById), path: group.path }))
        .sort((a, b) => a.label.localeCompare(b.label, 'de', { sensitivity: 'base' }));
};

const loadGroupNames = async (groupIds: Array<string>): Promise<Map<string, string>> => {
    if (groupIds.length === 0) {
        return new Map();
    }
    const allGroups = await getAllGroups();
    const groupsById = new Map(allGroups.map((group) => [group.id, group]));
    const rows = await db.select().from(groupsTable).where(inArray(groupsTable.id, groupIds));
    // Deleted groups keep their name, so old types stay readable.
    return new Map(rows.map((group) => [group.id, groupLabel(group, groupsById)]));
};

const selectInvitationTypes = async (id?: string): Promise<Array<InvitationTypeDetails>> => {
    const types = await db
        .select()
        .from(invitationTypesTable)
        .where(and(isNull(invitationTypesTable.deletedAt), ...(id === undefined ? [] : [eq(invitationTypesTable.id, id)])))
        .orderBy(asc(invitationTypesTable.sortOrder), asc(invitationTypesTable.name));
    if (types.length === 0) {
        return [];
    }

    const typeGroups = await db
        .select()
        .from(invitationTypeGroupsTable)
        .where(
            inArray(
                invitationTypeGroupsTable.typeId,
                types.map((type) => type.id),
            ),
        );

    const groupIds = [
        ...new Set([
            ...typeGroups.map((entry) => entry.groupId),
            ...types.map((type) => type.inviterGroupId).filter((groupId): groupId is string => groupId !== null),
        ]),
    ];
    const names = await loadGroupNames(groupIds);
    const toRef = (groupId: string): InvitationTypeGroupRef => ({ id: groupId, name: names.get(groupId) ?? groupId });

    return types.map((type) => ({
        id: type.id,
        name: type.name,
        description: type.description,
        inviterGroup: type.inviterGroupId === null ? null : toRef(type.inviterGroupId),
        defaultGroups: typeGroups
            .filter((entry) => entry.typeId === type.id)
            .map((entry) => toRef(entry.groupId))
            .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' })),
        mailSubject: type.mailSubject,
        mailBody: type.mailBody,
        replyTo: type.replyTo,
        sortOrder: type.sortOrder,
    }));
};

export const listInvitationTypes = async (): Promise<Array<InvitationTypeDetails>> => selectInvitationTypes();

export const getInvitationType = async (id: string): Promise<InvitationTypeDetails | null> => {
    const [type] = await selectInvitationTypes(id);
    return type ?? null;
};

// Only groups offered in the editor may be used.
const assertValidGroups = async (input: InvitationTypeInput): Promise<void> => {
    const allowedIds = new Set((await listInvitationGroupOptions()).map((option) => option.id));

    if (input.inviterGroupId !== null && !allowedIds.has(input.inviterGroupId)) {
        throw new InvitationTypeError('Die Berechtigungsgruppe kann nicht verwendet werden.');
    }
    if (input.defaultGroupIds.some((groupId) => !allowedIds.has(groupId))) {
        throw new InvitationTypeError('Mindestens eine Standardgruppe kann nicht verwendet werden.');
    }
};

const toRow = (
    input: InvitationTypeInput,
): Pick<
    typeof invitationTypesTable.$inferInsert,
    'name' | 'description' | 'inviterGroupId' | 'mailSubject' | 'mailBody' | 'replyTo' | 'sortOrder'
> => ({
    name: input.name,
    description: input.description,
    inviterGroupId: input.inviterGroupId,
    mailSubject: input.mailSubject,
    mailBody: input.mailBody,
    replyTo: input.replyTo,
    sortOrder: input.sortOrder,
});

const requireInvitationType = async (id: string): Promise<InvitationTypeDetails> => {
    const type = await getInvitationType(id);
    if (type === null) {
        throw new InvitationTypeError('Die Einladungsart wurde nicht gefunden.');
    }
    return type;
};

/**
 * This function is triggered by the POST /api/admin/invitation-types endpoint.
 */
export const createInvitationType = async (input: InvitationTypeInput, userId: string): Promise<InvitationTypeDetails> => {
    await assertValidGroups(input);
    const id = uuidv4();

    await db.transaction(async (tx) => {
        await tx.insert(invitationTypesTable).values({ id, ...toRow(input), createdBy: userId });
        if (input.defaultGroupIds.length > 0) {
            await tx.insert(invitationTypeGroupsTable).values(input.defaultGroupIds.map((groupId) => ({ typeId: id, groupId })));
        }
    });

    return requireInvitationType(id);
};

export const updateInvitationType = async (
    id: string,
    input: InvitationTypeInput,
    userId: string,
): Promise<{ before: InvitationTypeDetails; after: InvitationTypeDetails }> => {
    const before = await requireInvitationType(id);
    await assertValidGroups(input);

    await db.transaction(async (tx) => {
        await tx
            .update(invitationTypesTable)
            .set({ ...toRow(input), updatedAt: new Date(), updatedBy: userId })
            .where(eq(invitationTypesTable.id, id));
        await tx.delete(invitationTypeGroupsTable).where(eq(invitationTypeGroupsTable.typeId, id));
        if (input.defaultGroupIds.length > 0) {
            await tx.insert(invitationTypeGroupsTable).values(input.defaultGroupIds.map((groupId) => ({ typeId: id, groupId })));
        }
    });

    return { before, after: await requireInvitationType(id) };
};

/**
 * Soft delete.
 */
export const deleteInvitationType = async (id: string, userId: string): Promise<InvitationTypeDetails> => {
    const type = await requireInvitationType(id);
    await db
        .update(invitationTypesTable)
        .set({ deletedAt: new Date(), deletedBy: userId })
        .where(and(eq(invitationTypesTable.id, id), isNull(invitationTypesTable.deletedAt)));
    return type;
};

// Short text for the audit log.
export const describeInvitationType = (type: InvitationTypeDetails): string => {
    const inviters = type.inviterGroup === null ? 'nur System-Admins' : `einladen dürfen: ${type.inviterGroup.name}`;
    const groups =
        type.defaultGroups.length === 0 ? 'keine Standardgruppen' : `Gruppen: ${type.defaultGroups.map((group) => group.name).join(', ')}`;
    return `"${type.name}" (${inviters}; ${groups})`;
};
