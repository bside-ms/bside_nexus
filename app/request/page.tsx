import { Inbox, PlusCircle, Settings2, Stamp } from 'lucide-react';
import Link from 'next/link';
import type { ReactElement } from 'react';
import RequestPageShell from '@/components/request/RequestPageShell';
import RequestTable from '@/components/request/RequestTable';
import { Button } from '@/components/ui/button';
import { countPendingApprovalsOfUser, listRequestsOfRequester } from '@/lib/db/requestActions';
import { requireRequestViewer } from '@/lib/request/pageAccess';

export default async function MyRequestsPage(): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    const [requests, pendingApprovals] = await Promise.all([listRequestsOfRequester(viewer.id), countPendingApprovalsOfUser(viewer.id)]);

    return (
        <RequestPageShell
            title="Meine Anträge"
            description="Schlüssel, Transponder und mehr beantragen und den Stand verfolgen."
            actions={
                <>
                    {viewer.handlerCategories.length > 0 && (
                        <Button asChild variant="outline">
                            <Link href="/request/inbox">
                                <Inbox /> Bearbeitung
                            </Link>
                        </Button>
                    )}
                    <Button asChild variant="outline">
                        <Link href="/request/approvals">
                            <Stamp /> Genehmigungen{pendingApprovals > 0 ? ` (${pendingApprovals})` : ''}
                        </Link>
                    </Button>
                    {viewer.isSystemAdmin && (
                        <Button asChild variant="outline">
                            <Link href="/request/admin">
                                <Settings2 /> Einstellungen
                            </Link>
                        </Button>
                    )}
                    <Button asChild>
                        <Link href="/request/new">
                            <PlusCircle /> Neuer Antrag
                        </Link>
                    </Button>
                </>
            }
        >
            <RequestTable requests={requests} emptyText="Du hast noch keine Anträge gestellt." />
        </RequestPageShell>
    );
}
