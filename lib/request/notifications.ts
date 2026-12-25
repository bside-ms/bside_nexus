import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '@/db';
import type { RequestEntry, RequestNotificationEntry } from '@/db/schema';
import { requestApprovalsTable, requestNotificationsTable, requestsTable } from '@/db/schema';
import { getCategoryChannelId, listApproverMembers } from '@/lib/db/requestConfigActions';
import type { MattermostDelivery } from '@/lib/mattermost/messaging';
import { getChannelDisplayName, listChannelMemberUsernames, postToChannel, sendDirectMessage } from '@/lib/mattermost/messaging';
import type { RequestStatus, RequestVisibility } from '@/lib/request/constants';
import {
    formatRequestNumber,
    isRequestCategory,
    NO_REPLY_NOTE,
    REQUEST_CATEGORY_LABELS,
    REQUEST_STATUS_LABELS,
    toRequestStatus,
} from '@/lib/request/constants';
import { getRequestTypeContext } from '@/lib/request/context';
import type { RequestUser } from '@/lib/request/handlers';
import { listCategoryHandlers, listUsersByIds } from '@/lib/request/handlers';
import { getRequestTypeDefinition } from '@/lib/request/types';
import { isRequestType } from '@/lib/request/types/shared';
import { v4 as uuidv4 } from 'uuid';

export type RequestNotice =
    | { kind: 'created'; approvalIds: Array<string> }
    | { kind: 'status'; from: RequestStatus; to: RequestStatus; actorId: string }
    | { kind: 'assigned'; actorId: string }
    | { kind: 'message'; visibility: RequestVisibility; actorId: string }
    | { kind: 'edited'; actorId: string; approvalIds: Array<string> }
    | { kind: 'approvals_requested'; approvalIds: Array<string> }
    | { kind: 'approval_decided'; approvalId: string; actorId: string }
    | { kind: 'approval_cancelled'; approvalId: string; actorId: string }
    | { kind: 'linked'; text: string };

interface OutboxItem {
    kind: 'dm' | 'channel_root' | 'channel_reply';
    recipient: string | null;
    message: string;
}

// The requester hears about these. Everything else only goes to the handlers' thread.
const REQUESTER_STATUSES: ReadonlyArray<RequestStatus> = ['returned', 'done', 'rejected'];

const requestUrl = (requestId: string): string => `${(process.env.AUTH_URL ?? '').replace(/\/+$/, '')}/request/${requestId}`;

const nameOf = (users: Array<RequestUser>, id: string | null): string => users.find((user) => user.id === id)?.displayName ?? 'jemand';

const approvalRecipients = async (
    approvalIds: Array<string>,
): Promise<Array<{ id: string; label: string; scope: string | null; users: Array<RequestUser> }>> => {
    if (approvalIds.length === 0) {
        return [];
    }
    const approvals = await db.select().from(requestApprovalsTable).where(inArray(requestApprovalsTable.id, approvalIds));
    const members = await listApproverMembers(approvals.map((approval) => approval.listId).filter((id): id is string => id !== null));
    const picked = await listUsersByIds(approvals.flatMap((approval) => approval.userIds));
    return approvals.map((approval) => ({
        id: approval.id,
        label: approval.label,
        scope: approval.scope,
        users:
            approval.listId === null ? picked.filter((user) => approval.userIds.includes(user.id)) : (members.get(approval.listId) ?? []),
    }));
};

const buildItems = async (request: RequestEntry, notice: RequestNotice): Promise<Array<OutboxItem>> => {
    const type = isRequestType(request.type) ? request.type : 'key';
    const definition = getRequestTypeDefinition(type);
    const summary = definition.summary(request.data, await getRequestTypeContext());
    const number = formatRequestNumber(request.requestNumber);
    const link = `[Antrag öffnen](${requestUrl(request.id)})`;
    const title = `**${number}** · ${definition.label}`;
    const withFooter = (text: string): string => `${text}\n${link}\n\n${NO_REPLY_NOTE}`;
    const reply = (text: string): OutboxItem => ({ kind: 'channel_reply', recipient: null, message: `${text}\n${link}` });
    const dm = (user: RequestUser, text: string): OutboxItem => ({ kind: 'dm', recipient: user.username, message: withFooter(text) });

    const actorIds = 'actorId' in notice ? [notice.actorId] : [];
    const [requester, ...actors] = await listUsersByIds([request.requestedBy, ...actorIds]);
    const actorName = (id: string): string => nameOf([...(requester === undefined ? [] : [requester]), ...actors], id);
    const toRequester = (text: string, actorId: string | null): Array<OutboxItem> =>
        requester === undefined || requester.id === actorId ? [] : [dm(requester, text)];

    const approvalItems = async (approvalIds: Array<string>): Promise<Array<OutboxItem>> =>
        (await approvalRecipients(approvalIds)).flatMap((approval) => [
            reply(`Zur Genehmigung an „${approval.label}“${approval.scope === null ? '' : ` (${approval.scope})`}.`),
            ...approval.users.map((user) =>
                dm(
                    user,
                    `Bitte entscheide über den Antrag ${title}: ${summary}` +
                        `${approval.scope === null ? '' : `\nBetrifft: ${approval.scope}`}` +
                        `\nEntscheiden können: ${approval.users.map((entry) => entry.displayName).join(', ')}. Die erste Entscheidung gilt.`,
                ),
            ),
        ]);

    switch (notice.kind) {
        case 'created': {
            const items: Array<OutboxItem> = [];
            const category = isRequestCategory(request.category) ? request.category : 'keys';
            const handlers = await listCategoryHandlers(category);
            const channelId = await getCategoryChannelId(category);
            let outside: Array<RequestUser> = [];
            if (channelId !== null) {
                try {
                    const members = await listChannelMemberUsernames(channelId);
                    outside = handlers.filter((handler) => !members.has(handler.username.toLowerCase()));
                } catch {
                    outside = [];
                }
            }
            items.push({
                kind: 'channel_root',
                recipient: null,
                message: withFooter(
                    [
                        `Neuer Antrag ${title}`,
                        summary,
                        `Status: ${REQUEST_STATUS_LABELS[toRequestStatus(request.status)]}`,
                        '',
                        handlers.map((handler) => `@${handler.username}`).join(' '),
                        ...(outside.length > 0
                            ? [`Nicht im Kanal, per DM benachrichtigt: ${outside.map((user) => user.displayName).join(', ')}`]
                            : []),
                    ].join('\n'),
                ),
            });
            items.push(
                ...outside.map((user) =>
                    dm(user, `Neuer Antrag ${title}: ${summary}\nDu bist nicht im Kanal für diese Anträge. Bitte lass dich hinzufügen.`),
                ),
            );
            items.push(...(await approvalItems(notice.approvalIds)));
            return items;
        }
        case 'status': {
            const items = [
                reply(
                    `Status: ${REQUEST_STATUS_LABELS[notice.from]} → ${REQUEST_STATUS_LABELS[notice.to]} (${actorName(notice.actorId)}).`,
                ),
            ];
            if (REQUESTER_STATUSES.includes(notice.to)) {
                const texts: Partial<Record<RequestStatus, string>> = {
                    returned: `Zu deinem Antrag ${title} gibt es eine Rückfrage. Bitte schau in den Antrag.`,
                    done: `Dein Antrag ${title} ist erledigt.`,
                    rejected: `Dein Antrag ${title} wurde abgelehnt. Die Begründung steht im Antrag.`,
                };
                items.push(...toRequester(texts[notice.to] ?? '', notice.actorId));
            }
            return items;
        }
        case 'assigned': {
            return [reply(`Übernommen von ${actorName(notice.actorId)}.`)];
        }
        case 'message': {
            if (notice.visibility === 'internal') {
                const approvals = await db
                    .select({ id: requestApprovalsTable.id })
                    .from(requestApprovalsTable)
                    .where(and(eq(requestApprovalsTable.requestId, request.id), ne(requestApprovalsTable.decision, 'cancelled')));
                const approvers = (await approvalRecipients(approvals.map((approval) => approval.id)))
                    .flatMap((approval) => approval.users)
                    .filter((user, index, all) => user.id !== notice.actorId && all.findIndex((entry) => entry.id === user.id) === index);
                return [
                    reply(`Interner Kommentar von ${actorName(notice.actorId)}.`),
                    ...approvers.map((user) => dm(user, `Neuer interner Kommentar zum Antrag ${title}.`)),
                ];
            }
            if (notice.actorId === request.requestedBy) {
                return [reply('Neue Nachricht der antragstellenden Person.')];
            }
            return [
                reply(`Nachricht an die antragstellende Person von ${actorName(notice.actorId)}.`),
                ...toRequester(`Neue Nachricht zu deinem Antrag ${title}.`, notice.actorId),
            ];
        }
        case 'edited': {
            return [reply(`Angaben geändert von ${actorName(notice.actorId)}.`), ...(await approvalItems(notice.approvalIds))];
        }
        case 'approvals_requested': {
            return approvalItems(notice.approvalIds);
        }
        case 'approval_decided':
        case 'approval_cancelled': {
            const [approval] = await db
                .select()
                .from(requestApprovalsTable)
                .where(eq(requestApprovalsTable.id, notice.approvalId))
                .limit(1);
            if (approval === undefined) {
                return [];
            }
            let verb = 'zurückgenommen';
            if (notice.kind === 'approval_decided') {
                verb = approval.decision === 'approved' ? 'genehmigt' : 'abgelehnt';
            }
            const others = (await listUsersByIds(approval.notifiedUserIds)).filter((user) => user.id !== notice.actorId);
            return [
                reply(`„${approval.label}“: ${verb} von ${actorName(notice.actorId)}.`),
                ...others.map((user) =>
                    dm(user, `Der Antrag ${title} wurde von ${actorName(notice.actorId)} ${verb}. Für dich ist nichts mehr zu tun.`),
                ),
            ];
        }
        case 'linked': {
            return [reply(notice.text)];
        }
        default: {
            return [];
        }
    }
};

const sendOne = async (row: RequestNotificationEntry, request: RequestEntry): Promise<MattermostDelivery> => {
    if (row.kind === 'dm') {
        return sendDirectMessage(row.recipient ?? '', row.message);
    }
    const category = isRequestCategory(request.category) ? request.category : 'keys';
    const channelLabel = REQUEST_CATEGORY_LABELS[category];
    const channelId = await getCategoryChannelId(category);
    if (channelId === null) {
        return { status: 'skipped', reason: 'Für diese Kategorie ist kein Kanal eingestellt.' };
    }
    if (row.kind === 'channel_root') {
        const delivery = await postToChannel(channelId, row.message, { channelLabel });
        if (delivery.status !== 'skipped') {
            await db.update(requestsTable).set({ mattermostRootPostId: delivery.postId }).where(eq(requestsTable.id, request.id));
        }
        return delivery;
    }
    // Without a root post the reply becomes a normal post that names the request.
    const rootId = request.mattermostRootPostId ?? undefined;
    const message = rootId === undefined ? `**${formatRequestNumber(request.requestNumber)}**: ${row.message}` : row.message;
    return postToChannel(channelId, message, { channelLabel, rootId });
};

const deliver = async (rows: Array<RequestNotificationEntry>): Promise<void> => {
    for (const row of rows) {
        // Read again for every row, a root post sent before may have set the thread.
        const [request] = await db.select().from(requestsTable).where(eq(requestsTable.id, row.requestId)).limit(1);
        if (request === undefined) {
            continue;
        }
        const update: Partial<RequestNotificationEntry> = await sendOne(row, request).then(
            (delivery) =>
                delivery.status === 'skipped'
                    ? { status: 'skipped', lastError: delivery.reason }
                    : { status: delivery.status, postId: delivery.postId, sentAt: new Date(), lastError: null },
            (error: unknown) => ({ status: 'failed', lastError: error instanceof Error ? error.message : 'unbekannter Fehler' }),
        );
        await db
            .update(requestNotificationsTable)
            .set({ ...update, attempts: row.attempts + 1 })
            .where(eq(requestNotificationsTable.id, row.id));
    }
};

/**
 * Writes the messages for an event of a request to the outbox and sends them right away.
 * Never throws: a failed message must not fail the request. Failed ones can be sent again from the request.
 */
export const notifyRequest = async (requestId: string, notice: RequestNotice): Promise<void> => {
    try {
        const [request] = await db.select().from(requestsTable).where(eq(requestsTable.id, requestId)).limit(1);
        if (request === undefined) {
            return;
        }
        const items = await buildItems(request, notice);
        if (items.length === 0) {
            return;
        }
        const rows = await db
            .insert(requestNotificationsTable)
            .values(items.map((item) => ({ id: uuidv4(), requestId, kind: item.kind, recipient: item.recipient, message: item.message })))
            .returning();
        // Root posts first, so replies can go into the thread.
        await deliver(rows.sort((a, b) => Number(b.kind === 'channel_root') - Number(a.kind === 'channel_root')));
    } catch (error: unknown) {
        // eslint-disable-next-line no-console
        console.error('[request/notifications]', error);
    }
};

export const retryRequestNotifications = async (requestId: string): Promise<number> => {
    const rows = await db
        .select()
        .from(requestNotificationsTable)
        .where(and(eq(requestNotificationsTable.requestId, requestId), inArray(requestNotificationsTable.status, ['pending', 'failed'])))
        .orderBy(asc(requestNotificationsTable.createdAt));
    await deliver(rows.sort((a, b) => Number(b.kind === 'channel_root') - Number(a.kind === 'channel_root')));
    return rows.length;
};

// For the settings page: posts a test message to the channel of a category (test system: test channel).
export const sendCategoryTestPost = async (channelId: string, label: string): Promise<string> => {
    const name = await getChannelDisplayName(channelId);
    await postToChannel(channelId, `Testnachricht aus Nexus für die Anträge „${label}“.\n\n${NO_REPLY_NOTE}`, { channelLabel: name });
    return name;
};
