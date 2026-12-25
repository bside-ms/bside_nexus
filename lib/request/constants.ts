import { KEY_ROLE } from '@/lib/key/constants';

export const REQUEST_STATUSES = ['submitted', 'in_progress', 'returned', 'awaiting_approval', 'done', 'rejected', 'withdrawn'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
    submitted: 'Eingereicht',
    in_progress: 'In Bearbeitung',
    returned: 'Rückfrage',
    awaiting_approval: 'Wartet auf Genehmigung',
    done: 'Erledigt',
    rejected: 'Abgelehnt',
    withdrawn: 'Zurückgezogen',
};

export const OPEN_REQUEST_STATUSES: ReadonlyArray<RequestStatus> = ['submitted', 'in_progress', 'returned', 'awaiting_approval'];

export const isRequestStatus = (value: string): value is RequestStatus => (REQUEST_STATUSES as ReadonlyArray<string>).includes(value);
export const toRequestStatus = (value: string): RequestStatus => (isRequestStatus(value) ? value : 'submitted');
export const isOpenRequestStatus = (status: RequestStatus): boolean => OPEN_REQUEST_STATUSES.includes(status);

export const REQUEST_CATEGORIES = ['keys'] as const;
export type RequestCategory = (typeof REQUEST_CATEGORIES)[number];

export const REQUEST_CATEGORY_LABELS: Record<RequestCategory, string> = {
    keys: 'Schlüssel und Transponder',
};

// A Nexus client role, or the system admin.
export type RequestHandler = { role: string } | 'system_admin';

export const REQUEST_CATEGORY_HANDLERS: Record<RequestCategory, RequestHandler> = {
    keys: { role: KEY_ROLE },
};

export const isRequestCategory = (value: string): value is RequestCategory => (REQUEST_CATEGORIES as ReadonlyArray<string>).includes(value);

export const REQUEST_SUBJECT_KINDS = ['self', 'user', 'other'] as const;
export type RequestSubjectKind = (typeof REQUEST_SUBJECT_KINDS)[number];

export const REQUEST_SUBJECT_KIND_LABELS: Record<RequestSubjectKind, string> = {
    self: 'Ich',
    user: 'Andere Person',
    other: 'Weitere Person',
};

export const toRequestSubjectKind = (value: string): RequestSubjectKind =>
    (REQUEST_SUBJECT_KINDS as ReadonlyArray<string>).includes(value) ? (value as RequestSubjectKind) : 'other';

export const REQUEST_EVENT_KINDS = ['created', 'message', 'status', 'edit', 'assign', 'approval', 'person', 'link'] as const;
export type RequestEventKind = (typeof REQUEST_EVENT_KINDS)[number];

export const REQUEST_VISIBILITIES = ['public', 'internal'] as const;
export type RequestVisibility = (typeof REQUEST_VISIBILITIES)[number];

export const APPROVAL_DECISIONS = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

export const APPROVAL_DECISION_LABELS: Record<ApprovalDecision, string> = {
    pending: 'Offen',
    approved: 'Genehmigt',
    rejected: 'Abgelehnt',
    cancelled: 'Zurückgenommen',
};

export const toApprovalDecision = (value: string): ApprovalDecision =>
    (APPROVAL_DECISIONS as ReadonlyArray<string>).includes(value) ? (value as ApprovalDecision) : 'pending';

export const formatRequestNumber = (requestNumber: number): string => `A-${String(requestNumber).padStart(4, '0')}`;

// Shown at the end of every Mattermost message.
export const NO_REPLY_NOTE = '_Antworten an diese Nachricht werden nicht gelesen. Bitte antworte direkt im Antrag._';
