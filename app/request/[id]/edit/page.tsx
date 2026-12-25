import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import RequestTypeForm from '@/components/request/forms/RequestTypeForm';
import RequestPageShell from '@/components/request/RequestPageShell';
import { getRequest, getRequestAccess } from '@/lib/db/requestActions';
import { formatRequestNumber, isOpenRequestStatus, toRequestStatus, toRequestSubjectKind } from '@/lib/request/constants';
import { listKeyTypeOptions } from '@/lib/request/context';
import { requireRequestViewer } from '@/lib/request/pageAccess';
import { getRequestTypeDefinition } from '@/lib/request/types';
import { EMPTY_RECIPIENT, isRequestType } from '@/lib/request/types/shared';

export default async function EditRequestPage({ params }: { params: Promise<{ id: string }> }): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    const request = await getRequest((await params).id);
    if (request === null || !isRequestType(request.type)) {
        notFound();
    }
    const access = await getRequestAccess(request, viewer);
    const status = toRequestStatus(request.status);
    const canEdit = (access.isHandler && isOpenRequestStatus(status)) || (access.isRequester && status === 'returned');
    if (!access.canView || !canEdit) {
        notFound();
    }
    const definition = getRequestTypeDefinition(request.type);
    const parsed = definition.parse(request.data);
    if (!parsed.ok) {
        notFound();
    }
    const subjectKind = toRequestSubjectKind(request.subjectKind);
    // Contact data of another account stays with the handlers.
    const showRecipient = access.isHandler || subjectKind !== 'user';
    const initial = showRecipient || !('recipient' in parsed.data) ? parsed.data : { ...parsed.data, recipient: EMPTY_RECIPIENT };
    const number = formatRequestNumber(request.requestNumber);

    return (
        <RequestPageShell
            breadcrumbs={[{ title: number, url: `/request/${request.id}` }, { title: 'Bearbeiten' }]}
            title={`${number} bearbeiten`}
            description={`${definition.label} für ${request.subjectName}`}
        >
            <RequestTypeForm
                type={request.type}
                mode={{ requestId: request.id, subjectKind, showRecipient }}
                users={[]}
                keyTypes={await listKeyTypeOptions()}
                initial={initial}
                own={{ recipient: null, transponders: [] }}
            />
        </RequestPageShell>
    );
}
