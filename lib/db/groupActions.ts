import { and, count, eq, isNull, ne } from 'drizzle-orm';
import { inArray } from 'drizzle-orm/sql/expressions/conditions';
import { isEmpty } from 'lodash-es';
import { db } from '@/db';
import type { Group, User } from '@/db/schema';
import { usersTable } from '@/db/schema';
import { groupsTable, membersTable } from '@/db/schema';
import getUserSession from '@/lib/auth/getUserSession';

export const getUserGroups = async (): Promise<Array<Group>> => {
    const userId = (await getUserSession())?.id ?? null;
    if (userId === null) {
        return [];
    }

    const memberships = await db.select().from(membersTable).where(eq(membersTable.userId, userId));
    const groupIds = memberships.map((membership) => membership.groupId);

    const groups = await db
        .select()
        .from(groupsTable)
        .where(and(inArray(groupsTable.id, groupIds), isNull(groupsTable.deletedAt)));
    return groups ?? [];
};

// Includes hidden groups, filter them with canViewGroup.
export const getAllGroups = async (): Promise<Array<Group>> => {
    const groups = await db.select().from(groupsTable).where(isNull(groupsTable.deletedAt));
    return groups ?? [];
};

/*
 *
 */

export type GroupMember = User & {
    isAdmin: boolean;
};

export const getGroup = async (groupId: string): Promise<Group | null> => {
    const group = await db.select().from(groupsTable).where(eq(groupsTable.id, groupId)).limit(1);
    return group[0] ?? null;
};

export const getGroupMembers = async (groupId: string): Promise<Array<GroupMember>> => {
    const groupMembers = await db
        .select()
        .from(membersTable)
        .leftJoin(usersTable, eq(membersTable.userId, usersTable.id))
        .where(and(eq(membersTable.groupId, groupId), eq(usersTable.enabled, true)));

    if (groupMembers.length === 0) {
        return [];
    }

    const users: Array<GroupMember> = [];
    groupMembers.forEach((member) => {
        if (member.users === null) {
            return;
        }

        const groupMember: GroupMember = {
            ...member.users,
            isAdmin: member.members.isAdmin,
        };

        users.push(groupMember);
    });

    return users;
};

export const getGroupMemberCount = async (groupId: string): Promise<number> => {
    const groupMembers = await db.select({ count: count() }).from(membersTable).where(eq(membersTable.groupId, groupId));
    return groupMembers[0]?.count ?? 0;
};

// ToDo: Replace the hardcoded system admins.
export const GLOBAL_ADMIN_IDS: ReadonlyArray<string> = ['58722002-5ebc-4039-802f-01bb499978ae'];

export const isGlobalAdmin = (userId: string): boolean => GLOBAL_ADMIN_IDS.includes(userId);

export type GroupAdminStatus = 'Admin' | 'Member' | 'None';
export const getGroupAdminStatus = async (userId: string, groupId: string): Promise<GroupAdminStatus> => {
    if (isEmpty(userId) || isEmpty(groupId)) {
        return 'None';
    }

    const groupMembers = await db
        .select()
        .from(membersTable)
        .where(and(eq(membersTable.userId, userId), eq(membersTable.groupId, groupId)))
        .limit(1);

    if (groupMembers.length === 0) {
        return 'None';
    }

    const groupMember = groupMembers[0];
    switch (groupMember?.isAdmin) {
        case true:
            return 'Admin';
        case false:
            return 'Member';
        default:
            return 'None';
    }
};

export const getSubgroups = async (groupId: string): Promise<Array<Group>> => {
    const subgroups = await db
        .select()
        .from(groupsTable)
        .where(and(eq(groupsTable.parentGroup, groupId), isNull(groupsTable.deletedAt)));
    return subgroups.sort((a, b) => a.displayName.localeCompare(b.displayName, 'de', { sensitivity: 'base' }));
};

// Counts the active admins of a group apart from the given user. Disabled users do not count, like in the member list.
export const countOtherActiveGroupAdmins = async (groupId: string, userId: string): Promise<number> => {
    const result = await db
        .select({ count: count() })
        .from(membersTable)
        .innerJoin(usersTable, eq(membersTable.userId, usersTable.id))
        .where(
            and(
                eq(membersTable.groupId, groupId),
                eq(membersTable.isAdmin, true),
                ne(membersTable.userId, userId),
                eq(usersTable.enabled, true),
            ),
        );
    return result[0]?.count ?? 0;
};

export const isArchivedGroup = (group: Group): boolean => group.status === 'archived';

// With parentAdminsManage, the admins of the parent group may manage the group too.
export const canManageGroup = async (userId: string, group: Group): Promise<boolean> => {
    if (isGlobalAdmin(userId) || (await getGroupAdminStatus(userId, group.id)) === 'Admin') {
        return true;
    }

    return group.parentGroup !== null && group.parentAdminsManage && (await getGroupAdminStatus(userId, group.parentGroup)) === 'Admin';
};

// Hidden groups are only visible for members and for people who may manage them.
export const canViewGroup = async (userId: string, group: Group): Promise<boolean> => {
    if (!group.hidden || isGlobalAdmin(userId) || (await getGroupAdminStatus(userId, group.id)) !== 'None') {
        return true;
    }

    return canManageGroup(userId, group);
};

export const getVisibleSubgroups = async (groupId: string, userId: string): Promise<Array<Group>> => {
    const subgroups = await getSubgroups(groupId);
    const visible = await Promise.all(subgroups.map((subgroup) => canViewGroup(userId, subgroup)));
    return subgroups.filter((_, index) => visible[index]);
};

export const getGroupById = async (groupId: string): Promise<Group | null> => {
    const group = await db
        .select()
        .from(groupsTable)
        .where(and(eq(groupsTable.id, groupId), isNull(groupsTable.deletedAt)))
        .limit(1);
    return group[0] ?? null;
};

export const addUserToDbGroup = async (userId: string, groupId: string): Promise<number> => {
    const result = await db
        .insert(membersTable)
        .values({
            userId,
            groupId,
            isAdmin: false,
        })
        .returning();
    return result.length;
};

export const removeUserFromDbGroup = async (userId: string, groupId: string): Promise<number> => {
    const result = await db
        .delete(membersTable)
        .where(and(eq(membersTable.userId, userId), eq(membersTable.groupId, groupId)))
        .returning();
    return result.length;
};

export const addAdminToDbGroup = async (userId: string, groupId: string): Promise<number> => {
    const status = await getGroupAdminStatus(userId, groupId);
    if (status === 'Admin') {
        return 0;
    }

    if (status === 'Member') {
        const updateQuery = await db
            .update(membersTable)
            .set({ isAdmin: true })
            .where(and(eq(membersTable.userId, userId), eq(membersTable.groupId, groupId)))
            .returning();
        return updateQuery.length;
    }

    const insertQuery = await db
        .insert(membersTable)
        .values({
            userId,
            groupId,
            isAdmin: true,
        })
        .returning();
    return insertQuery.length;
};

export const removeAdminFromDbGroup = async (userId: string, groupId: string): Promise<number> => {
    const status = await getGroupAdminStatus(userId, groupId);
    if (status !== 'Admin') {
        return 0;
    }

    const result = await db
        .update(membersTable)
        .set({ isAdmin: false })
        .where(and(eq(membersTable.userId, userId), eq(membersTable.groupId, groupId)))
        .returning();
    return result.length;
};

export const updateDescription = async (groupId: string, description?: string): Promise<number> => {
    const newDescription = isEmpty(description) ? null : description;
    const result = await db.update(groupsTable).set({ description: newDescription }).where(eq(groupsTable.id, groupId)).returning();
    return result.length;
};

export const updateWebsiteLink = async (groupId: string, websiteLink?: string): Promise<number> => {
    const newWebsiteLink = isEmpty(websiteLink) ? null : websiteLink;
    const result = await db.update(groupsTable).set({ websiteLink: newWebsiteLink }).where(eq(groupsTable.id, groupId)).returning();
    return result.length;
};

export const updateWikiLink = async (groupId: string, wikiLink?: string): Promise<number> => {
    const newWikiLink = isEmpty(wikiLink) ? null : wikiLink;
    const result = await db.update(groupsTable).set({ wikiLink: newWikiLink }).where(eq(groupsTable.id, groupId)).returning();
    return result.length;
};

export const getGroupsWithMembers = async (groupIds: Array<string>): Promise<Array<{ group: Group; members: Array<GroupMember> }>> => {
    const results = [];

    for (const groupId of groupIds) {
        const group = await getGroup(groupId);
        if (group) {
            const members = await getGroupMembers(groupId);
            members.sort((a, b) => {
                if (a.displayName === null || b.displayName === null) {
                    return 0;
                }

                return a.displayName > b.displayName ? 1 : -1;
            });
            results.push({ group, members });
        }
    }

    return results;
};

export const insertGroup = async (entry: typeof groupsTable.$inferInsert): Promise<void> => {
    await db.insert(groupsTable).values(entry);
};

export const updateGroupSettings = async (
    groupId: string,
    settings: Partial<Pick<Group, 'categoryName' | 'displayName' | 'hidden' | 'includedGroups' | 'parentAdminsManage' | 'status'>>,
): Promise<number> => {
    const result = await db.update(groupsTable).set(settings).where(eq(groupsTable.id, groupId)).returning();
    return result.length;
};

// Categories of the groups without a parent, subgroups have none of their own.
export const getGroupCategories = async (): Promise<Array<string>> => {
    const rows = await db
        .selectDistinct({ categoryName: groupsTable.categoryName })
        .from(groupsTable)
        .where(and(isNull(groupsTable.deletedAt), isNull(groupsTable.parentGroup), ne(groupsTable.categoryName, '')))
        .orderBy(groupsTable.categoryName);
    return rows.map((row) => row.categoryName);
};

export interface IncludedGroupMember extends GroupMember {
    viaGroup: Group;
}

// Included groups that were deleted in the meantime are skipped.
export const getIncludedGroups = async (group: Group): Promise<Array<Group>> =>
    (await Promise.all(group.includedGroups.map(getGroupById))).filter((includedGroup): includedGroup is Group => includedGroup !== null);

// Members of the included groups who are not members themselves. A person in several included groups is listed once.
export const getIncludedGroupMembers = async (
    directMembers: Array<GroupMember>,
    includedGroups: Array<Group>,
): Promise<Array<IncludedGroupMember>> => {
    const memberIds = new Set(directMembers.map((member) => member.id));
    const result: Array<IncludedGroupMember> = [];

    for (const includedGroup of includedGroups) {
        for (const member of await getGroupMembers(includedGroup.id)) {
            if (!memberIds.has(member.id)) {
                memberIds.add(member.id);
                result.push({ ...member, viaGroup: includedGroup });
            }
        }
    }

    return result;
};

export const getIncludableGroups = async (groupId: string): Promise<Array<{ id: string; displayName: string }>> =>
    (await getAllGroups())
        .filter((group) => group.id !== groupId)
        .map(({ id, displayName }) => ({ id, displayName }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'de'));
