'use client';

import { useState } from 'react';
import { Ban, Check, CornerUpLeft, Hand, Loader2, Pencil, Send, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import MessageDialog from '@/components/request/MessageDialog';
import { Button } from '@/components/ui/button';
import type { RequestAction } from '@/lib/db/requestActions';
import type { RequestStatus } from '@/lib/request/constants';
import { isOpenRequestStatus } from '@/lib/request/constants';

interface RequestActionBarProps {
    requestId: string;
    status: RequestStatus;
    isRequester: boolean;
    isHandler: boolean;
    isAssignee: boolean;
}

const SUCCESS: Record<RequestAction, string> = {
    take: 'Du bearbeitest jetzt diesen Antrag.',
    return: 'Der Antrag ist zurück bei der antragstellenden Person.',
    resubmit: 'Der Antrag ist erneut eingereicht.',
    withdraw: 'Der Antrag ist zurückgezogen.',
    complete: 'Der Antrag ist erledigt.',
    reject: 'Der Antrag ist abgelehnt.',
};

const RequestActionBar = ({ requestId, status, isRequester, isHandler, isAssignee }: RequestActionBarProps): ReactElement | null => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);
    const isOpen = isOpenRequestStatus(status);

    const run = async (action: RequestAction, message: string | null): Promise<boolean> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            `/api/request/${requestId}/actions`,
            { action, message },
            {
                success: SUCCESS[action],
                error: 'Die Aktion konnte nicht ausgeführt werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            router.refresh();
        }
        return result !== null;
    };

    const handlerActions = isHandler && isOpen;
    const requesterActions = isRequester && isOpen;
    if (!handlerActions && !requesterActions) {
        return null;
    }

    return (
        <div className="flex flex-wrap gap-2">
            {handlerActions && !isAssignee && (
                <Button variant="outline" disabled={isLoading} onClick={() => run('take', null)}>
                    {isLoading ? <Loader2 className="animate-spin" /> : <Hand />} Übernehmen
                </Button>
            )}
            {(handlerActions || (requesterActions && status === 'returned')) && (
                <Button asChild variant="outline">
                    <Link href={`/request/${requestId}/edit`}>
                        <Pencil /> Angaben ändern
                    </Link>
                </Button>
            )}
            {handlerActions && status !== 'returned' && (
                <MessageDialog
                    trigger={
                        <Button variant="outline">
                            <CornerUpLeft /> Rückfrage
                        </Button>
                    }
                    title="Rückfrage an die antragstellende Person"
                    description="Der Antrag geht zurück. Die Person kann ihre Angaben ändern und ihn erneut einreichen."
                    label="Nachricht"
                    confirmLabel="Zurückschicken"
                    required={true}
                    onConfirm={(message) => run('return', message)}
                />
            )}
            {handlerActions && (status === 'submitted' || status === 'in_progress') && (
                <MessageDialog
                    trigger={
                        <Button>
                            <Check /> Erledigt
                        </Button>
                    }
                    title="Antrag erledigen"
                    label="Nachricht an die antragstellende Person"
                    confirmLabel="Erledigt"
                    required={false}
                    onConfirm={(message) => run('complete', message)}
                />
            )}
            {handlerActions && (
                <MessageDialog
                    trigger={
                        <Button variant="destructive">
                            <Ban /> Ablehnen
                        </Button>
                    }
                    title="Antrag ablehnen"
                    description="Offene Genehmigungen werden zurückgenommen."
                    label="Begründung für die antragstellende Person"
                    confirmLabel="Ablehnen"
                    required={true}
                    destructive={true}
                    onConfirm={(message) => run('reject', message)}
                />
            )}
            {requesterActions && status === 'returned' && (
                <MessageDialog
                    trigger={
                        <Button>
                            <Send /> Erneut einreichen
                        </Button>
                    }
                    title="Antrag erneut einreichen"
                    label="Antwort auf die Rückfrage"
                    confirmLabel="Einreichen"
                    required={false}
                    onConfirm={(message) => run('resubmit', message)}
                />
            )}
            {requesterActions && (
                <MessageDialog
                    trigger={
                        <Button variant="outline">
                            <Undo2 /> Zurückziehen
                        </Button>
                    }
                    title="Antrag zurückziehen"
                    description="Der Antrag wird nicht weiter bearbeitet."
                    label="Begründung"
                    confirmLabel="Zurückziehen"
                    required={false}
                    destructive={true}
                    onConfirm={(message) => run('withdraw', message)}
                />
            )}
        </div>
    );
};

export default RequestActionBar;
