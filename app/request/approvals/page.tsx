import type { ReactElement } from 'react';
import RequestPageShell from '@/components/request/RequestPageShell';
import RequestTable from '@/components/request/RequestTable';
import { listRequestsForApprover } from '@/lib/db/requestActions';
import { requireRequestViewer } from '@/lib/request/pageAccess';

export default async function RequestApprovalsPage(): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    const requests = await listRequestsForApprover(viewer.id);

    return (
        <RequestPageShell
            breadcrumbs={[{ title: 'Genehmigungen' }]}
            title="Genehmigungen"
            description="Anträge, bei denen du als Genehmiger*in eingetragen bist."
        >
            <RequestTable requests={requests} showRequester={true} emptyText="Hier ist nichts für dich." />
        </RequestPageShell>
    );
}
