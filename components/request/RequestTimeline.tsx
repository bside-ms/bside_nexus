import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import type { DataChange, RequestEventView } from '@/lib/db/requestActions';
import type { RequestStatus } from '@/lib/request/constants';
import { isRequestStatus, REQUEST_STATUS_LABELS } from '@/lib/request/constants';
import type { RequestTypeContext } from '@/lib/request/types/shared';
import { RECIPIENT_FIELD_LABELS } from '@/lib/request/types/shared';
import type { TransponderDoor, TransponderReason } from '@/lib/request/types/transponderRequest';
import { TRANSPONDER_DOOR_LABELS, TRANSPONDER_REASON_LABELS } from '@/lib/request/types/transponderRequest';
import { cn } from '@/lib/utils';

const FIELD_LABELS: Record<string, string> = {
    keyTypeId: 'Schließung',
    quantity: 'Anzahl',
    room: 'Raum',
    reason: 'Grund',
    reasonDetail: 'Angabe zum Grund',
    costBearer: 'Kosten',
    costBearerText: 'Kosten trägt',
    doors: 'Tür',
    transponderSerial: 'Transponder',
    nuevFirstTransponder: 'Erster Transponder zum Vertrag',
    nuevUsesRehearsalRooms: 'Nutzt die Proberäume',
    termsAccepted: 'Hinweise bestätigt',
    ...RECIPIENT_FIELD_LABELS,
};

const describePath = (path: string): string => {
    const parts = path.split('.');
    const names = parts.filter((part) => !/^\d+$/.test(part));
    const field = names[names.length - 1] ?? path;
    const index = parts.find((part) => /^\d+$/.test(part));
    const label = FIELD_LABELS[field] ?? field;
    return parts[0] === 'positions' && index !== undefined ? `Position ${Number(index) + 1}: ${label}` : label;
};

const describeValue = (path: string, value: string, ctx: RequestTypeContext): string => {
    if (value === '') {
        return '–';
    }
    if (value === 'true' || value === 'false') {
        return value === 'true' ? 'ja' : 'nein';
    }
    if (path.endsWith('keyTypeId')) {
        return ctx.keyTypeLabel(value);
    }
    if (path === 'reason' && value in TRANSPONDER_REASON_LABELS) {
        return TRANSPONDER_REASON_LABELS[value as TransponderReason];
    }
    if (path.startsWith('doors') && value in TRANSPONDER_DOOR_LABELS) {
        return TRANSPONDER_DOOR_LABELS[value as TransponderDoor];
    }
    if (path === 'costBearer') {
        return value === 'self' ? 'die Person selbst' : 'jemand anderes';
    }
    return value;
};

const toStatus = (value: unknown): RequestStatus | null => (typeof value === 'string' && isRequestStatus(value) ? value : null);

const EventText = ({ event, ctx }: { event: RequestEventView; ctx: RequestTypeContext }): ReactElement | null => {
    switch (event.kind) {
        case 'created': {
            return <p>Antrag eingereicht.</p>;
        }
        case 'status': {
            const from = toStatus(event.payload?.from);
            const to = toStatus(event.payload?.to);
            return (
                <>
                    {from !== to && to !== null && (
                        <p>
                            Status: {from === null ? '' : `${REQUEST_STATUS_LABELS[from]} → `}
                            {REQUEST_STATUS_LABELS[to]}
                        </p>
                    )}
                    {event.body !== null && <p className="mt-1 whitespace-pre-wrap">{event.body}</p>}
                </>
            );
        }
        case 'edit': {
            const changes = (event.payload?.changes ?? []) as Array<DataChange>;
            return (
                <div>
                    <p>Angaben geändert:</p>
                    <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                        {changes.map((change) => (
                            <li key={change.path}>
                                {describePath(change.path)}: {describeValue(change.path, change.before, ctx)} →{' '}
                                {describeValue(change.path, change.after, ctx)}
                            </li>
                        ))}
                    </ul>
                </div>
            );
        }
        default: {
            return event.body === null ? null : <p className="whitespace-pre-wrap">{event.body}</p>;
        }
    }
};

const formatDateTime = (date: Date): string =>
    date.toLocaleString('de-DE', {
        timeZone: 'Europe/Berlin',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

const RequestTimeline = ({ events, ctx }: { events: Array<RequestEventView>; ctx: RequestTypeContext }): ReactElement => (
    <ol className="space-y-3">
        {events.map((event) => (
            <li
                key={event.id}
                className={cn(
                    'rounded-lg border p-3 text-sm',
                    event.visibility === 'internal' && 'border-dashed bg-muted/50',
                    event.kind === 'message' && event.visibility === 'public' && 'border-sky-300 dark:border-sky-800',
                )}
            >
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{event.authorName ?? 'Nexus'}</span>
                    <span>{formatDateTime(event.createdAt)}</span>
                    {event.visibility === 'internal' && <Badge variant="outline">intern</Badge>}
                </div>
                <EventText event={event} ctx={ctx} />
            </li>
        ))}
    </ol>
);

export default RequestTimeline;
