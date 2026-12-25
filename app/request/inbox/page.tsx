import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import RequestPageShell from '@/components/request/RequestPageShell';
import RequestTable from '@/components/request/RequestTable';
import { Button } from '@/components/ui/button';
import { listRequestsOfCategories } from '@/lib/db/requestActions';
import { REQUEST_CATEGORY_LABELS } from '@/lib/request/constants';
import { requireRequestViewer } from '@/lib/request/pageAccess';

export default async function RequestInboxPage({ searchParams }: { searchParams: Promise<{ alle?: string }> }): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    if (viewer.handlerCategories.length === 0) {
        notFound();
    }
    const showAll = (await searchParams).alle === '1';
    const requests = await listRequestsOfCategories(viewer.handlerCategories, !showAll);

    return (
        <RequestPageShell
            breadcrumbs={[{ title: 'Bearbeitung' }]}
            title="Bearbeitung"
            description={`Anträge für: ${viewer.handlerCategories.map((category) => REQUEST_CATEGORY_LABELS[category]).join(', ')}`}
            actions={
                <Button asChild variant="outline">
                    <Link href={showAll ? '/request/inbox' : '/request/inbox?alle=1'}>
                        {showAll ? 'Nur offene' : 'Auch abgeschlossene'}
                    </Link>
                </Button>
            }
        >
            <RequestTable
                requests={requests}
                showRequester={true}
                showAssignee={true}
                emptyText={showAll ? 'Noch keine Anträge.' : 'Keine offenen Anträge.'}
            />
        </RequestPageShell>
    );
}
