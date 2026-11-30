import type { ReactElement } from 'react';
import KeyPageShell from '@/components/key/KeyPageShell';
import SafeCodeFormDialog from '@/components/key/SafeCodeFormDialog';
import SafeCodeTable from '@/components/key/SafeCodeTable';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { listSafeCodeProfileOptions, listSafeCodes } from '@/lib/db/keySafeCodeActions';
import requireKeyPageAccess from '@/lib/key/requireKeyPageAccess';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

export default async function KeySafeCodesPage(): Promise<ReactElement> {
    await requireKeyPageAccess();
    const session = await getUserSession();
    // Only system admins may change entries.
    const canEdit = session !== null && isNotEmptyString(session.id) && isGlobalAdmin(session.id);

    const [safeCodes, profiles] = await Promise.all([listSafeCodes(), canEdit ? listSafeCodeProfileOptions() : Promise.resolve([])]);

    return (
        <KeyPageShell
            breadcrumbs={[{ title: 'Tresorcodes' }]}
            title="Tresorcodes"
            description="Die ersten zwei Ziffern eines Tresorcodes sind die Kennung der Person. Der Rest des Codes wird nicht gespeichert. Deaktivierte Codes behalten ihre Kennung."
            actions={canEdit ? <SafeCodeFormDialog profiles={profiles} /> : undefined}
        >
            <SafeCodeTable safeCodes={safeCodes} profiles={profiles} canEdit={canEdit} />
            {!canEdit && <p className="text-sm text-muted-foreground">Änderungen nimmt eine System-Administrator*in vor.</p>}
        </KeyPageShell>
    );
}
