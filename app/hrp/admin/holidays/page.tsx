import { inArray } from 'drizzle-orm';
import type { ReactElement } from 'react';
import { HolidayConfigForm } from '@/components/hrp/HolidayConfigForm';
import { UserSelect } from '@/components/hrp/UserSelect';
import NavbarTop from '@/components/sidebar/NavbarTop';
import { db } from '@/db';
import { usersTable } from '@/db/schema';
import getUserSession from '@/lib/auth/getUserSession';
import { getContractsForUser } from '@/lib/db/contractActions';
import { getHolidaysWithConfigs, getManagedContracts } from '@/lib/db/hrpAdminActions';
import { hrpPersonNameSql } from '@/lib/db/personNameActions';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

export default async function Page(props: {
    searchParams: Promise<{ user?: string; year?: string; month?: string }>;
}): Promise<ReactElement> {
    const searchParams = await props.searchParams;
    const session = await getUserSession();
    if (!session || !session.roles?.includes('arbeitszeiterfassung')) {
        return <div>Keine Berechtigung</div>;
    }

    const year = parseInt(searchParams.year || new Date().getFullYear().toString(), 10);
    const month = parseInt(searchParams.month || (new Date().getMonth() + 1).toString(), 10);

    const managedContracts = await getManagedContracts(session.id);
    const managedUserIdsSet = new Set(managedContracts.map((c) => c.userId));
    const users = await db
        .select({ id: usersTable.id, label: hrpPersonNameSql() })
        .from(usersTable)
        .where(inArray(usersTable.id, Array.from(managedUserIdsSet)));

    const userOptions = users.map((u) => ({ id: u.id, label: u.label || u.id }));

    // A preselected person must be managed too.
    const requestedUserId = searchParams.user;
    const selectedUserId =
        isNotEmptyString(requestedUserId) && managedUserIdsSet.has(requestedUserId) ? requestedUserId : userOptions[0]?.id;

    const managedContractIds = new Set(managedContracts.map((c) => c.id));
    const contracts = selectedUserId ? (await getContractsForUser(selectedUserId)).filter((c) => managedContractIds.has(c.contractId)) : [];

    const holidays = selectedUserId
        ? await getHolidaysWithConfigs(
              contracts.map((c) => c.contractId),
              year,
          )
        : [];

    return (
        <div>
            <NavbarTop
                items={[
                    { title: 'Admin', url: '/hrp/admin' },
                    { title: 'Feiertage', active: true },
                ]}
                sidebar={true}
            />
            <div className="p-4 space-y-4">
                <div className="flex gap-4 items-center">
                    <UserSelect users={userOptions} year={year} monthOneBased={month} selectedUserId={selectedUserId || ''} />
                </div>
                {selectedUserId && (
                    <HolidayConfigForm
                        key={selectedUserId}
                        userId={selectedUserId}
                        contracts={contracts}
                        year={year}
                        initialHolidays={holidays}
                    />
                )}
            </div>
        </div>
    );
}
