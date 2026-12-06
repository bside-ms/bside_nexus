import { PlusCircle } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import InvitationTypeTable from '@/components/invitation/InvitationTypeTable';
import NavbarTop from '@/components/sidebar/NavbarTop';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { listInvitationTypes } from '@/lib/db/invitationTypeActions';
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

    const types = await listInvitationTypes();

    return (
        <div>
            <NavbarTop items={breadcrumbs} sidebar={true} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 lg:p-6">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight">Einladungen</h1>
                </div>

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
            </div>
        </div>
    );
}
