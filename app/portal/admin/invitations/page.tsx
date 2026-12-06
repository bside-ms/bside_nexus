import { PlusCircle } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import type { InvitationAdminRow } from '@/components/invitation/InvitationAdminTable';
import InvitationAdminTable from '@/components/invitation/InvitationAdminTable';
import type { InvitationReviewRow } from '@/components/invitation/InvitationReviewTable';
import InvitationReviewTable from '@/components/invitation/InvitationReviewTable';
import InvitationSettingsForm from '@/components/invitation/InvitationSettingsForm';
import InvitationTypeTable from '@/components/invitation/InvitationTypeTable';
import NavbarTop from '@/components/sidebar/NavbarTop';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { getReviewGroupId, listAllInvitations } from '@/lib/db/invitationActions';
import { listInvitationGroupOptions, listInvitationTypes } from '@/lib/db/invitationTypeActions';
import { INVITATION_STUCK_AFTER_MS } from '@/lib/invitation/constants';
import { formatInvitationName } from '@/lib/invitation/mailTemplate';
import { formatInvitationDate } from '@/lib/invitation/sampleValues';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

const breadcrumbs = [
    { title: 'System', url: '/portal/admin/invitations' },
    { title: 'Einladungen', active: true, className: 'block' },
];

export default async function InvitationAdminPage(): Promise<ReactElement> {
    const user = await getUserSession();
    if (user === null || !isNotEmptyString(user.id) || !isGlobalAdmin(user.id)) {
        notFound();
    }

    const [types, allInvitations, groups, reviewGroupId] = await Promise.all([
        listInvitationTypes(),
        listAllInvitations(),
        listInvitationGroupOptions(),
        getReviewGroupId(),
    ]);
    const inReview: Array<InvitationReviewRow> = allInvitations
        .filter((invitation) => invitation.status === 'in_review')
        .reverse()
        .map((invitation) => ({
            id: invitation.id,
            name: formatInvitationName(invitation.firstName, invitation.lastName),
            email: invitation.email,
            typeName: invitation.typeName,
            invitedByName: invitation.invitedByName,
            createdOn: formatInvitationDate(invitation.createdAt),
            reinvite: invitation.userId !== null,
        }));
    const now = Date.now();
    const invitations: Array<InvitationAdminRow> = allInvitations.map((invitation) => ({
        id: invitation.id,
        name: formatInvitationName(invitation.firstName, invitation.lastName),
        email: invitation.email,
        typeName: invitation.typeName,
        invitedByName: invitation.invitedByName,
        reviewRequired: invitation.reviewRequired,
        status: invitation.status,
        lastError: invitation.lastError,
        reviewNote: invitation.reviewNote,
        createdOn: formatInvitationDate(invitation.createdAt),
        expiresOn: invitation.expiresAt === null ? null : formatInvitationDate(invitation.expiresAt),
        canRetry:
            invitation.status === 'failed' ||
            ((invitation.status === 'processing' || invitation.status === 'queued') &&
                now - (invitation.updatedAt ?? invitation.createdAt).getTime() > INVITATION_STUCK_AFTER_MS),
    }));

    return (
        <div>
            <NavbarTop items={breadcrumbs} sidebar={true} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 lg:p-6">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight">Einladungen</h1>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Prüfen</CardTitle>
                        <CardDescription>Einladungen von Mitgliedern der Prüfgruppe.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <InvitationReviewTable invitations={inReview} />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                        <div className="space-y-1.5">
                            <CardTitle>Einladungsarten</CardTitle>
                            <CardDescription>
                                Jede Art hat eine eigene Willkommensmail und feste Standardgruppen. Ohne Berechtigungsgruppe können nur
                                System-Admins sie nutzen.
                            </CardDescription>
                        </div>
                        <Button asChild>
                            <Link href="/portal/admin/invitations/types/new">
                                <PlusCircle className="mr-2 size-4" />
                                Einladungsart anlegen
                            </Link>
                        </Button>
                    </CardHeader>
                    <CardContent>
                        <InvitationTypeTable types={types} />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Alle Einladungen</CardTitle>
                        <CardDescription>
                            Fehlgeschlagene oder hängende Einladungen lassen sich mit neuem Einmalpasswort erneut verarbeiten.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <InvitationAdminTable invitations={invitations} />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Einstellungen</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <InvitationSettingsForm groups={groups} reviewGroupId={reviewGroupId} />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
