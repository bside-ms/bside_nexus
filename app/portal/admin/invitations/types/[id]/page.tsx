import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import InvitationTypeEditor from '@/components/invitation/InvitationTypeEditor';
import NavbarTop from '@/components/sidebar/NavbarTop';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { getInvitationType, listInvitationGroupOptions } from '@/lib/db/invitationTypeActions';
import { getServerSampleValues } from '@/lib/invitation/sampleValues';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

interface PageProps {
    params: Promise<{ id: string }>;
}

// "new" creates a type. any other id edits it.
export default async function InvitationTypePage({ params }: PageProps): Promise<ReactElement> {
    const user = await getUserSession();
    if (user === null || !isNotEmptyString(user.id) || !isGlobalAdmin(user.id)) {
        notFound();
    }

    const { id } = await params;
    const isNew = id === 'new';
    const [type, groups] = await Promise.all([isNew ? Promise.resolve(null) : getInvitationType(id), listInvitationGroupOptions()]);
    if (!isNew && type === null) {
        notFound();
    }

    const title = type === null ? 'Einladungsart anlegen' : type.name;
    const breadcrumbs = [
        { title: 'System', url: '/portal/admin/invitations' },
        { title: 'Einladungen', url: '/portal/admin/invitations' },
        { title, active: true, className: 'block' },
    ];

    return (
        <div>
            <NavbarTop items={breadcrumbs} sidebar={true} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 lg:p-6">
                <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
                <InvitationTypeEditor type={type} groups={groups} sampleValues={getServerSampleValues(user.name)} ownEmail={user.email} />
            </div>
        </div>
    );
}
