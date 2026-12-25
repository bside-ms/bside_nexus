import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/db';
import type { RequestApprovalRuleEntry, RequestApproverListEntry } from '@/db/schema';
import {
    requestApprovalRulesTable,
    requestApproverListMembersTable,
    requestApproverListsTable,
    requestCategorySettingsTable,
    usersTable,
} from '@/db/schema';
import type { RequestCategory } from '@/lib/request/constants';
import { isRequestCategory } from '@/lib/request/constants';
import { RequestActionError } from '@/lib/request/errors';
import type { RequestUser } from '@/lib/request/handlers';
import type { RequestType } from '@/lib/request/types/shared';
import { v4 as uuidv4 } from 'uuid';

// ---
// Approver lists
// ---

export interface ApproverList {
    id: string;
    label: string;
    description: string | null;
    members: Array<RequestUser>;
}

// Current members, disabled accounts left out. Keyed by list id.
export const listApproverMembers = async (listIds: Array<string>): Promise<Map<string, Array<RequestUser>>> => {
    const result = new Map<string, Array<RequestUser>>(listIds.map((listId) => [listId, []]));
    if (listIds.length === 0) {
        return result;
    }
    const rows = await db
        .select({
            listId: requestApproverListMembersTable.listId,
            id: usersTable.id,
            username: usersTable.username,
            displayName: usersTable.displayName,
        })
        .from(requestApproverListMembersTable)
        .innerJoin(usersTable, eq(usersTable.id, requestApproverListMembersTable.userId))
        .where(and(inArray(requestApproverListMembersTable.listId, listIds), eq(usersTable.enabled, true)))
        .orderBy(asc(usersTable.displayName));
    for (const row of rows) {
        result.get(row.listId)?.push({ id: row.id, username: row.username, displayName: row.displayName ?? row.username });
    }
    return result;
};

export const listApproverLists = async (): Promise<Array<ApproverList>> => {
    const lists = await db
        .select()
        .from(requestApproverListsTable)
        .where(isNull(requestApproverListsTable.deletedAt))
        .orderBy(asc(requestApproverListsTable.label));
    const members = await listApproverMembers(lists.map((list) => list.id));
    return lists.map((list) => ({ id: list.id, label: list.label, description: list.description, members: members.get(list.id) ?? [] }));
};

export const getApproverList = async (id: string): Promise<RequestApproverListEntry | null> => {
    const [list] = await db
        .select()
        .from(requestApproverListsTable)
        .where(and(eq(requestApproverListsTable.id, id), isNull(requestApproverListsTable.deletedAt)))
        .limit(1);
    return list ?? null;
};

const requireApproverList = async (id: string): Promise<RequestApproverListEntry> => {
    const list = await getApproverList(id);
    if (list === null) {
        throw new RequestActionError('Die Liste gibt es nicht (mehr).', 404);
    }
    return list;
};

export const createApproverList = async (
    input: { label: string; description: string | null },
    createdBy: string,
): Promise<RequestApproverListEntry> => {
    const [list] = await db
        .insert(requestApproverListsTable)
        .values({ id: uuidv4(), label: input.label, description: input.description, createdBy })
        .returning();
    if (list === undefined) {
        throw new Error('Insert returned no row');
    }
    return list;
};

export const updateApproverList = async (
    id: string,
    input: { label: string; description: string | null },
): Promise<RequestApproverListEntry> => {
    await requireApproverList(id);
    const [list] = await db
        .update(requestApproverListsTable)
        .set({ label: input.label, description: input.description })
        .where(eq(requestApproverListsTable.id, id))
        .returning();
    if (list === undefined) {
        throw new RequestActionError('Die Liste gibt es nicht (mehr).', 404);
    }
    return list;
};

// Soft delete. Its rules stop working, open approval steps stay decidable.
export const deleteApproverList = async (id: string): Promise<RequestApproverListEntry> => {
    const list = await requireApproverList(id);
    await db.update(requestApproverListsTable).set({ deletedAt: new Date() }).where(eq(requestApproverListsTable.id, id));
    return list;
};

export const addApproverListMember = async (listId: string, userId: string, addedBy: string): Promise<void> => {
    await requireApproverList(listId);
    const [user] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (user === undefined) {
        throw new RequestActionError('Den Account gibt es nicht.', 404);
    }
    await db.insert(requestApproverListMembersTable).values({ listId, userId, addedBy }).onConflictDoNothing();
};

export const removeApproverListMember = async (listId: string, userId: string): Promise<void> => {
    await requireApproverList(listId);
    await db
        .delete(requestApproverListMembersTable)
        .where(and(eq(requestApproverListMembersTable.listId, listId), eq(requestApproverListMembersTable.userId, userId)));
};

// Lists the user is a member of, deleted ones included (their open steps stay decidable).
export const listApproverListIdsOfUser = async (userId: string): Promise<Array<string>> => {
    const rows = await db
        .select({ listId: requestApproverListMembersTable.listId })
        .from(requestApproverListMembersTable)
        .where(eq(requestApproverListMembersTable.userId, userId));
    return rows.map((row) => row.listId);
};

// ---
// Approval rules
// ---

export interface ApprovalRule extends RequestApprovalRuleEntry {
    listLabel: string;
}

export const listApprovalRules = async (): Promise<Array<ApprovalRule>> => {
    const rows = await db
        .select({ rule: requestApprovalRulesTable, listLabel: requestApproverListsTable.label })
        .from(requestApprovalRulesTable)
        .innerJoin(requestApproverListsTable, eq(requestApproverListsTable.id, requestApprovalRulesTable.listId))
        .where(isNull(requestApproverListsTable.deletedAt));
    return rows.map((row) => ({ ...row.rule, listLabel: row.listLabel }));
};

// Rules of active lists that match one of the field values.
export const findApprovalRules = async (
    requestType: RequestType,
    matches: Array<{ field: string; value: string }>,
): Promise<Array<ApprovalRule>> => {
    if (matches.length === 0) {
        return [];
    }
    const rules = await listApprovalRules();
    return rules.filter(
        (rule) => rule.requestType === requestType && matches.some((match) => match.field === rule.field && match.value === rule.value),
    );
};

export const createApprovalRule = async (
    input: { requestType: RequestType; field: string; value: string; listId: string },
    createdBy: string,
): Promise<RequestApprovalRuleEntry> => {
    await requireApproverList(input.listId);
    const [rule] = await db
        .insert(requestApprovalRulesTable)
        .values({ id: uuidv4(), ...input, createdBy })
        .onConflictDoNothing()
        .returning();
    if (rule === undefined) {
        throw new RequestActionError('Diese Regel gibt es schon.', 409);
    }
    return rule;
};

export const deleteApprovalRule = async (id: string): Promise<RequestApprovalRuleEntry> => {
    const [rule] = await db.delete(requestApprovalRulesTable).where(eq(requestApprovalRulesTable.id, id)).returning();
    if (rule === undefined) {
        throw new RequestActionError('Die Regel gibt es nicht (mehr).', 404);
    }
    return rule;
};

// ---
// Category settings
// ---

export const getCategoryChannelIds = async (): Promise<Partial<Record<RequestCategory, string>>> => {
    const rows = await db.select().from(requestCategorySettingsTable);
    const result: Partial<Record<RequestCategory, string>> = {};
    for (const row of rows) {
        if (isRequestCategory(row.category) && row.mattermostChannelId !== null) {
            result[row.category] = row.mattermostChannelId;
        }
    }
    return result;
};

export const getCategoryChannelId = async (category: RequestCategory): Promise<string | null> =>
    (await getCategoryChannelIds())[category] ?? null;

export const setCategoryChannel = async (category: RequestCategory, channelId: string | null, updatedBy: string): Promise<void> => {
    await db
        .insert(requestCategorySettingsTable)
        .values({ category, mattermostChannelId: channelId, updatedBy })
        .onConflictDoUpdate({
            target: requestCategorySettingsTable.category,
            set: { mattermostChannelId: channelId, updatedBy, updatedAt: new Date() },
        });
};
