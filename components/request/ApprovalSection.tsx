'use client';

import { useState } from 'react';
import { Check, Loader2, Stamp, Undo2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import UserCombobox from '@/components/key/UserCombobox';
import MessageDialog from '@/components/request/MessageDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { RequestApprovalView } from '@/lib/db/requestActions';
import type { ApprovalDecision } from '@/lib/request/constants';
import { APPROVAL_DECISION_LABELS } from '@/lib/request/constants';

export interface ApproverListOption {
    id: string;
    label: string;
    memberCount: number;
}

const DECISION_CLASSES: Record<ApprovalDecision, string> = {
    pending: 'border-violet-500 text-violet-700 dark:text-violet-400',
    approved: 'border-emerald-500 text-emerald-700 dark:text-emerald-400',
    rejected: 'border-red-500 text-red-700 dark:text-red-400',
    cancelled: 'text-muted-foreground',
};

const formatDate = (date: Date): string => date.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });

const PICKED = '__users__';

const RequestApprovalDialog = ({
    requestId,
    lists,
    users,
}: {
    requestId: string;
    lists: Array<ApproverListOption>;
    users: Array<LinkableUser>;
}): ReactElement => {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [target, setTarget] = useState('');
    const [picked, setPicked] = useState<Array<string>>([]);
    const [note, setNote] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const canSubmit = target !== '' && (target !== PICKED || picked.length > 0);

    const onSubmit = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            `/api/request/${requestId}/approvals`,
            { listId: target === PICKED ? null : target, userIds: target === PICKED ? picked : [], note },
            { success: 'Die Genehmigung ist angefragt.', error: 'Die Genehmigung konnte nicht angefragt werden.' },
        );
        setIsLoading(false);
        if (result !== null) {
            setOpen(false);
            setTarget('');
            setPicked([]);
            setNote('');
            router.refresh();
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="outline">
                    <Stamp /> Genehmigung anfragen
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Genehmigung anfragen</DialogTitle>
                    <DialogDescription>Alle Eingetragenen bekommen eine Nachricht. Die erste Entscheidung gilt.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="grid gap-1.5">
                        <Label htmlFor="approval-target">Wer entscheidet?</Label>
                        <Select value={target} onValueChange={setTarget}>
                            <SelectTrigger id="approval-target">
                                <SelectValue placeholder="Liste oder Personen wählen" />
                            </SelectTrigger>
                            <SelectContent>
                                {lists.map((list) => (
                                    <SelectItem key={list.id} value={list.id} disabled={list.memberCount === 0}>
                                        {list.label} ({list.memberCount === 0 ? 'niemand eingetragen' : `${list.memberCount} Personen`})
                                    </SelectItem>
                                ))}
                                <SelectItem value={PICKED}>Einzelne Personen …</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {target === PICKED && (
                        <div className="space-y-2">
                            <UserCombobox
                                users={users.filter((user) => !picked.includes(user.id))}
                                value=""
                                noneLabel={null}
                                placeholder="Person hinzufügen"
                                onChange={(userId) => {
                                    if (userId !== '') {
                                        setPicked((current) => [...current, userId]);
                                    }
                                }}
                            />
                            <div className="flex flex-wrap gap-1">
                                {picked.map((userId) => (
                                    <Badge key={userId} variant="secondary" className="gap-1">
                                        {users.find((user) => user.id === userId)?.label ?? userId}
                                        <button
                                            type="button"
                                            aria-label="Entfernen"
                                            onClick={() => setPicked((current) => current.filter((entry) => entry !== userId))}
                                        >
                                            <X className="size-3" />
                                        </button>
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    )}
                    <div className="grid gap-1.5">
                        <Label htmlFor="approval-note">Hinweis für die Genehmigenden (optional)</Label>
                        <Textarea id="approval-note" value={note} onChange={(event) => setNote(event.target.value)} />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => setOpen(false)}>
                        Abbrechen
                    </Button>
                    <Button onClick={onSubmit} disabled={!canSubmit || isLoading}>
                        {isLoading && <Loader2 className="animate-spin" />} Anfragen
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

interface ApprovalSectionProps {
    requestId: string;
    approvals: Array<RequestApprovalView>;
    isHandler: boolean;
    isOpen: boolean;
    lists: Array<ApproverListOption>;
    users: Array<LinkableUser>;
}

const ApprovalSection = ({ requestId, approvals, isHandler, isOpen, lists, users }: ApprovalSectionProps): ReactElement => {
    const router = useRouter();

    const send = async (method: 'POST' | 'DELETE', approvalId: string, body: unknown, success: string): Promise<boolean> => {
        const result = await sendKeyRequest(method, `/api/request/${requestId}/approvals/${approvalId}`, body, {
            success,
            error: 'Das hat nicht geklappt.',
        });
        if (result !== null) {
            router.refresh();
        }
        return result !== null;
    };

    return (
        <div className="space-y-3">
            {approvals.length === 0 && <p className="text-sm text-muted-foreground">Keine Genehmigung nötig.</p>}
            {approvals.map((approval) => (
                <div key={approval.id} className="space-y-2 rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium">
                            {approval.label}
                            {approval.scope !== null && <span className="font-normal text-muted-foreground"> · {approval.scope}</span>}
                        </div>
                        <Badge variant="outline" className={DECISION_CLASSES[approval.decision]}>
                            {APPROVAL_DECISION_LABELS[approval.decision]}
                        </Badge>
                    </div>
                    <p className="text-muted-foreground">
                        Entscheiden können: {approval.approvers.map((user) => user.displayName).join(', ') || 'niemand'}
                        {' · '}
                        {approval.requestedByName === null ? 'automatisch' : `angefragt von ${approval.requestedByName}`} am{' '}
                        {formatDate(approval.requestedAt)}
                    </p>
                    {approval.note !== null && <p className="whitespace-pre-wrap">Hinweis: {approval.note}</p>}
                    {approval.decidedByName !== null && approval.decidedAt !== null && (
                        <p>
                            {APPROVAL_DECISION_LABELS[approval.decision]} von {approval.decidedByName} am {formatDate(approval.decidedAt)}
                            {approval.comment === null ? '' : `: ${approval.comment}`}
                        </p>
                    )}
                    {isOpen && approval.decision === 'pending' && (approval.canDecide || isHandler) && (
                        <div className="flex flex-wrap gap-2 pt-1">
                            {approval.canDecide && (
                                <>
                                    <MessageDialog
                                        trigger={
                                            <Button size="sm">
                                                <Check /> Genehmigen
                                            </Button>
                                        }
                                        title={`Genehmigen: ${approval.label}`}
                                        label="Kommentar"
                                        confirmLabel="Genehmigen"
                                        required={false}
                                        onConfirm={(comment) => send('POST', approval.id, { decision: 'approved', comment }, 'Genehmigt.')}
                                    />
                                    <MessageDialog
                                        trigger={
                                            <Button size="sm" variant="destructive">
                                                <X /> Ablehnen
                                            </Button>
                                        }
                                        title={`Ablehnen: ${approval.label}`}
                                        description="Der Antrag geht zurück an die Bearbeitenden."
                                        label="Begründung"
                                        confirmLabel="Ablehnen"
                                        required={true}
                                        destructive={true}
                                        onConfirm={(comment) => send('POST', approval.id, { decision: 'rejected', comment }, 'Abgelehnt.')}
                                    />
                                </>
                            )}
                            {isHandler && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => send('DELETE', approval.id, undefined, 'Die Genehmigung ist zurückgenommen.')}
                                >
                                    <Undo2 /> Zurücknehmen
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            ))}
            {isHandler && isOpen && <RequestApprovalDialog requestId={requestId} lists={lists} users={users} />}
        </div>
    );
};

export default ApprovalSection;
