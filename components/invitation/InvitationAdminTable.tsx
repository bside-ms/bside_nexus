'use client';

import { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { InvitationStatus } from '@/lib/invitation/status';
import { INVITATION_STATUS_LABELS } from '@/lib/invitation/status';

// System admin view with the internal status.
export interface InvitationAdminRow {
    id: string;
    name: string;
    email: string;
    typeName: string;
    invitedByName: string;
    reviewRequired: boolean;
    status: InvitationStatus;
    lastError: string | null;
    reviewNote: string | null;
    // dd.MM.yyyy
    createdOn: string;
    expiresOn: string | null;
    canRetry: boolean;
}

const statusVariant = (status: InvitationStatus): 'default' | 'secondary' | 'destructive' | 'outline' => {
    if (status === 'failed') {
        return 'destructive';
    }
    if (status === 'accepted') {
        return 'default';
    }
    return status === 'expired' || status === 'rejected' ? 'outline' : 'secondary';
};

const RetryButton = ({ id }: { id: string }): ReactElement => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);

    const onRetry = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            `/api/admin/invitations/${id}/retry`,
            {},
            {
                success: 'Die Einladung wird erneut verarbeitet.',
                error: 'Die Einladung konnte nicht erneut verarbeitet werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            // Processing runs after the response.
            setTimeout(() => router.refresh(), 2000);
        }
    };

    return (
        <Button variant="outline" size="sm" onClick={onRetry} disabled={isLoading} title="Mit neuem Einmalpasswort erneut verarbeiten">
            {isLoading ? <Loader2 className="mr-2 size-4 animate-spin" /> : <RotateCcw className="mr-2 size-4" />}
            Erneut versuchen
        </Button>
    );
};

interface InvitationAdminTableProps {
    invitations: Array<InvitationAdminRow>;
}

const InvitationAdminTable = ({ invitations }: InvitationAdminTableProps): ReactElement => {
    if (invitations.length === 0) {
        return <p className="text-sm text-muted-foreground">Es gibt noch keine Einladungen.</p>;
    }

    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Einladungsart</TableHead>
                    <TableHead>Eingeladen von</TableHead>
                    <TableHead>Am</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Gültig bis</TableHead>
                    <TableHead />
                </TableRow>
            </TableHeader>
            <TableBody>
                {invitations.map((invitation) => (
                    <TableRow key={invitation.id}>
                        <TableCell className="align-top">
                            <div className="font-medium">{invitation.name}</div>
                            <div className="text-sm text-muted-foreground">{invitation.email}</div>
                        </TableCell>
                        <TableCell className="align-top">{invitation.typeName}</TableCell>
                        <TableCell className="align-top">{invitation.invitedByName}</TableCell>
                        <TableCell className="align-top tabular-nums">{invitation.createdOn}</TableCell>
                        <TableCell className="max-w-72 align-top">
                            <div className="flex flex-wrap gap-1">
                                <Badge variant={statusVariant(invitation.status)}>{INVITATION_STATUS_LABELS[invitation.status]}</Badge>
                                {invitation.reviewRequired && <Badge variant="outline">mit Prüfung</Badge>}
                            </div>
                            {invitation.lastError !== null && (
                                <p className="mt-1 text-sm break-words text-red-600">{invitation.lastError}</p>
                            )}
                            {invitation.reviewNote !== null && (
                                <p className="mt-1 text-sm break-words text-muted-foreground">Notiz: {invitation.reviewNote}</p>
                            )}
                        </TableCell>
                        <TableCell className="align-top tabular-nums">{invitation.expiresOn ?? '–'}</TableCell>
                        <TableCell className="align-top">{invitation.canRetry && <RetryButton id={invitation.id} />}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
};

export default InvitationAdminTable;
