import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import RequestTypeForm from '@/components/request/forms/RequestTypeForm';
import RequestPageShell from '@/components/request/RequestPageShell';
import { listLinkableUsers } from '@/lib/db/keyActions';
import { getOwnProfileInfo } from '@/lib/db/requestActions';
import { listKeyTypeOptions } from '@/lib/request/context';
import { requireRequestViewer } from '@/lib/request/pageAccess';
import { getRequestTypeDefinition } from '@/lib/request/types';
import { isRequestType } from '@/lib/request/types/shared';

export default async function NewRequestTypePage({ params }: { params: Promise<{ type: string }> }): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    const { type } = await params;
    if (!isRequestType(type)) {
        notFound();
    }
    const definition = getRequestTypeDefinition(type);
    const [users, keyTypes, own] = await Promise.all([listLinkableUsers(), listKeyTypeOptions(), getOwnProfileInfo(viewer.id)]);

    return (
        <RequestPageShell
            breadcrumbs={[{ title: 'Neuer Antrag', url: '/request/new' }, { title: definition.label }]}
            title={`Antrag: ${definition.label}`}
            description={definition.description}
        >
            <RequestTypeForm
                type={type}
                mode={{ requestId: null, subjectKind: 'self', showRecipient: true }}
                users={users.filter((user) => user.id !== viewer.id)}
                keyTypes={keyTypes}
                initial={null}
                own={own}
            />
        </RequestPageShell>
    );
}
