import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import InvitationForm from '@/components/invitation/InvitationForm';
import type { MyInvitationRow } from '@/components/invitation/MyInvitationsTable';
import MyInvitationsTable from '@/components/invitation/MyInvitationsTable';
import NavbarTop from '@/components/sidebar/NavbarTop';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import getUserSession from '@/lib/auth/getUserSession';
import { listInvitationsOfInviter, listUsableInvitationTypes } from '@/lib/db/invitationActions';
import { INVITATION_VALIDITY_DAYS } from '@/lib/invitation/constants';
import { requiresReview } from '@/lib/invitation/createInvitation';
import { formatInvitationName } from '@/lib/invitation/mailTemplate';
import { formatInvitationDate } from '@/lib/invitation/sampleValues';
import { toPublicInvitationStatus } from '@/lib/invitation/status';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

const breadcrumbs = [{ title: 'Einladen', active: true, className: 'block' }];

export default async function InvitationsPage(): Promise<ReactElement> {
    const user = await getUserSession();
    if (user === null || !isNotEmptyString(user.id)) {
        notFound();
    }

    const types = await listUsableInvitationTypes(user.id);
    if (types.length === 0) {
        notFound();
    }

    const reviewed = await requiresReview(user.id);

    // Map to public data here. nothing internal reaches the browser.
    const invitations: Array<MyInvitationRow> = (await listInvitationsOfInviter(user.id)).map((invitation) => {
        const status = toPublicInvitationStatus(invitation.status);
        return {
            id: invitation.id,
            name: formatInvitationName(invitation.firstName, invitation.lastName),
            email: invitation.email,
            typeName: invitation.typeName,
            createdOn: formatInvitationDate(invitation.createdAt),
            status,
            expiresOn: status === 'sent' && invitation.expiresAt !== null ? formatInvitationDate(invitation.expiresAt) : null,
        };
    });

    return (
        <div>
            <NavbarTop items={breadcrumbs} sidebar={true} />
            <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 lg:p-6">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight">Einladen</h1>
                    <p className="text-muted-foreground">
                        Die eingeladene Person bekommt eine Mail mit Benutzername und Einmalpasswort. Die Einladung gilt{' '}
                        {INVITATION_VALIDITY_DAYS} Tage.
                    </p>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Neue Einladung</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <InvitationForm
                            types={types.map((type) => ({ id: type.id, name: type.name, description: type.description }))}
                            reviewed={reviewed}
                        />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Meine Einladungen</CardTitle>
                        <CardDescription>Einladungen, die du angelegt hast.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <MyInvitationsTable invitations={invitations} />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
