// Shared by server and browser.

export const INVITATION_STATUSES = ['queued', 'processing', 'in_review', 'rejected', 'failed', 'sent', 'accepted', 'expired'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

// Must match the partial unique index on invitations.email.
export const OPEN_INVITATION_STATUSES: ReadonlyArray<InvitationStatus> = ['queued', 'processing', 'in_review', 'failed', 'sent'];

// What the inviter sees. Review, rejection and errors all look like the queue.
export type PublicInvitationStatus = 'queued' | 'sent' | 'accepted' | 'expired';

export const toPublicInvitationStatus = (status: InvitationStatus): PublicInvitationStatus => {
    switch (status) {
        case 'sent':
        case 'accepted':
        case 'expired': {
            return status;
        }
        default: {
            return 'queued';
        }
    }
};

export const PUBLIC_INVITATION_STATUS_LABELS: Record<PublicInvitationStatus, string> = {
    queued: 'In Warteschlange',
    sent: 'Versendet',
    accepted: 'Angenommen',
    expired: 'Verfallen',
};

// Only for system admins.
export const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
    queued: 'Wartet auf Verarbeitung',
    processing: 'Wird verarbeitet',
    in_review: 'Wartet auf Prüfung',
    rejected: 'Abgelehnt',
    failed: 'Fehlgeschlagen',
    sent: 'Versendet',
    accepted: 'Angenommen',
    expired: 'Verfallen',
};

export const isInvitationStatus = (value: string): value is InvitationStatus =>
    (INVITATION_STATUSES as ReadonlyArray<string>).includes(value);
