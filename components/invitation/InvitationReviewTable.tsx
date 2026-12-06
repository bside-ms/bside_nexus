'use client';

import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

export interface InvitationReviewRow {
    id: string;
    name: string;
    email: string;
    typeName: string;
    invitedByName: string;
    // dd.MM.yyyy
    createdOn: string;
    // An existing, never activated account is invited again.
    reinvite: boolean;
}

const RejectDialog = ({ row, onClose }: { row: InvitationReviewRow; onClose: (rejected: boolean) => void }): ReactElement => {
    const [note, setNote] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const onReject = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            `/api/admin/invitations/${row.id}/reject`,
            { note },
            { success: 'Die Einladung wurde abgelehnt.', error: 'Die Einladung konnte nicht abgelehnt werden.' },
        );
        setIsLoading(false);
        if (result !== null) {
            onClose(true);
        }
    };

    return (
        <Dialog open={true} onOpenChange={(open) => !open && onClose(false)}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Einladung ablehnen</DialogTitle>
                    <DialogDescription>
                        {row.name} ({row.email}) bekommt kein Konto. Die einladende Person erfährt davon nichts, für sie bleibt die
                        Einladung in der Warteschlange und verfällt nach 30 Tagen.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                    <Label htmlFor="reject-note">Notiz (optional, nur für System-Admins)</Label>
                    <Textarea id="reject-note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onClose(false)} disabled={isLoading}>
                        Abbrechen
                    </Button>
                    <Button variant="destructive" onClick={onReject} disabled={isLoading}>
                        {isLoading && <Loader2 className="mr-2 size-4 animate-spin" />}
                        Ablehnen
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

interface InvitationReviewTableProps {
    invitations: Array<InvitationReviewRow>;
}

const InvitationReviewTable = ({ invitations }: InvitationReviewTableProps): ReactElement => {
    const router = useRouter();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [rejecting, setRejecting] = useState<InvitationReviewRow | null>(null);

    if (invitations.length === 0) {
        return <p className="text-sm text-muted-foreground">Keine Einladung wartet auf eine Prüfung.</p>;
    }

    const onApprove = async (id: string): Promise<void> => {
        setBusyId(id);
        const result = await sendKeyRequest(
            'POST',
            `/api/admin/invitations/${id}/approve`,
            {},
            { success: 'Die Einladung wurde freigegeben und wird verschickt.', error: 'Die Einladung konnte nicht freigegeben werden.' },
        );
        setBusyId(null);
        if (result !== null) {
            // Processing runs after the response.
            setTimeout(() => router.refresh(), 2000);
        }
    };

    return (
        <>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Einladungsart</TableHead>
                        <TableHead>Eingeladen von</TableHead>
                        <TableHead>Am</TableHead>
                        <TableHead />
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {invitations.map((row) => (
                        <TableRow key={row.id}>
                            <TableCell className="align-top">
                                <div className="font-medium">{row.name}</div>
                                <div className="text-sm text-muted-foreground">{row.email}</div>
                                {row.reinvite && (
                                    <Badge variant="outline" className="mt-1">
                                        bestehendes Konto (nie aktiviert)
                                    </Badge>
                                )}
                            </TableCell>
                            <TableCell className="align-top">{row.typeName}</TableCell>
                            <TableCell className="align-top">{row.invitedByName}</TableCell>
                            <TableCell className="align-top tabular-nums">{row.createdOn}</TableCell>
                            <TableCell className="align-top">
                                <div className="flex justify-end gap-2">
                                    <Button size="sm" onClick={() => onApprove(row.id)} disabled={busyId !== null}>
                                        {busyId === row.id ? (
                                            <Loader2 className="mr-2 size-4 animate-spin" />
                                        ) : (
                                            <Check className="mr-2 size-4" />
                                        )}
                                        Freigeben
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setRejecting(row)} disabled={busyId !== null}>
                                        <X className="mr-2 size-4" />
                                        Ablehnen
                                    </Button>
                                </div>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            {rejecting !== null && (
                <RejectDialog
                    row={rejecting}
                    onClose={(rejected) => {
                        setRejecting(null);
                        if (rejected) {
                            router.refresh();
                        }
                    }}
                />
            )}
        </>
    );
};

export default InvitationReviewTable;
