import { and, asc, count, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import type { RequestApprovalEntry, RequestEntry, RequestEventEntry, UserProfileEntry } from '@/db/schema';
import {
    keyProtocolsTable,
    requestApprovalsTable,
    requestEventsTable,
    requestLinksTable,
    requestNotificationsTable,
    requestsTable,
    userProfilesTable,
    usersTable,
} from '@/db/schema';
import { createKeyProfile } from '@/lib/db/keyActions';
import { getProfileHoldings } from '@/lib/db/keyProtocolActions';
import { findApprovalRules, getApproverList, listApproverListIdsOfUser, listApproverMembers } from '@/lib/db/requestConfigActions';
import { formatProfileName } from '@/lib/key/constants';
import type { ApprovalDecision, RequestCategory, RequestStatus, RequestSubjectKind, RequestVisibility } from '@/lib/request/constants';
import {
    isOpenRequestStatus,
    OPEN_REQUEST_STATUSES,
    REQUEST_CATEGORIES,
    toApprovalDecision,
    toRequestStatus,
} from '@/lib/request/constants';
import { getRequestTypeContext } from '@/lib/request/context';
import { RequestActionError } from '@/lib/request/errors';
import type { RequestUser, SessionLike } from '@/lib/request/handlers';
import { isCategoryHandler, listUsersByIds } from '@/lib/request/handlers';
import { getRequestTypeDefinition } from '@/lib/request/types';
import type { RequestRecipient, RequestType, RequestTypeContext } from '@/lib/request/types/shared';
import { formatRecipientName, isRequestType, RECIPIENT_FIELD_LABELS, RECIPIENT_REQUIRED_FIELDS } from '@/lib/request/types/shared';
import { v4 as uuidv4 } from 'uuid';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Transaction;

export interface RequestActor {
    userId: string;
}

const toRequestType = (value: string): RequestType => {
    if (!isRequestType(value)) {
        throw new Error(`Unknown request type ${value}`);
    }
    return value;
};

const toRequestCategory = (value: string): RequestCategory =>
    (REQUEST_CATEGORIES as ReadonlyArray<string>).find((c) => c === value) as RequestCategory;

const userNames = async (userIds: Array<string | null>): Promise<Map<string, string>> => {
    const ids = [...new Set(userIds.filter((id): id is string => id !== null))];
    if (ids.length === 0) {
        return new Map();
    }
    const rows = await db
        .select({ id: usersTable.id, username: usersTable.username, displayName: usersTable.displayName })
        .from(usersTable)
        .where(inArray(usersTable.id, ids));
    return new Map(rows.map((row) => [row.id, row.displayName ?? row.username]));
};

// ---
// Reading
// ---

export interface RequestListEntry {
    id: string;
    requestNumber: number;
    category: RequestCategory;
    type: RequestType;
    status: RequestStatus;
    subjectName: string;
    requesterName: string;
    assigneeName: string | null;
    summary: string;
    createdAt: Date;
    updatedAt: Date;
}

const toListEntries = async (rows: Array<RequestEntry>): Promise<Array<RequestListEntry>> => {
    const ctx = await getRequestTypeContext();
    const names = await userNames(rows.flatMap((row) => [row.requestedBy, row.assigneeId]));
    return rows.map((row) => {
        const type = toRequestType(row.type);
        return {
            id: row.id,
            requestNumber: row.requestNumber,
            category: toRequestCategory(row.category),
            type,
            status: toRequestStatus(row.status),
            subjectName: row.subjectName,
            requesterName: names.get(row.requestedBy) ?? 'unbekannt',
            assigneeName: row.assigneeId === null ? null : (names.get(row.assigneeId) ?? 'unbekannt'),
            summary: getRequestTypeDefinition(type).summary(row.data, ctx),
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
        };
    });
};

export const listRequestsOfRequester = async (userId: string): Promise<Array<RequestListEntry>> =>
    toListEntries(
        await db.select().from(requestsTable).where(eq(requestsTable.requestedBy, userId)).orderBy(desc(requestsTable.updatedAt)),
    );

export const listRequestsOfCategories = async (categories: Array<RequestCategory>, openOnly: boolean): Promise<Array<RequestListEntry>> => {
    if (categories.length === 0) {
        return [];
    }
    const conditions = [inArray(requestsTable.category, categories)];
    if (openOnly) {
        conditions.push(inArray(requestsTable.status, [...OPEN_REQUEST_STATUSES]));
    }
    return toListEntries(
        await db
            .select()
            .from(requestsTable)
            .where(and(...conditions))
            .orderBy(desc(requestsTable.updatedAt))
            .limit(openOnly ? 1000 : 300),
    );
};

const approverCondition = (userId: string, listIds: Array<string>): ReturnType<typeof or> =>
    or(
        eq(requestApprovalsTable.decidedBy, userId),
        sql`${userId} = ANY(${requestApprovalsTable.userIds})`,
        ...(listIds.length > 0 ? [inArray(requestApprovalsTable.listId, listIds)] : []),
    );

export interface ApproverRequestEntry extends RequestListEntry {
    // An approval step that the user can still decide
    waitsForMe: boolean;
}

export const listRequestsForApprover = async (userId: string): Promise<Array<ApproverRequestEntry>> => {
    const listIds = await listApproverListIdsOfUser(userId);
    const approvals = await db
        .select({ requestId: requestApprovalsTable.requestId, decision: requestApprovalsTable.decision })
        .from(requestApprovalsTable)
        .where(and(ne(requestApprovalsTable.decision, 'cancelled'), approverCondition(userId, listIds)));
    const requestIds = [...new Set(approvals.map((approval) => approval.requestId))];
    if (requestIds.length === 0) {
        return [];
    }
    const pendingIds = new Set(approvals.filter((approval) => approval.decision === 'pending').map((approval) => approval.requestId));
    const rows = await db.select().from(requestsTable).where(inArray(requestsTable.id, requestIds)).orderBy(desc(requestsTable.updatedAt));
    const entries = await toListEntries(rows);
    return entries
        .map((entry) => ({ ...entry, waitsForMe: pendingIds.has(entry.id) && isOpenRequestStatus(entry.status) }))
        .sort((a, b) => Number(b.waitsForMe) - Number(a.waitsForMe));
};

export const countPendingApprovalsOfUser = async (userId: string): Promise<number> => {
    const listIds = await listApproverListIdsOfUser(userId);
    const [row] = await db
        .select({ value: count() })
        .from(requestApprovalsTable)
        .innerJoin(requestsTable, eq(requestsTable.id, requestApprovalsTable.requestId))
        .where(
            and(
                eq(requestApprovalsTable.decision, 'pending'),
                inArray(requestsTable.status, [...OPEN_REQUEST_STATUSES]),
                or(
                    sql`${userId} = ANY(${requestApprovalsTable.userIds})`,
                    ...(listIds.length > 0 ? [inArray(requestApprovalsTable.listId, listIds)] : []),
                ),
            ),
        );
    return row?.value ?? 0;
};

export const getRequest = async (id: string, executor: Executor = db): Promise<RequestEntry | null> => {
    const [row] = await executor.select().from(requestsTable).where(eq(requestsTable.id, id)).limit(1);
    return row ?? null;
};

const requireRequest = async (id: string, executor: Executor = db): Promise<RequestEntry> => {
    const request = await getRequest(id, executor);
    if (request === null) {
        throw new RequestActionError('Den Antrag gibt es nicht.', 404);
    }
    return request;
};

// ---
// Access
// ---

export interface RequestAccess {
    isRequester: boolean;
    isHandler: boolean;
    isApprover: boolean;
    canView: boolean;
    // Lists of the viewer, needed to decide approval steps
    listIds: Array<string>;
}

export const getRequestAccess = async (request: RequestEntry, viewer: SessionLike & { id: string }): Promise<RequestAccess> => {
    const isRequester = request.requestedBy === viewer.id;
    const isHandler = isCategoryHandler(viewer, toRequestCategory(request.category));
    const listIds = await listApproverListIdsOfUser(viewer.id);
    const [approval] = await db
        .select({ id: requestApprovalsTable.id })
        .from(requestApprovalsTable)
        .where(
            and(
                eq(requestApprovalsTable.requestId, request.id),
                ne(requestApprovalsTable.decision, 'cancelled'),
                approverCondition(viewer.id, listIds),
            ),
        )
        .limit(1);
    const isApprover = approval !== undefined;
    return { isRequester, isHandler, isApprover, canView: isRequester || isHandler || isApprover, listIds };
};

const canDecide = (approval: RequestApprovalEntry, userId: string, listIds: Array<string>): boolean =>
    approval.decision === 'pending' &&
    (approval.userIds.includes(userId) || (approval.listId !== null && listIds.includes(approval.listId)));

// ---
// Details
// ---

export interface RequestEventView {
    id: string;
    createdAt: Date;
    authorName: string | null;
    kind: string;
    visibility: RequestVisibility;
    body: string | null;
    payload: Record<string, unknown> | null;
}

export const listRequestEvents = async (requestId: string, includeInternal: boolean): Promise<Array<RequestEventView>> => {
    const rows = await db
        .select()
        .from(requestEventsTable)
        .where(and(eq(requestEventsTable.requestId, requestId), ...(includeInternal ? [] : [eq(requestEventsTable.visibility, 'public')])))
        .orderBy(asc(requestEventsTable.createdAt));
    const names = await userNames(rows.map((row) => row.authorId));
    return rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        authorName: row.authorId === null ? null : (names.get(row.authorId) ?? 'unbekannt'),
        kind: row.kind,
        visibility: row.visibility === 'internal' ? 'internal' : 'public',
        body: row.body,
        payload: row.payload,
    }));
};

export interface RequestApprovalView {
    id: string;
    label: string;
    scope: string | null;
    note: string | null;
    decision: ApprovalDecision;
    approvers: Array<RequestUser>;
    requestedByName: string | null;
    requestedAt: Date;
    decidedByName: string | null;
    decidedAt: Date | null;
    comment: string | null;
    canDecide: boolean;
}

export const listRequestApprovals = async (
    requestId: string,
    viewerId: string,
    viewerListIds: Array<string>,
): Promise<Array<RequestApprovalView>> => {
    const rows = await db
        .select()
        .from(requestApprovalsTable)
        .where(eq(requestApprovalsTable.requestId, requestId))
        .orderBy(asc(requestApprovalsTable.requestedAt));
    const members = await listApproverMembers(rows.map((row) => row.listId).filter((listId): listId is string => listId !== null));
    const pickedUsers = await listUsersByIds([...new Set(rows.flatMap((row) => row.userIds))]);
    const names = await userNames(rows.flatMap((row) => [row.requestedBy, row.decidedBy]));
    return rows.map((row) => ({
        id: row.id,
        label: row.label,
        scope: row.scope,
        note: row.note,
        decision: toApprovalDecision(row.decision),
        approvers: row.listId === null ? pickedUsers.filter((user) => row.userIds.includes(user.id)) : (members.get(row.listId) ?? []),
        requestedByName: row.requestedBy === null ? null : (names.get(row.requestedBy) ?? 'unbekannt'),
        requestedAt: row.requestedAt,
        decidedByName: row.decidedBy === null ? null : (names.get(row.decidedBy) ?? 'unbekannt'),
        decidedAt: row.decidedAt,
        comment: row.comment,
        canDecide: canDecide(row, viewerId, viewerListIds),
    }));
};

export interface RequestLinkView {
    entityType: string;
    entityId: string;
}

export const listRequestLinks = async (requestId: string): Promise<Array<RequestLinkView>> =>
    db
        .select({ entityType: requestLinksTable.entityType, entityId: requestLinksTable.entityId })
        .from(requestLinksTable)
        .where(eq(requestLinksTable.requestId, requestId))
        .orderBy(asc(requestLinksTable.createdAt));

export const listLinkedProtocols = async (requestId: string): Promise<Array<{ id: string; protocolNumber: string }>> =>
    db
        .select({ id: keyProtocolsTable.id, protocolNumber: keyProtocolsTable.protocolNumber })
        .from(requestLinksTable)
        .innerJoin(keyProtocolsTable, eq(keyProtocolsTable.id, requestLinksTable.entityId))
        .where(and(eq(requestLinksTable.requestId, requestId), eq(requestLinksTable.entityType, 'key_protocol')))
        .orderBy(asc(keyProtocolsTable.protocolNumber));

export const countUndeliveredNotifications = async (requestId: string): Promise<number> => {
    const [row] = await db
        .select({ value: count() })
        .from(requestNotificationsTable)
        .where(and(eq(requestNotificationsTable.requestId, requestId), inArray(requestNotificationsTable.status, ['pending', 'failed'])));
    return row?.value ?? 0;
};

// Requests that link to a protocol, for the protocol page.
export const listRequestsOfEntity = async (entityType: string, entityId: string): Promise<Array<{ id: string; requestNumber: number }>> =>
    db
        .select({ id: requestsTable.id, requestNumber: requestsTable.requestNumber })
        .from(requestLinksTable)
        .innerJoin(requestsTable, eq(requestsTable.id, requestLinksTable.requestId))
        .where(and(eq(requestLinksTable.entityType, entityType), eq(requestLinksTable.entityId, entityId)));

// ---
// Writing: helpers
// ---

const addEvent = async (
    executor: Executor,
    requestId: string,
    event: {
        authorId: string | null;
        kind: string;
        visibility: RequestVisibility;
        body?: string | null;
        payload?: Record<string, unknown> | null;
    },
): Promise<RequestEventEntry> => {
    const [row] = await executor
        .insert(requestEventsTable)
        .values({
            id: uuidv4(),
            requestId,
            authorId: event.authorId,
            kind: event.kind,
            visibility: event.visibility,
            body: event.body ?? null,
            payload: event.payload ?? null,
        })
        .returning();
    if (row === undefined) {
        throw new Error('Insert returned no row');
    }
    return row;
};

const setStatus = async (
    executor: Executor,
    request: RequestEntry,
    to: RequestStatus,
    actorId: string | null,
    body: string | null = null,
): Promise<RequestEntry> => {
    const from = toRequestStatus(request.status);
    const closing = !isOpenRequestStatus(to);
    const [row] = await executor
        .update(requestsTable)
        .set({
            status: to,
            updatedAt: new Date(),
            ...(closing ? { closedAt: new Date(), closedBy: actorId } : {}),
        })
        .where(eq(requestsTable.id, request.id))
        .returning();
    if (row === undefined) {
        throw new Error('Update returned no row');
    }
    if (from !== to || body !== null) {
        await addEvent(executor, request.id, { authorId: actorId, kind: 'status', visibility: 'public', body, payload: { from, to } });
    }
    return row;
};

const countPending = async (executor: Executor, requestId: string): Promise<number> => {
    const [row] = await executor
        .select({ value: count() })
        .from(requestApprovalsTable)
        .where(and(eq(requestApprovalsTable.requestId, requestId), eq(requestApprovalsTable.decision, 'pending')));
    return row?.value ?? 0;
};

// Status after approvals changed. A returned request stays with the requester.
const statusAfterApprovals = async (executor: Executor, request: RequestEntry): Promise<RequestStatus> => {
    const status = toRequestStatus(request.status);
    if (status === 'returned') {
        return status;
    }
    if ((await countPending(executor, request.id)) > 0) {
        return 'awaiting_approval';
    }
    if (status === 'awaiting_approval') {
        return request.assigneeId === null ? 'submitted' : 'in_progress';
    }
    return status;
};

const cancelPendingApprovals = async (executor: Executor, requestId: string): Promise<void> => {
    await executor
        .update(requestApprovalsTable)
        .set({ decision: 'cancelled', decidedAt: new Date() })
        .where(and(eq(requestApprovalsTable.requestId, requestId), eq(requestApprovalsTable.decision, 'pending')));
};

/**
 * Creates the approval steps that the rules ask for and that the request does not have yet.
 * A list without members gets no step, the handlers take over.
 */
const syncRuleApprovals = async (
    executor: Executor,
    request: RequestEntry,
    ctx: RequestTypeContext,
): Promise<Array<RequestApprovalEntry>> => {
    const type = toRequestType(request.type);
    const matches = getRequestTypeDefinition(type).ruleMatches(request.data, ctx);
    const rules = await findApprovalRules(type, matches);
    if (rules.length === 0) {
        return [];
    }
    const existing = await executor
        .select({ listId: requestApprovalsTable.listId })
        .from(requestApprovalsTable)
        .where(and(eq(requestApprovalsTable.requestId, request.id), ne(requestApprovalsTable.decision, 'cancelled')));
    const existingListIds = new Set(existing.map((row) => row.listId));

    const scopesByList = new Map<string, Set<string>>();
    for (const rule of rules) {
        if (existingListIds.has(rule.listId)) {
            continue;
        }
        const scopes = scopesByList.get(rule.listId) ?? new Set<string>();
        for (const match of matches.filter((entry) => entry.field === rule.field && entry.value === rule.value)) {
            scopes.add(match.scope);
        }
        scopesByList.set(rule.listId, scopes);
    }

    const members = await listApproverMembers([...scopesByList.keys()]);
    const created: Array<RequestApprovalEntry> = [];
    for (const [listId, scopes] of scopesByList) {
        const list = await getApproverList(listId);
        const listMembers = members.get(listId) ?? [];
        const label = list?.label ?? 'Liste';
        const scope = [...scopes].join(', ');
        if (listMembers.length === 0) {
            await addEvent(executor, request.id, {
                authorId: null,
                kind: 'approval',
                visibility: 'internal',
                body: `Für „${label}“ ist niemand eingetragen. Die Genehmigung (${scope}) entscheiden die Bearbeitenden.`,
                payload: { action: 'skipped', listId },
            });
            continue;
        }
        const [approval] = await executor
            .insert(requestApprovalsTable)
            .values({
                id: uuidv4(),
                requestId: request.id,
                listId,
                label,
                scope,
                notifiedUserIds: listMembers.map((member) => member.id),
                requestedBy: null,
            })
            .returning();
        if (approval === undefined) {
            throw new Error('Insert returned no row');
        }
        await addEvent(executor, request.id, {
            authorId: null,
            kind: 'approval',
            visibility: 'internal',
            body: `Zur Genehmigung an „${label}“ (${scope}).`,
            payload: { action: 'requested', approvalId: approval.id },
        });
        created.push(approval);
    }
    return created;
};

const missingRecipientFields = (recipient: RequestRecipient | null): Array<string> =>
    recipient === null
        ? []
        : RECIPIENT_REQUIRED_FIELDS.filter((field) => recipient[field] === null).map((field) => RECIPIENT_FIELD_LABELS[field]);

const assertRecipientComplete = (type: RequestType, data: Record<string, unknown>, subjectKind: RequestSubjectKind): void => {
    const definition = getRequestTypeDefinition(type);
    // For another account the handlers fill in the data from the profile.
    if (!definition.withRecipient || subjectKind === 'user') {
        return;
    }
    const missing = missingRecipientFields(definition.recipient(data));
    if (missing.length > 0) {
        throw new RequestActionError(`Für die Quittung fehlen noch: ${missing.join(', ')}.`);
    }
};

// Flat list of changed fields, e.g. positions.0.quantity.
const flatten = (value: unknown, prefix: string, out: Map<string, string>): void => {
    if (value !== null && typeof value === 'object') {
        for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
            flatten(entry, prefix === '' ? key : `${prefix}.${key}`, out);
        }
        return;
    }
    out.set(prefix, typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '');
};

export interface DataChange {
    path: string;
    before: string;
    after: string;
}

const diffData = (before: Record<string, unknown>, after: Record<string, unknown>): Array<DataChange> => {
    const a = new Map<string, string>();
    const b = new Map<string, string>();
    flatten(before, '', a);
    flatten(after, '', b);
    return [...new Set([...a.keys(), ...b.keys()])]
        .filter((path) => (a.get(path) ?? '') !== (b.get(path) ?? ''))
        .map((path) => ({ path, before: a.get(path) ?? '', after: b.get(path) ?? '' }));
};

// ---
// Writing: create and edit
// ---

export interface CreateRequestInput {
    type: RequestType;
    subjectKind: RequestSubjectKind;
    subjectUserId: string | null;
    // Name for "weitere Person" in types without contact data
    subjectName: string | null;
    data: Record<string, unknown>;
}

export interface RequestChange {
    request: RequestEntry;
    createdApprovals: Array<RequestApprovalEntry>;
}

const resolveSubject = async (
    input: CreateRequestInput,
    actor: RequestActor,
): Promise<{ subjectUserId: string | null; subjectName: string }> => {
    if (input.subjectKind === 'other') {
        const recipient = getRequestTypeDefinition(input.type).recipient(input.data);
        const subjectName = recipient === null ? (input.subjectName ?? '') : formatRecipientName(recipient);
        if (subjectName === '') {
            throw new RequestActionError('Bitte gib den Namen der Person an.');
        }
        return { subjectUserId: null, subjectName };
    }
    const subjectUserId = input.subjectKind === 'self' ? actor.userId : input.subjectUserId;
    if (subjectUserId === null) {
        throw new RequestActionError('Bitte wähle die Person aus.');
    }
    const [user] = await listUsersByIds([subjectUserId]);
    if (user === undefined) {
        throw new RequestActionError('Den Account gibt es nicht.', 404);
    }
    return { subjectUserId, subjectName: user.displayName };
};

export const createRequest = async (input: CreateRequestInput, actor: RequestActor): Promise<RequestChange> => {
    const definition = getRequestTypeDefinition(input.type);
    assertRecipientComplete(input.type, input.data, input.subjectKind);
    const { subjectUserId, subjectName } = await resolveSubject(input, actor);

    const ctx = await getRequestTypeContext();
    return db.transaction(async (tx) => {
        const [inserted] = await tx
            .insert(requestsTable)
            .values({
                id: uuidv4(),
                category: definition.category,
                type: input.type,
                typeVersion: definition.version,
                status: 'submitted',
                requestedBy: actor.userId,
                subjectKind: input.subjectKind,
                subjectUserId,
                subjectName,
                data: input.data,
            })
            .returning();
        if (inserted === undefined) {
            throw new Error('Insert returned no row');
        }
        await addEvent(tx, inserted.id, { authorId: actor.userId, kind: 'created', visibility: 'public' });
        const createdApprovals = await syncRuleApprovals(tx, inserted, ctx);
        const request = createdApprovals.length > 0 ? await setStatus(tx, inserted, 'awaiting_approval', null) : inserted;
        return { request, createdApprovals };
    });
};

export const updateRequestData = async (
    id: string,
    rawData: unknown,
    actor: RequestActor,
    access: RequestAccess,
): Promise<RequestChange & { changes: Array<DataChange> }> => {
    const request = await requireRequest(id);
    const status = toRequestStatus(request.status);
    const type = toRequestType(request.type);
    const asRequester = access.isRequester && status === 'returned';
    if (!(access.isHandler && isOpenRequestStatus(status)) && !asRequester) {
        throw new RequestActionError('Du kannst diesen Antrag gerade nicht ändern.', 403);
    }
    const parsed = getRequestTypeDefinition(type).parse(rawData);
    if (!parsed.ok) {
        throw new RequestActionError(parsed.issues[0]?.message ?? 'Ungültige Eingaben.');
    }
    const subjectKind = request.subjectKind === 'self' || request.subjectKind === 'user' ? request.subjectKind : 'other';
    // The requester never sees the contact data of another account, so keep what the handlers entered.
    if (!access.isHandler && subjectKind === 'user' && 'recipient' in request.data) {
        parsed.data.recipient = request.data.recipient;
    }
    assertRecipientComplete(type, parsed.data, subjectKind);

    const changes = diffData(request.data, parsed.data);
    if (changes.length === 0) {
        return { request, createdApprovals: [], changes };
    }
    // The requester must not see contact data of another account that the handlers filled in.
    const touchesRecipient = changes.some((change) => change.path.startsWith('recipient.'));
    const visibility: RequestVisibility = subjectKind === 'user' && touchesRecipient ? 'internal' : 'public';

    const ctx = await getRequestTypeContext();
    return db.transaction(async (tx) => {
        const [updated] = await tx
            .update(requestsTable)
            .set({ data: parsed.data, updatedAt: new Date() })
            .where(eq(requestsTable.id, id))
            .returning();
        if (updated === undefined) {
            throw new Error('Update returned no row');
        }
        await addEvent(tx, id, { authorId: actor.userId, kind: 'edit', visibility, payload: { changes } });
        // The requester's changes are checked against the rules on resubmit.
        if (asRequester && !access.isHandler) {
            return { request: updated, createdApprovals: [], changes };
        }
        const createdApprovals = await syncRuleApprovals(tx, updated, ctx);
        const next = await statusAfterApprovals(tx, updated);
        const result = next === toRequestStatus(updated.status) ? updated : await setStatus(tx, updated, next, null);
        return { request: result, createdApprovals, changes };
    });
};

// ---
// Writing: workflow
// ---

export const REQUEST_ACTIONS = ['take', 'return', 'resubmit', 'withdraw', 'complete', 'reject'] as const;
export type RequestAction = (typeof REQUEST_ACTIONS)[number];

export interface ActionResult extends RequestChange {
    from: RequestStatus;
}

export const performRequestAction = async (
    id: string,
    action: RequestAction,
    message: string | null,
    actor: RequestActor,
    access: RequestAccess,
): Promise<ActionResult> => {
    const ctx = await getRequestTypeContext();
    return db.transaction(async (tx) => {
        const request = await requireRequest(id, tx);
        const from = toRequestStatus(request.status);
        const deny = (text: string): never => {
            throw new RequestActionError(text, 409);
        };
        const requireHandler = (): void => {
            if (!access.isHandler) {
                throw new RequestActionError('Nur Bearbeitende können das.', 403);
            }
        };
        const requireMessage = (): string => {
            if (message === null) {
                throw new RequestActionError('Bitte schreib eine Nachricht an die antragstellende Person.');
            }
            return message;
        };

        switch (action) {
            case 'take': {
                requireHandler();
                if (!isOpenRequestStatus(from)) {
                    deny('Der Antrag ist schon abgeschlossen.');
                }
                const [updated] = await tx
                    .update(requestsTable)
                    .set({ assigneeId: actor.userId, updatedAt: new Date() })
                    .where(eq(requestsTable.id, id))
                    .returning();
                if (updated === undefined) {
                    throw new Error('Update returned no row');
                }
                await addEvent(tx, id, { authorId: actor.userId, kind: 'assign', visibility: 'internal', body: 'Übernommen.' });
                const result = from === 'submitted' ? await setStatus(tx, updated, 'in_progress', actor.userId) : updated;
                return { request: result, createdApprovals: [], from };
            }
            case 'return': {
                requireHandler();
                if (!['submitted', 'in_progress', 'awaiting_approval'].includes(from)) {
                    deny('Der Antrag kann gerade nicht zurückgeschickt werden.');
                }
                return { request: await setStatus(tx, request, 'returned', actor.userId, requireMessage()), createdApprovals: [], from };
            }
            case 'resubmit': {
                if (!access.isRequester || from !== 'returned') {
                    deny('Der Antrag kann gerade nicht erneut eingereicht werden.');
                }
                const createdApprovals = await syncRuleApprovals(tx, request, ctx);
                const pending = await countPending(tx, id);
                let next: RequestStatus = 'in_progress';
                if (pending > 0) {
                    next = 'awaiting_approval';
                } else if (request.assigneeId === null) {
                    next = 'submitted';
                }
                return { request: await setStatus(tx, request, next, actor.userId, message), createdApprovals, from };
            }
            case 'withdraw': {
                if (!access.isRequester || !isOpenRequestStatus(from)) {
                    deny('Der Antrag kann nicht mehr zurückgezogen werden.');
                }
                await cancelPendingApprovals(tx, id);
                return { request: await setStatus(tx, request, 'withdrawn', actor.userId, message), createdApprovals: [], from };
            }
            case 'complete': {
                requireHandler();
                if (from !== 'submitted' && from !== 'in_progress') {
                    deny(
                        from === 'awaiting_approval'
                            ? 'Es stehen noch Genehmigungen aus.'
                            : 'Der Antrag kann in diesem Status nicht erledigt werden.',
                    );
                }
                return { request: await setStatus(tx, request, 'done', actor.userId, message), createdApprovals: [], from };
            }
            case 'reject': {
                requireHandler();
                if (!isOpenRequestStatus(from)) {
                    deny('Der Antrag ist schon abgeschlossen.');
                }
                const text = requireMessage();
                await cancelPendingApprovals(tx, id);
                return { request: await setStatus(tx, request, 'rejected', actor.userId, text), createdApprovals: [], from };
            }
            default: {
                return deny('Unbekannte Aktion.');
            }
        }
    });
};

export const addRequestMessage = async (
    id: string,
    visibility: RequestVisibility,
    body: string,
    actor: RequestActor,
    access: RequestAccess,
): Promise<RequestEventEntry> => {
    await requireRequest(id);
    // Requesters only see public entries, approvers only talk to the handlers.
    if (visibility === 'public' && !access.isRequester && !access.isHandler) {
        throw new RequestActionError('Du kannst hier nur interne Kommentare schreiben.', 403);
    }
    if (visibility === 'internal' && !access.isHandler && !access.isApprover) {
        throw new RequestActionError('Interne Kommentare sind nur für Bearbeitende und Genehmigende.', 403);
    }
    return db.transaction(async (tx) => {
        await tx.update(requestsTable).set({ updatedAt: new Date() }).where(eq(requestsTable.id, id));
        return addEvent(tx, id, { authorId: actor.userId, kind: 'message', visibility, body });
    });
};

// ---
// Writing: approvals
// ---

// Label and persons of a manual approval step: a list or users picked by hand.
const resolveApprovers = async (input: {
    listId: string | null;
    userIds: Array<string>;
}): Promise<{ label: string; notifiedUserIds: Array<string> }> => {
    if (input.listId === null) {
        const users = await listUsersByIds(input.userIds);
        if (users.length === 0) {
            throw new RequestActionError('Bitte wähle mindestens eine Person.');
        }
        return { label: users.map((user) => user.displayName).join(', '), notifiedUserIds: users.map((user) => user.id) };
    }
    const list = await getApproverList(input.listId);
    if (list === null) {
        throw new RequestActionError('Die Liste gibt es nicht (mehr).', 404);
    }
    const members = (await listApproverMembers([list.id])).get(list.id) ?? [];
    if (members.length === 0) {
        throw new RequestActionError(`Für „${list.label}“ ist niemand eingetragen.`);
    }
    return { label: list.label, notifiedUserIds: members.map((member) => member.id) };
};

export const requestManualApproval = async (
    id: string,
    input: { listId: string | null; userIds: Array<string>; note: string | null },
    actor: RequestActor,
): Promise<RequestChange> => {
    const { label, notifiedUserIds } = await resolveApprovers(input);

    return db.transaction(async (tx) => {
        const request = await requireRequest(id, tx);
        if (!isOpenRequestStatus(toRequestStatus(request.status))) {
            throw new RequestActionError('Der Antrag ist schon abgeschlossen.', 409);
        }
        const [approval] = await tx
            .insert(requestApprovalsTable)
            .values({
                id: uuidv4(),
                requestId: id,
                listId: input.listId,
                userIds: input.listId === null ? notifiedUserIds : [],
                label,
                note: input.note,
                notifiedUserIds,
                requestedBy: actor.userId,
            })
            .returning();
        if (approval === undefined) {
            throw new Error('Insert returned no row');
        }
        await addEvent(tx, id, {
            authorId: actor.userId,
            kind: 'approval',
            visibility: 'internal',
            body: `Zur Genehmigung an „${label}“.${input.note === null ? '' : ` ${input.note}`}`,
            payload: { action: 'requested', approvalId: approval.id },
        });
        const next = await statusAfterApprovals(tx, request);
        const updated = next === toRequestStatus(request.status) ? request : await setStatus(tx, request, next, null);
        return { request: updated, createdApprovals: [approval] };
    });
};

export interface ApprovalChange {
    request: RequestEntry;
    approval: RequestApprovalEntry;
}

export const decideApproval = async (
    id: string,
    approvalId: string,
    decision: 'approved' | 'rejected',
    comment: string | null,
    actor: RequestActor,
    access: RequestAccess,
): Promise<ApprovalChange> =>
    db.transaction(async (tx) => {
        const request = await requireRequest(id, tx);
        const [approval] = await tx
            .select()
            .from(requestApprovalsTable)
            .where(and(eq(requestApprovalsTable.id, approvalId), eq(requestApprovalsTable.requestId, id)))
            .limit(1);
        if (approval === undefined) {
            throw new RequestActionError('Den Genehmigungsschritt gibt es nicht.', 404);
        }
        if (approval.decision !== 'pending') {
            throw new RequestActionError('Hier wurde schon entschieden.', 409);
        }
        if (!canDecide(approval, actor.userId, access.listIds)) {
            throw new RequestActionError('Du darfst hier nicht entscheiden.', 403);
        }
        if (!isOpenRequestStatus(toRequestStatus(request.status))) {
            throw new RequestActionError('Der Antrag ist schon abgeschlossen.', 409);
        }
        const [updated] = await tx
            .update(requestApprovalsTable)
            .set({ decision, decidedBy: actor.userId, decidedAt: new Date(), comment })
            .where(eq(requestApprovalsTable.id, approvalId))
            .returning();
        if (updated === undefined) {
            throw new Error('Update returned no row');
        }
        await addEvent(tx, id, {
            authorId: actor.userId,
            kind: 'approval',
            visibility: 'internal',
            body: `„${approval.label}“: ${decision === 'approved' ? 'genehmigt' : 'abgelehnt'}.${comment === null ? '' : ` ${comment}`}`,
            payload: { action: decision, approvalId },
        });
        const next = await statusAfterApprovals(tx, request);
        const result = next === toRequestStatus(request.status) ? request : await setStatus(tx, request, next, null);
        return { request: result, approval: updated };
    });

export const cancelApproval = async (id: string, approvalId: string, actor: RequestActor): Promise<ApprovalChange> =>
    db.transaction(async (tx) => {
        const request = await requireRequest(id, tx);
        const [approval] = await tx
            .update(requestApprovalsTable)
            .set({ decision: 'cancelled', decidedBy: actor.userId, decidedAt: new Date() })
            .where(
                and(
                    eq(requestApprovalsTable.id, approvalId),
                    eq(requestApprovalsTable.requestId, id),
                    eq(requestApprovalsTable.decision, 'pending'),
                ),
            )
            .returning();
        if (approval === undefined) {
            throw new RequestActionError('Diesen offenen Genehmigungsschritt gibt es nicht.', 404);
        }
        await addEvent(tx, id, {
            authorId: actor.userId,
            kind: 'approval',
            visibility: 'internal',
            body: `Genehmigung durch „${approval.label}“ zurückgenommen.`,
            payload: { action: 'cancelled', approvalId },
        });
        const next = await statusAfterApprovals(tx, request);
        const result = next === toRequestStatus(request.status) ? request : await setStatus(tx, request, next, actor.userId);
        return { request: result, approval };
    });

// ---
// Writing: person and results
// ---

export interface OwnProfileInfo {
    recipient: RequestRecipient | null;
    transponders: Array<string>;
}

// Prefills the forms for "Ich" from the key profile of the account.
export const getOwnProfileInfo = async (userId: string): Promise<OwnProfileInfo> => {
    const [profile] = await db
        .select()
        .from(userProfilesTable)
        .where(and(eq(userProfilesTable.userId, userId), isNull(userProfilesTable.deleteAt), isNull(userProfilesTable.updatedAt)))
        .limit(1);
    if (profile === undefined) {
        return { recipient: null, transponders: [] };
    }
    const holdings = await getProfileHoldings(profile.id);
    return {
        recipient: {
            firstName: profile.firstName,
            lastName: profile.lastName,
            addressStreet: profile.addressStreet,
            addressHouseNumber: profile.addressHouseNumber,
            addressZipCode: profile.addressZipCode,
            addressCity: profile.addressCity,
            emailAddress: profile.emailAddress,
            phoneNumber: profile.phoneNumber,
        },
        transponders: holdings.transponders.map((transponder) => transponder.serial),
    };
};

export interface ProfileSuggestion {
    profile: UserProfileEntry;
    reasons: Array<string>;
}

// Active person profiles that look like the person of the request.
export const findProfileSuggestions = async (request: RequestEntry): Promise<Array<ProfileSuggestion>> => {
    const recipient = getRequestTypeDefinition(toRequestType(request.type)).recipient(request.data);
    const profiles = await db
        .select()
        .from(userProfilesTable)
        .where(and(isNull(userProfilesTable.deleteAt), isNull(userProfilesTable.updatedAt), eq(userProfilesTable.profileKind, 'person')));
    const name = (recipient === null ? request.subjectName : formatRecipientName(recipient)).toLowerCase();
    const mail = recipient?.emailAddress?.toLowerCase() ?? null;
    return profiles
        .map((profile) => {
            const reasons: Array<string> = [];
            if (request.subjectUserId !== null && profile.userId === request.subjectUserId) {
                reasons.push('verknüpfter Account');
            }
            if (mail !== null && profile.emailAddress?.toLowerCase() === mail) {
                reasons.push('gleiche E-Mail');
            }
            if (name !== '' && formatProfileName(profile).toLowerCase() === name) {
                reasons.push('gleicher Name');
            }
            return { profile, reasons };
        })
        .filter((entry) => entry.reasons.length > 0)
        .slice(0, 10);
};

export const linkRequestProfile = async (id: string, profileId: string, actor: RequestActor, created: boolean): Promise<RequestEntry> =>
    db.transaction(async (tx) => {
        await requireRequest(id, tx);
        const [profile] = await tx
            .select()
            .from(userProfilesTable)
            .where(and(eq(userProfilesTable.id, profileId), isNull(userProfilesTable.deleteAt)))
            .limit(1);
        if (profile === undefined) {
            throw new RequestActionError('Das Profil gibt es nicht (mehr).', 404);
        }
        const [updated] = await tx
            .update(requestsTable)
            .set({ subjectProfileId: profileId, updatedAt: new Date() })
            .where(eq(requestsTable.id, id))
            .returning();
        if (updated === undefined) {
            throw new Error('Update returned no row');
        }
        await tx
            .insert(requestLinksTable)
            .values({ requestId: id, entityType: 'user_profile', entityId: profileId, createdBy: actor.userId })
            .onConflictDoNothing();
        await addEvent(tx, id, {
            authorId: actor.userId,
            kind: 'person',
            visibility: 'internal',
            body: `${created ? 'Neues Profil angelegt' : 'Profil zugeordnet'}: ${formatProfileName(profile)} (Nr. ${profile.profileNumber ?? '–'}).`,
            payload: { profileId, created },
        });
        return updated;
    });

// Creates a key profile from the contact data of the request. Only on explicit request of a handler.
export const createProfileFromRequest = async (id: string, actor: RequestActor): Promise<RequestEntry> => {
    const request = await requireRequest(id);
    const recipient = getRequestTypeDefinition(toRequestType(request.type)).recipient(request.data);
    const firstName = recipient?.firstName ?? null;
    if (recipient === null || firstName === null) {
        throw new RequestActionError('Im Antrag fehlt der Name der Person. Bitte ergänze die Kontaktdaten zuerst.');
    }
    const profile = await createKeyProfile(
        {
            profileKind: 'person',
            userId: request.subjectUserId,
            firstName,
            lastName: recipient.lastName,
            addressStreet: recipient.addressStreet,
            addressHouseNumber: recipient.addressHouseNumber,
            addressZipCode: recipient.addressZipCode,
            addressCity: recipient.addressCity,
            phoneNumber: recipient.phoneNumber,
            emailAddress: recipient.emailAddress,
            description: null,
        },
        actor.userId,
    );
    return linkRequestProfile(id, profile.id, actor, true);
};

export const linkRequestProtocols = async (
    id: string,
    protocols: Array<{ id: string; protocolNumber: string }>,
    actor: RequestActor,
): Promise<void> => {
    await db.transaction(async (tx) => {
        await requireRequest(id, tx);
        for (const protocol of protocols) {
            await tx
                .insert(requestLinksTable)
                .values({ requestId: id, entityType: 'key_protocol', entityId: protocol.id, createdBy: actor.userId })
                .onConflictDoNothing();
        }
        await tx.update(requestsTable).set({ updatedAt: new Date() }).where(eq(requestsTable.id, id));
        await addEvent(tx, id, {
            authorId: actor.userId,
            kind: 'link',
            visibility: 'public',
            body: `${protocols.length === 1 ? 'Ausgabeprotokoll' : 'Ausgabeprotokolle'} ${protocols.map((protocol) => protocol.protocolNumber).join(', ')} angelegt.`,
            payload: { protocolIds: protocols.map((protocol) => protocol.id) },
        });
    });
};
