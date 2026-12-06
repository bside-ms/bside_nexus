import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { PublicInvitationStatus } from '@/lib/invitation/status';
import { PUBLIC_INVITATION_STATUS_LABELS } from '@/lib/invitation/status';

// Only public data: no review flag, no errors.
export interface MyInvitationRow {
    id: string;
    name: string;
    email: string;
    typeName: string;
    // dd.MM.yyyy
    createdOn: string;
    status: PublicInvitationStatus;
    // dd.MM.yyyy, only while the invitation is open
    expiresOn: string | null;
}

const statusVariant = (status: PublicInvitationStatus): 'default' | 'secondary' | 'outline' => {
    if (status === 'accepted') {
        return 'default';
    }
    return status === 'expired' ? 'outline' : 'secondary';
};

interface MyInvitationsTableProps {
    invitations: Array<MyInvitationRow>;
}

const MyInvitationsTable = ({ invitations }: MyInvitationsTableProps): ReactElement => {
    if (invitations.length === 0) {
        return <p className="text-sm text-muted-foreground">Du hast noch niemanden eingeladen.</p>;
    }

    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Einladungsart</TableHead>
                    <TableHead>Eingeladen am</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Gültig bis</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {invitations.map((invitation) => (
                    <TableRow key={invitation.id}>
                        <TableCell>
                            <div className="font-medium">{invitation.name}</div>
                            <div className="text-sm text-muted-foreground">{invitation.email}</div>
                        </TableCell>
                        <TableCell>{invitation.typeName}</TableCell>
                        <TableCell className="tabular-nums">{invitation.createdOn}</TableCell>
                        <TableCell>
                            <Badge variant={statusVariant(invitation.status)}>{PUBLIC_INVITATION_STATUS_LABELS[invitation.status]}</Badge>
                        </TableCell>
                        <TableCell className="tabular-nums">{invitation.expiresOn ?? '–'}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
};

export default MyInvitationsTable;
