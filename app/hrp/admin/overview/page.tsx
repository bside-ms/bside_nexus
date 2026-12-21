import { and, eq, gte, inArray, isNull, lt } from 'drizzle-orm';
import { AlertCircle, FileCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactElement } from 'react';
import AdminAbsenceDialog from '@/components/hrp/admin/AdminAbsenceDialog';
import AdminDayEditor from '@/components/hrp/admin/AdminDayEditor';
import type { EditableContract } from '@/components/hrp/admin/correctionShared';
import { CORRECTION_MARKER, getAbsenceTypeLabel, toCorrectionData } from '@/components/hrp/admin/correctionShared';
import ReopenPayrollDialog from '@/components/hrp/admin/ReopenPayrollDialog';
import { PayrollHourlyClient } from '@/components/hrp/PayrollHourlyClient';
import { PrintButton } from '@/components/hrp/PrintButton';
import { RecalculatePayrollButton } from '@/components/hrp/RecalculatePayrollButton';
import VacationOverview from '@/components/hrp/VacationOverview';
import NavbarTop from '@/components/sidebar/NavbarTop';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { db } from '@/db';
import type { HrpAbsenceEntry, HrpEventLogEntry, HrpMonthlyPayrollEntry } from '@/db/schema';
import { hrpEventLogTable, usersTable } from '@/db/schema';
import getUserSession from '@/lib/auth/getUserSession';
import { HRP_EMPLOYER_GROUP_IDS } from '@/lib/constants';
import { getContractAtDate, getContractChainIds, getContractsForUser } from '@/lib/db/contractActions';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import {
    canViewPayroll,
    getContractById,
    getCurrentPayrollHourly,
    getForecastAbsences,
    getForecastForContract,
    getManagedContracts,
    getPreviousPayrollHourly,
    getUnbilledHourlyAbsences,
    getUnbilledLogs,
} from '@/lib/db/hrpAdminActions';
import { withAverageHours } from '@/lib/db/hrpAverageHoursActions';
import { hrpPersonNameSql } from '@/lib/db/personNameActions';
import { getContractEditorAccess } from '@/lib/hrp/adminAccess';
import { formatAverageHoursNote } from '@/lib/hrp/averageAbsenceHours';
import type { BalanceSummary } from '@/lib/hrp/balance';
import { calculateBalanceSummary } from '@/lib/hrp/balance';
import type { AbsenceForecast } from '@/lib/hrp/forecast';
import { getForecastWindow } from '@/lib/hrp/forecast';
import type { Entry } from '@/lib/hrp/hrpLogic';
import { computeDayStats, groupEntriesByWorkday, toBerlinDateString, toTimeStr } from '@/lib/hrp/hrpLogic';
import { calculatePeriodTotals } from '@/lib/hrp/period-calculation';

const breadCrumbs = [
    { title: 'Zeiterfassung', url: '/hrp' },
    { title: 'Administration', url: '/hrp/admin' },
    { title: 'Abrechnungsübersicht', active: true },
];

export const metadata: Metadata = {
    description: 'Arbeitszeiterfassung im internen Portal der B-Side',
    robots: 'noindex, nofollow',
};

type PeriodMode = 'calendar' | '23-22' | '15-14';

function cap(s: string): string {
    if (!s) {
        return s;
    }
    return s[0]?.toUpperCase() + s.slice(1);
}

const parseFromObject = (searchParams: Record<string, string | Array<string> | undefined>) => {
    const now = new Date();
    const rawMonth = Array.isArray(searchParams?.month) ? searchParams?.month[0] : searchParams?.month;
    const rawYear = Array.isArray(searchParams?.year) ? searchParams?.year[0] : searchParams?.year;
    const rawUser = Array.isArray(searchParams?.user) ? searchParams?.user[0] : searchParams?.user;
    const rawPeriod = Array.isArray(searchParams?.period) ? searchParams?.period[0] : searchParams?.period;
    const rawContract = Array.isArray(searchParams?.contractId) ? searchParams?.contractId[0] : searchParams?.contractId;

    const year = Number.isFinite(Number(rawYear)) ? Number(rawYear) : now.getFullYear();
    const mCandidate = Number(rawMonth);
    const month = Number.isFinite(mCandidate) && mCandidate >= 1 && mCandidate <= 12 ? mCandidate - 1 : now.getMonth();
    const period: PeriodMode = rawPeriod === '15-14' ? '15-14' : rawPeriod === '23-22' ? '23-22' : 'calendar';

    return { year, month, period, initialUserId: rawUser, contractId: rawContract };
};

const monthLabel = (year: number, monthZeroBased: number) =>
    cap(
        new Date(year, monthZeroBased, 1).toLocaleDateString('de-DE', {
            month: 'long',
            year: 'numeric',
            timeZone: 'Europe/Berlin',
        }),
    );

const altPeriodLabel = (year: number, monthZeroBased: number, period: PeriodMode): string => {
    const prevEdge = new Date(year, monthZeroBased, 0); // last day of the previous month
    const prevY = prevEdge.getFullYear();
    const prevM = prevEdge.getMonth();
    const prevMonthName = cap(new Date(prevY, prevM, 1).toLocaleDateString('de-DE', { month: 'long', timeZone: 'Europe/Berlin' }));
    const currMonthName = cap(
        new Date(year, monthZeroBased, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' }),
    );
    if (period === '15-14') {
        return `15. ${prevMonthName} – 14. ${currMonthName}`;
    }
    return `23. ${prevMonthName} – 22. ${currMonthName}`;
};

const toHHMM = (totalMinutes: number): string => {
    const roundedMinutes = Math.round(totalMinutes);
    const absMinutes = Math.abs(roundedMinutes);
    const h = Math.floor(absMinutes / 60);
    const m = absMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const sumToHHMM = (totalMinutes: number): string => {
    const sign = totalMinutes < 0 ? '-' : totalMinutes > 0 ? '+' : '';
    return `${sign}${toHHMM(totalMinutes)}`;
};

const getUserLabel = (u: { username: string; displayName: string | null }): string => {
    return u.displayName?.trim() || u.username;
};

// People with bookings in the calendar year
const getUsersWithEntriesForYear = async (year: number) => {
    const startOfYear = new Date(year, 0, 1, 0, 0, 0, 0);
    const startOfNextYear = new Date(year + 1, 0, 1, 0, 0, 0, 0);

    const rows = await db
        .select({
            userId: hrpEventLogTable.userId,
            username: usersTable.username,
            displayName: hrpPersonNameSql(),
        })
        .from(hrpEventLogTable)
        .leftJoin(usersTable, eq(usersTable.id, hrpEventLogTable.userId))
        .where(and(gte(hrpEventLogTable.loggedTimestamp, startOfYear), lt(hrpEventLogTable.loggedTimestamp, startOfNextYear)));

    const userMeta = new Map<string, { username: string; displayName: string | null }>();
    for (const r of rows) {
        if (!r.userId) {
            continue;
        }
        userMeta.set(r.userId, { username: r.username ?? r.userId, displayName: r.displayName ?? null });
    }

    const users = Array.from(userMeta.entries()).map(([id, meta]) => ({
        id,
        label: getUserLabel({ username: meta.username, displayName: meta.displayName }),
    }));
    users.sort((a, b) => a.label.localeCompare(b.label, 'de'));
    return users;
};

export default async function Page({
    searchParams,
}: {
    searchParams?: Promise<Record<string, string | Array<string> | undefined>>;
}): Promise<ReactElement> {
    const session = await getUserSession();
    const isAllowed = session?.roles?.includes('arbeitszeiterfassung-admin') ?? false;
    if (session === null || !isAllowed) {
        return (
            <div>
                <NavbarTop items={breadCrumbs} sidebar={true} />
                <div className="p-8">
                    <h1 className="text-2xl font-bold underline">Fehlende Berechtigungen</h1>
                    <p className="mt-4">
                        Du hast nicht die notwendigen Berechtigungen, um auf diese Seite der Arbeitszeiterfassung zuzugreifen.
                    </p>
                    <p className="mt-4">Bitte kontaktiere eine Administrator*in, wenn du dies für einen Fehler hälst.</p>
                </div>
            </div>
        );
    }

    const sp = (await searchParams) ?? {};
    const { year, month, period, initialUserId, contractId: rawContractId } = parseFromObject(sp);

    const managedContracts = await getManagedContracts(session.id);

    if (managedContracts.length === 0) {
        return (
            <div>
                <NavbarTop items={breadCrumbs} sidebar={true} />
                <div className="p-8">
                    <h1 className="text-2xl font-bold underline">Keine verwalteten Verträge</h1>
                    <p className="mt-4">Du verwaltest aktuell keine Gruppen mit aktiven Verträgen in der Arbeitszeiterfassung.</p>
                    <p className="mt-4">Bitte kontaktiere eine Administrator*in, wenn du dies für einen Fehler hälst.</p>
                </div>
            </div>
        );
    }

    const managedUserIdsSet = new Set(managedContracts.map((c) => c.userId));

    const allUserOptions = await getUsersWithEntriesForYear(year);
    const _userIdsWithEntries = new Set(allUserOptions.map((u) => u.id));

    // People with a managed contract but no bookings this year
    const managedUsersWithoutEntries = await db
        .select({
            id: usersTable.id,
            username: usersTable.username,
            displayName: hrpPersonNameSql(),
        })
        .from(usersTable)
        .where(and(inArray(usersTable.id, Array.from(managedUserIdsSet))));

    const userMap = new Map<string, { id: string; label: string }>();

    allUserOptions.forEach((u) => userMap.set(u.id, u));

    managedUsersWithoutEntries.forEach((u) => {
        if (!userMap.has(u.id)) {
            userMap.set(u.id, {
                id: u.id,
                label: getUserLabel({ username: u.username ?? u.id, displayName: u.displayName }),
            });
        }
    });

    const userOptionsYear = Array.from(userMap.values());
    userOptionsYear.sort((a, b) => a.label.localeCompare(b.label, 'de'));

    // Only people with a contract the admin manages
    const finalUserOptions = userOptionsYear.filter((u) => managedUserIdsSet.has(u.id));

    const selectedUserId = initialUserId && finalUserOptions.some((u) => u.id === initialUserId) ? initialUserId : finalUserOptions[0]?.id;

    const allContracts = selectedUserId ? await getContractsForUser(selectedUserId) : [];
    // Only contracts the admin manages
    const managedContractIdsForSelectedUser = new Set(managedContracts.filter((c) => c.userId === selectedUserId).map((c) => c.id));
    const contracts = allContracts.filter((c) => managedContractIdsForSelectedUser.has(c.contractId));

    let defaultContractId = contracts[0]?.contractId;
    if (selectedUserId) {
        const startOfMonth = new Date(year, month, 1);
        const activeContract = await getContractAtDate(selectedUserId, startOfMonth);
        if (activeContract && contracts.some((c) => c.contractId === activeContract.contractId)) {
            defaultContractId = activeContract.contractId;
        }
    }

    let selectedContractId = defaultContractId;
    if (rawContractId && rawContractId !== defaultContractId) {
        const contractInUrl = contracts.find((c) => c.contractId === rawContractId);
        if (contractInUrl) {
            const firstDayOfMonth = new Date(year, month, 1);
            const lastDayOfMonth = new Date(year, month + 1, 0);

            const contractValidFrom = new Date(contractInUrl.validFrom);
            const contractValidTo = contractInUrl.validTo ? new Date(contractInUrl.validTo) : null;

            if (contractValidFrom <= lastDayOfMonth && (!contractValidTo || contractValidTo >= firstDayOfMonth)) {
                selectedContractId = rawContractId;
            } else {
                selectedContractId = defaultContractId;
            }
        }
    }

    const selectedContract = contracts.find((c) => c.contractId === selectedContractId);

    // Contracts the admin may correct
    const contractAccess = await Promise.all(
        contracts.map(async (c) => ((await getContractEditorAccess(c.contractId)) === null ? null : c)),
    );
    const editableContracts: Array<EditableContract> = contractAccess
        .filter((c) => c !== null)
        .map((c) => ({
            id: c.contractId,
            label: `${c.groupName} (${c.type === 'fixed_salary' ? 'Fest' : 'Stunden'}, ab ${c.validFrom.toLocaleDateString('de-DE')})`,
            validFrom: toBerlinDateString(c.validFrom),
            validTo: c.validTo === null ? null : toBerlinDateString(c.validTo),
        }));
    const canCorrect = editableContracts.length > 0;
    const correctionDefaultContractId = editableContracts.some((c) => c.id === selectedContractId) ? (selectedContractId ?? null) : null;

    const todayBerlin = toBerlinDateString(new Date());
    const firstOfSelectedMonth = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const absenceInitialDate = todayBerlin.startsWith(firstOfSelectedMonth.slice(0, 7)) ? todayBerlin : firstOfSelectedMonth;

    const showPayroll = await canViewPayroll();
    const showPayrollHourly = showPayroll && selectedContract?.type === 'hourly';

    // Unbilled hours for the payroll block
    let unbilledLogs: Array<HrpEventLogEntry> = [];
    let unbilledAbsences: Array<HrpAbsenceEntry> = [];
    let previousPayroll: HrpMonthlyPayrollEntry | null = null;
    let currentPayroll: HrpMonthlyPayrollEntry | null = null;
    let forecast: string | undefined = undefined;
    let usesForecastPlanning = false;
    let absenceForecast: AbsenceForecast | undefined = undefined;
    const absenceHoursNotes: Record<string, string> = {};

    const contextWindowStart = new Date();
    contextWindowStart.setDate(contextWindowStart.getDate() - 70);

    if (selectedUserId && selectedContractId && showPayrollHourly) {
        const edge = new Date(year, month, 23, 0, 0, 0, 0); // end of the period (22nd, 23:59:59)
        // No lower limit for the current contract, so nothing unbilled is missed.
        unbilledLogs = await getUnbilledLogs(selectedUserId, selectedContractId, edge, contextWindowStart);
        unbilledAbsences = await getUnbilledHourlyAbsences(selectedContractId, edge);
        previousPayroll = await getPreviousPayrollHourly(selectedContractId, year, month);
        currentPayroll = await getCurrentPayrollHourly(selectedContractId, year, month);
        const forecastEntry = await getForecastForContract(selectedContractId, year, month);
        forecast = forecastEntry?.forecastedHours ?? undefined;
        const payrollContract = await getContractById(selectedContractId);
        usesForecastPlanning = payrollContract?.employerGroupId === HRP_EMPLOYER_GROUP_IDS.gastro;

        // Hourly Café contracts bill absences at the current average.
        if (payrollContract) {
            const averaged = await withAverageHours(payrollContract, unbilledAbsences);
            unbilledAbsences = averaged.map(({ absence }) => absence);
            for (const { absence, average } of averaged) {
                if (average !== null) {
                    absenceHoursNotes[absence.date] = formatAverageHoursNote(
                        getAbsenceTypeLabel(absence.type),
                        absence.hoursValue,
                        average,
                    );
                }
            }

            // Vacation to the month end is paid as a second forecast.
            const forecastWindow = getForecastWindow(year, month);
            const forecastAbsences = await getForecastAbsences(selectedContractId, forecastWindow.from, forecastWindow.to);
            const forecastHours = (await withAverageHours(payrollContract, forecastAbsences)).reduce(
                (sum, { absence }) => sum + Number(absence.hoursValue),
                0,
            );
            absenceForecast = { hours: Math.round(forecastHours * 100) / 100, days: forecastAbsences.length, window: forecastWindow.label };
        }
    }

    // Billed bookings too, as context for grouping the workdays.
    let contextLogs: Array<HrpEventLogEntry> = [];
    if (selectedUserId && selectedContractId && showPayrollHourly) {
        // Older contract versions included.
        const contractChainIds = await getContractChainIds(selectedContractId);
        contextLogs = await db
            .select()
            .from(hrpEventLogTable)
            .where(
                and(
                    eq(hrpEventLogTable.userId, selectedUserId),
                    inArray(hrpEventLogTable.contractId, contractChainIds),
                    gte(hrpEventLogTable.loggedTimestamp, contextWindowStart),
                    isNull(hrpEventLogTable.deletedAt),
                ),
            )
            .orderBy(hrpEventLogTable.loggedTimestamp);
    }

    const unbilledByDay =
        selectedUserId && selectedContractId && showPayrollHourly
            ? groupEntriesByWorkday([
                  ...contextLogs,
                  ...unbilledAbsences.map((a) => ({ entryType: 'absence', loggedTimestamp: a.date, absence: a })),
              ])
            : {};

    // Only days with unbilled bookings or absences
    const filteredUnbilledByDay: Record<string, Array<Entry>> = {};
    const unbilledSet = new Set(unbilledLogs.map((l) => l.id));
    const unbilledAbsenceSet = new Set(unbilledAbsences.map((a) => a.id));
    Object.entries(unbilledByDay).forEach(([dateStr, entries]) => {
        if (
            entries.some((e: Entry) => {
                const id = (e as HrpEventLogEntry).id || e.id;
                const isUnbilledLog = id && unbilledSet.has(id);
                const isUnbilledAbsence = e.entryType === 'absence' && e.absence && unbilledAbsenceSet.has(e.absence.id);
                return isUnbilledLog || isUnbilledAbsence;
            })
        ) {
            filteredUnbilledByDay[dateStr] = entries;
        }
    });

    const { totals, dayStats, dayRefs } = selectedUserId
        ? await calculatePeriodTotals(selectedUserId, year, month, period)
        : { totals: { gross: 0, breakActual: 0, breakAdjusted: 0, net: 0, target: 0, balance: 0 }, dayStats: [], dayRefs: [] };

    const prevEdge = new Date(year, month, 0);
    const prevYear = prevEdge.getFullYear();
    const prevMonth = prevEdge.getMonth();

    const balanceCurrentMonth = totals.balance / 60;
    const balanceSummary = selectedUserId
        ? await calculateBalanceSummary(selectedUserId, year, month + 1, balanceCurrentMonth)
        : ({} as BalanceSummary);

    const anzeigeSelectedContract = balanceSummary.contract ?? selectedContract;

    const now = new Date();

    let vacationViewDate = new Date();
    vacationViewDate.setHours(0, 0, 0, 0);
    const lastDayOfSelectedMonth = new Date(year, month + 1, 0);
    lastDayOfSelectedMonth.setHours(0, 0, 0, 0);
    if (lastDayOfSelectedMonth < vacationViewDate) {
        vacationViewDate = lastDayOfSelectedMonth;
    }

    // Same width for all times, a bit wider on large screens
    const timeToken = 'inline-flex font-medium items-center justify-center w-[5ch] sm:w-[5.5ch] lg:w-[6ch]';

    const unbilledDayStats = Object.entries(filteredUnbilledByDay)
        .map(([dateStr, entries]) => {
            const stats = computeDayStats(entries);
            return {
                dateStr,
                netMinutes: stats.netMinutes,
                issues: stats.issues.filter((issue) => !issue.includes('vor Mitternacht') && !issue.includes('nach Mitternacht')),
                entryIds: entries.filter((e) => e.entryType !== 'absence').map((e) => e.id!),
                absenceIds: entries.filter((e) => e.entryType === 'absence' && e.absence).map((e) => e.absence!.id),
                absenceNote: absenceHoursNotes[dateStr],
            };
        })
        .sort((a, b) => a.dateStr.localeCompare(b.dateStr));

    const selectedUserLabel = userOptionsYear.find((u) => u.id === selectedUserId)?.label ?? 'Unbekannt';

    const reopenPayroll =
        currentPayroll !== null && isGlobalAdmin(session.id)
            ? {
                  payrollId: currentPayroll.id,
                  monthLabel: new Date(currentPayroll.year, currentPayroll.month, 1).toLocaleDateString('de-DE', {
                      month: 'long',
                      year: 'numeric',
                  }),
                  finalizedAtLabel:
                      currentPayroll.finalizedAt?.toLocaleString('de-DE', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: 'Europe/Berlin',
                      }) ?? 'unbekannt',
                  finalPayoutHours: currentPayroll.finalPayoutHours ?? '0.00',
              }
            : null;

    const monthOptions = Array.from({ length: 12 }, (_, i) => {
        const label = new Date(year, i, 1).toLocaleDateString('de-DE', { month: 'long' });
        return { value: i + 1, label: cap(label) };
    });

    const currentYear = new Date().getFullYear();
    const yearOptions = Array.from({ length: 4 }, (_, i) => currentYear - i);

    const info = {
        daysUnder30: [] as Array<number>,
        daysUnder45: [] as Array<number>,
        daysUnmatchedSessions: [] as Array<number>,
        daysUnmatchedBreaks: [] as Array<number>,
        daysNoBookings: [] as Array<number>,
    };
    dayStats.forEach((s, idx) => {
        const d = idx + 1;
        if (s.breakWarning === 'under30') {
            info.daysUnder30.push(d);
        }
        if (s.breakWarning === 'under45') {
            info.daysUnder45.push(d);
        }
        if (s.issues.some((x: string) => x.includes('Fehlendes Start/Stop') || x.includes('Start/Stop-Reihenfolge'))) {
            info.daysUnmatchedSessions.push(d);
        }
        if (s.issues.some((x: string) => x.includes('Unvollständige Pause') || x.includes('Pausen-Reihenfolge'))) {
            info.daysUnmatchedBreaks.push(d);
        }
        if (s.issues.includes('Keine Buchungen') && s.absences.length === 0) {
            info.daysNoBookings.push(d);
        }
    });

    const infoBits: Array<string> = [];
    if (info.daysUnmatchedSessions.length > 0) {
        infoBits.push(`Fehlende/inkorrekte Start/Stop: Tage ${info.daysUnmatchedSessions.join(', ')}`);
    }
    if (info.daysUnmatchedBreaks.length > 0) {
        infoBits.push(`Unvollständige/inkorrekte Pausen: Tage ${info.daysUnmatchedBreaks.join(', ')}`);
    }
    if (info.daysUnder30.length > 0) {
        infoBits.push(`Pausen < 30 Min bei > 6h: Tage ${info.daysUnder30.join(', ')}`);
    }
    if (info.daysUnder45.length > 0) {
        infoBits.push(`Pausen < 45 Min bei > 9h: Tage ${info.daysUnder45.join(', ')}`);
    }
    if (info.daysNoBookings.length > 0) {
        infoBits.push(`Keine Buchungen: ${info.daysNoBookings.length} Tage`);
    }

    // Admin name for the print header
    const adminUserRow = await db
        .select({ username: usersTable.username, displayName: hrpPersonNameSql() })
        .from(usersTable)
        .where(eq(usersTable.id, session.id))
        .limit(1);

    const adminLabel = getUserLabel({
        username: adminUserRow[0]?.username ?? 'Admin',
        displayName: adminUserRow[0]?.displayName ?? null,
    });

    const formattedDate = new Intl.DateTimeFormat('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(now);

    const pdfFilename = `Arbeitszeit_Admin_${selectedUserLabel}_${now.toISOString().split('T')[0]}`;

    return (
        <div className="w-full overflow-x-hidden">
            <NavbarTop items={breadCrumbs} sidebar={true} className="print:hidden" />

            <div className="max-w-7xl p-4 sm:p-6 print:p-8 w-full space-y-4">
                {/* Only in print */}
                <div className="hidden print:block text-[11pt] text-muted-foreground border-b-2 pb-2 mb-8">
                    <div className="flex justify-between">
                        <span>Erstellt am: {formattedDate}</span>
                        <span>
                            Erstellt von: {adminLabel} (Admin) für {selectedUserLabel}
                        </span>
                    </div>
                </div>

                <div className="space-y-4 break-after-avoid">
                    <div className="flex flex-col break-words">
                        <h1 className="text-2xl sm:text-3xl font-bold leading-tight print:text-[18pt]">
                            Arbeitszeiterfassung: {selectedUserLabel}
                        </h1>
                        <div className="text-sm sm:text-base md:text-lg text-muted-foreground print:text-[14pt] print:text-foreground">
                            {period === 'calendar' ? monthLabel(year, month) : altPeriodLabel(year, month, period)}
                        </div>
                    </div>

                    {/* Summary above the table, only in print */}
                    <div className="hidden print:grid grid-cols-1 md:grid-cols-2 gap-4 mt-8 w-full print:mb-8">
                        {anzeigeSelectedContract?.type === 'fixed_salary' && balanceSummary.contract && (
                            <div className="rounded border bg-card p-6 text-card-foreground shadow-sm break-inside-avoid w-full">
                                <h2 className="text-[14pt] font-semibold mb-4 border-b-2 pb-2">Arbeitszeit & Saldo</h2>
                                <div className="space-y-3 text-[11pt] break-inside-avoid">
                                    <div className="flex justify-between border-b pb-1 text-muted-foreground print:text-foreground">
                                        <span>Wöchentliche Arbeitszeit:</span>
                                        <span className="font-medium text-foreground">
                                            {anzeigeSelectedContract.weeklyHours?.toFixed(2)} h
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-b pb-1 text-muted-foreground print:text-foreground">
                                        <span>GLZ-Übertrag aus Vormonat:</span>
                                        <span className="font-medium text-foreground">
                                            {balanceSummary.balanceAtStartOfMonthCapped?.toFixed(2)} h
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-b pb-1 text-muted-foreground print:text-foreground">
                                        <span>GLZ-Saldo aktueller Zeitraum:</span>
                                        <span className="font-medium text-foreground">
                                            {balanceSummary.balanceCurrentMonth >= 0 ? '+' : ''}
                                            {balanceSummary.balanceCurrentMonth?.toFixed(2)} h
                                        </span>
                                    </div>
                                    {balanceSummary.cappedHoursThisMonth > 0 && (
                                        <div className="flex justify-between border-b pb-1 text-muted-foreground print:text-foreground text-red-600">
                                            <span>Gekappte Stunden (diesen Monat):</span>
                                            <span className="font-medium">(-{balanceSummary.cappedHoursThisMonth.toFixed(2)} h)</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between pt-1 font-bold text-[12pt] border-t-2 border-zinc-300 mt-1">
                                        <span>GLZ-Saldo (total):</span>
                                        <span>{balanceSummary.finalBalanceCapped?.toFixed(2)} h</span>
                                    </div>
                                    {selectedContractId && selectedUserId && (
                                        <div className="pt-2">
                                            <RecalculatePayrollButton selectedUserId={selectedUserId} year={year} month={month} />
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        <VacationOverview
                            showDatePicker={false}
                            initialDate={vacationViewDate}
                            userId={selectedUserId}
                            employerGroupId={selectedContract?.employerGroupId}
                        />
                    </div>

                    <form className="flex flex-wrap items-end gap-3 print:hidden" method="get">
                        <div className="flex flex-col gap-1 w-full sm:w-auto min-w-0">
                            <label className="text-xs font-medium text-muted-foreground" htmlFor="user-select">
                                Mitarbeiter
                            </label>
                            <select
                                id="user-select"
                                name="user"
                                defaultValue={selectedUserId ?? ''}
                                className="w-full sm:min-w-[12rem] rounded border bg-background px-3 py-2 text-sm appearance-none"
                            >
                                {userOptionsYear.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {u.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {new Set(contracts.map((c) => c.groupName)).size > 1 && (
                            <div className="flex flex-col gap-1 w-full sm:w-auto min-w-0">
                                <label className="text-xs font-medium text-muted-foreground" htmlFor="contract-select">
                                    Vertrag
                                </label>
                                <select
                                    id="contract-select"
                                    name="contractId"
                                    defaultValue={selectedContractId ?? ''}
                                    className="w-full sm:min-w-[12rem] rounded border bg-background px-3 py-2 text-sm appearance-none"
                                >
                                    {contracts.map((c) => (
                                        <option key={c.contractId} value={c.contractId}>
                                            {c.groupName} ({c.type === 'fixed_salary' ? 'Fest' : 'Stunden'})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="flex flex-col gap-1 w-full sm:w-auto min-w-0">
                            <label className="text-xs font-medium text-muted-foreground" htmlFor="month-select">
                                Monat
                            </label>
                            <select
                                id="month-select"
                                name="month"
                                defaultValue={month + 1}
                                className="w-full sm:min-w-[10rem] rounded border bg-background px-3 py-2 text-sm appearance-none"
                            >
                                {monthOptions.map((m) => (
                                    <option key={m.value} value={m.value}>
                                        {m.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-col gap-1 w-full sm:w-auto min-w-0">
                            <label className="text-xs font-medium text-muted-foreground" htmlFor="year-select">
                                Jahr
                            </label>
                            <select
                                id="year-select"
                                name="year"
                                defaultValue={year}
                                className="w-full sm:min-w-[6rem] rounded border bg-background px-3 py-2 text-sm appearance-none"
                            >
                                {yearOptions.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-col gap-1 w-full sm:w-auto min-w-0">
                            <label className="text-xs font-medium text-muted-foreground" htmlFor="period-select">
                                Ansicht
                            </label>
                            <select
                                id="period-select"
                                name="period"
                                defaultValue={period}
                                className="w-full sm:min-w-[12rem] rounded border bg-background px-3 py-2 text-sm appearance-none"
                            >
                                <option value="calendar">Kalendermonat</option>
                                <option value="23-22">Abrechnungszeitraum Cafe</option>
                                <option value="15-14">Abrechnungszeitraum KV</option>
                            </select>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0">
                            <button
                                type="submit"
                                className="flex-1 sm:flex-none rounded border bg-secondary px-4 py-2 text-sm font-medium hover:bg-secondary/80"
                            >
                                Anzeigen
                            </button>
                            <PrintButton filename={pdfFilename} />
                        </div>
                    </form>

                    {canCorrect && (
                        <div className="flex flex-wrap items-center gap-3 print:hidden">
                            <AdminAbsenceDialog
                                contracts={editableContracts}
                                defaultContractId={correctionDefaultContractId}
                                initialDate={absenceInitialDate}
                            />
                            <span className="text-xs text-muted-foreground">
                                Buchungen eines Tages korrigierst du über das Stift-Symbol in der Tabelle (nur in der Desktop-Ansicht).
                            </span>
                        </div>
                    )}

                    {currentPayroll && (
                        <div className="mt-4 print:hidden">
                            <Alert variant="default" className="bg-amber-50 border-amber-200">
                                <AlertCircle className="h-4 w-4 text-amber-600" />
                                <AlertTitle className="text-amber-800 font-semibold">Monat bereits abgerechnet</AlertTitle>
                                <AlertDescription className="text-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <span>
                                        Für diesen Mitarbeiter wurde im gewählten Monat bereits eine Abrechnung am{' '}
                                        {currentPayroll.finalizedAt?.toLocaleDateString('de-DE')} durchgeführt.
                                    </span>
                                    <div className="flex flex-wrap gap-2">
                                        {reopenPayroll !== null && (
                                            <ReopenPayrollDialog personName={selectedUserLabel} {...reopenPayroll} />
                                        )}
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="bg-white border-amber-300 hover:bg-amber-100"
                                        >
                                            <Link href="/hrp/admin/payroll" className="flex items-center gap-2">
                                                <FileCheck className="h-4 w-4" />
                                                Zu den Abrechnungen
                                            </Link>
                                        </Button>
                                    </div>
                                </AlertDescription>
                            </Alert>
                        </div>
                    )}
                </div>

                {/* Not on small screens, but in print */}
                <div
                    className="hidden lg:block print:block w-full overflow-x-auto border rounded-md shadow-sm bg-card print:shadow-none print:border-none print:pt-12"
                    style={{ breakBefore: 'page' }}
                >
                    <style>{`@media print { @page { size: portrait; margin: 1cm; } .print-break-before { break-before: page; } }`}</style>
                    {/* Print header of the table page */}
                    <div className="hidden print:block text-[11pt] text-muted-foreground border-b-2 pb-2 mb-8">
                        <div className="flex justify-between font-bold">
                            <span>
                                Arbeitszeitnachweis: {selectedUserLabel} (
                                {period === 'calendar' ? monthLabel(year, month) : altPeriodLabel(year, month, period)})
                            </span>
                        </div>
                        <div className="flex justify-between mt-1">
                            <span>Erstellt am: {formattedDate}</span>
                            <span>
                                Erstellt von: {adminLabel} (Admin) für {selectedUserLabel}
                            </span>
                        </div>
                    </div>
                    <table className="w-full table-fixed border-collapse text-[10px] sm:text-xs lg:text-sm min-w-[800px] lg:min-w-full print:min-w-full print:text-[10pt]">
                        <thead>
                            <tr className="bg-muted/50">
                                <th className="border px-1 py-1.5 text-center font-semibold w-[80px] sm:w-[10%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Tag
                                </th>
                                <th className="border px-1 py-1.5 text-center font-semibold w-[70px] sm:w-[12%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Start
                                </th>
                                <th className="border px-1 py-1.5 text-center font-semibold w-[110px] sm:w-[15%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Pausen
                                </th>
                                <th className="border px-1 py-1.5 text-center font-semibold w-[70px] sm:w-[12%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Stop
                                </th>
                                <th className="border px-1 py-1.5 text-center font-semibold w-[60px] sm:w-[8%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Dauer
                                </th>
                                <th className="border px-1 py-1.5 text-center font-semibold w-[70px] sm:w-[12%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Pausen Σ
                                </th>
                                <th className="border px-1 py-1.5 text-center font-semibold w-[60px] sm:w-[8%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Netto
                                </th>
                                {selectedContract?.type === 'fixed_salary' && (
                                    <>
                                        <th className="border px-1 py-1.5 text-center font-semibold w-[60px] sm:w-[8%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                            Soll
                                        </th>
                                        <th className="border px-1 py-1.5 text-center font-semibold w-[60px] sm:w-[8%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                            Saldo
                                        </th>
                                    </>
                                )}
                                <th className="border px-1 py-1.5 text-left font-semibold w-[150px] sm:w-[20%] print:py-2 print:border-b-2 print:bg-zinc-100">
                                    Hinweise
                                </th>
                                {canCorrect && (
                                    <th className="border px-1 py-1.5 text-center font-semibold w-[48px] print:hidden">
                                        <span className="sr-only">Korrektur</span>
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {dayStats.map((s, idx) => {
                                const dayNumber = ((): number => {
                                    if (period === 'calendar') {
                                        return idx + 1;
                                    }
                                    if (period === '23-22') {
                                        // 23rd to the end of the previous month, then 1st to 22nd
                                        const daysInPrev = new Date(year, month, 0).getDate();
                                        return idx < daysInPrev - 22 ? 23 + idx : idx - (daysInPrev - 22) + 1;
                                    }
                                    if (period === '15-14') {
                                        // 15th to the end of the previous month, then 1st to 14th
                                        const daysInPrev = new Date(year, month, 0).getDate();
                                        return idx < daysInPrev - 14 ? 15 + idx : idx - (daysInPrev - 14) + 1;
                                    }
                                    return idx + 1;
                                })();

                                const hasBookingErrors = s.issues.some(
                                    (x) =>
                                        x.includes('Fehlendes Start/Stop') ||
                                        x.includes('Start/Stop-Reihenfolge') ||
                                        x.includes('Unvollständige Pause') ||
                                        x.includes('Pausen-Reihenfolge'),
                                );

                                const noBookings = s.totalEntries === 0 && s.absences.length === 0;

                                const rowClass = hasBookingErrors ? 'bg-red-50' : noBookings ? 'bg-zinc-50 text-zinc-400' : '';

                                const pauseWarnText =
                                    s.breakWarning === 'under45'
                                        ? '< 45 Min (>9h)'
                                        : s.breakWarning === 'under30'
                                          ? '< 30 Min (>6h)'
                                          : null;

                                const hints: Array<{ text: string; className: string }> = [];
                                if (pauseWarnText) {
                                    hints.push({ text: pauseWarnText, className: 'text-red-600' });
                                }

                                for (const a of s.absences) {
                                    const typeLabel =
                                        a.absence?.type === 'vacation'
                                            ? 'Urlaub'
                                            : a.absence?.type === 'sick'
                                              ? 'Krankheit'
                                              : a.absence?.type === 'sick_with'
                                                ? 'Krankheit (mit Attest)'
                                                : a.absence?.type === 'holiday'
                                                  ? 'Feiertag'
                                                  : a.absence?.type === 'compensatory_day'
                                                    ? 'Ausgleichtag'
                                                    : a.absence?.type;
                                    hints.push({
                                        // Visible, but without hours until the day counts
                                        text: s.absencesPending ? `${typeLabel}` : `${typeLabel} (${a.absence?.hoursValue}h)`,
                                        className: 'font-semibold text-blue-600',
                                    });
                                }

                                if (s.entries.some((e) => e.comment?.includes(CORRECTION_MARKER) ?? false)) {
                                    hints.push({ text: 'Admin-Korrektur', className: 'text-amber-700' });
                                }

                                for (const issue of s.issues) {
                                    if (issue === 'Keine Buchungen') {
                                        continue;
                                    }
                                    hints.push({ text: issue, className: '' });
                                }

                                const ref = dayRefs[idx];
                                if (!ref) {
                                    return null;
                                }

                                const dYear = ref.source === 'curr' ? year : prevYear;
                                const dMonth = ref.source === 'curr' ? month : prevMonth;

                                const weekday = new Date(dYear, dMonth, dayNumber).toLocaleDateString('de-DE', {
                                    weekday: 'short',
                                    timeZone: 'Europe/Berlin',
                                });

                                return (
                                    <tr key={idx} className={`${rowClass} print:bg-transparent print:border-b`}>
                                        <td className="border px-2 py-1 text-center whitespace-nowrap print:py-2">
                                            {weekday} {dayNumber}
                                        </td>

                                        <td className="border px-2 py-1 text-center print:py-2">
                                            {s.starts.length > 0 ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    {s.starts.map((t: Date, i2: number) => (
                                                        <span key={i2} className={timeToken}>
                                                            {toTimeStr(t)}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </td>

                                        <td className="border px-2 py-1 text-center print:py-2">
                                            {s.breakPairs.length > 0 ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    {s.breakPairs.map((p, i3) => (
                                                        <span
                                                            key={`bp-${i3}`}
                                                            className="inline-flex items-center gap-1 text-[10px] sm:text-xs print:text-[10pt]"
                                                        >
                                                            <span className={timeToken}>{toTimeStr(p.from)}</span>
                                                            <span>–</span>
                                                            <span className={timeToken}>{toTimeStr(p.to)}</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </td>

                                        <td className="border px-2 py-1 text-center print:py-2">
                                            {s.stops.length > 0 ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    {s.stops.map((t: Date, i4: number) => (
                                                        <span key={i4} className={timeToken}>
                                                            {toTimeStr(t)}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </td>

                                        <td className="border px-2 py-1 text-center print:py-2">
                                            {s.sessionMinutes > 0 ? <span className="font-medium">{toHHMM(s.sessionMinutes)}</span> : null}
                                        </td>

                                        <td className="border px-2 py-1 text-center print:py-2">
                                            {s.adjustedBreakMinutes > 0 || s.actualBreakMinutes > 0 ? (
                                                <span
                                                    className="font-medium"
                                                    title={
                                                        s.requiredBreakMinutes > s.actualBreakMinutes
                                                            ? 'Gesetzliche Mindestpause angewendet'
                                                            : 'Gebuchte Pause = angerechnete Pause'
                                                    }
                                                >
                                                    {toHHMM(s.adjustedBreakMinutes)}
                                                    {s.actualBreakMinutes !== s.adjustedBreakMinutes && (
                                                        <span className="text-muted-foreground text-[10px] block print:text-[9pt] print:text-foreground">
                                                            ({toHHMM(s.actualBreakMinutes)})
                                                        </span>
                                                    )}
                                                </span>
                                            ) : null}
                                        </td>

                                        <td className="border px-2 py-1 text-center print:py-2">
                                            {s.netMinutes > 0 ? <span className="font-medium">{toHHMM(s.netMinutes)}</span> : null}
                                        </td>

                                        {selectedContract?.type === 'fixed_salary' && (
                                            <>
                                                <td className="border px-2 py-1 text-center print:py-2">
                                                    {s.targetMinutes > 0 ? (
                                                        <span className="text-muted-foreground print:text-foreground">
                                                            {toHHMM(s.targetMinutes)}
                                                        </span>
                                                    ) : null}
                                                </td>

                                                <td className="border px-2 py-1 text-center print:py-2">
                                                    {s.balanceMinutes !== 0 ? (
                                                        <span className="font-medium">{sumToHHMM(s.balanceMinutes)}</span>
                                                    ) : null}
                                                </td>
                                            </>
                                        )}

                                        <td className="border px-2 py-1 text-left overflow-hidden text-ellipsis print:py-2">
                                            {hints.length > 0 ? (
                                                <div className="flex flex-col gap-0.5">
                                                    {hints.map((h: { text: string; className: string }, i5: number) => (
                                                        <span
                                                            key={i5}
                                                            className={`text-[10px] leading-tight print:text-[9pt] ${h.className}`}
                                                        >
                                                            {h.text}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </td>

                                        {canCorrect && (
                                            <td className="border px-1 py-1 text-center print:hidden">
                                                <AdminDayEditor
                                                    day={`${dYear}-${String(dMonth + 1).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`}
                                                    dayLabel={new Date(dYear, dMonth, dayNumber).toLocaleDateString('de-DE', {
                                                        weekday: 'short',
                                                        day: '2-digit',
                                                        month: '2-digit',
                                                        year: 'numeric',
                                                    })}
                                                    entries={toCorrectionData(s.entries).bookings}
                                                    absences={toCorrectionData(s.entries).absences}
                                                    contracts={editableContracts}
                                                    defaultContractId={correctionDefaultContractId}
                                                />
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr className="font-bold bg-muted/30 print:bg-zinc-100 print:border-t-2">
                                <td className="border px-1 py-1.5 text-center print:py-3">Summe</td>
                                <td className="border px-1 py-1.5 print:py-3" />
                                <td className="border px-1 py-1.5 print:py-3" />
                                <td className="border px-1 py-1.5 print:py-3" />
                                <td className="border px-1 py-1.5 text-center print:py-3">{toHHMM(totals.gross)}</td>
                                <td className="border px-1 py-1.5 text-center print:py-3">
                                    {toHHMM(totals.breakAdjusted)}
                                    {totals.breakActual !== totals.breakAdjusted && (
                                        <span className="text-muted-foreground text-[10px] block font-normal print:text-[9pt] print:text-foreground">
                                            ({toHHMM(totals.breakActual)})
                                        </span>
                                    )}
                                </td>
                                <td className="border px-1 py-1.5 text-center print:py-3">{toHHMM(totals.net)}</td>
                                {selectedContract?.type === 'fixed_salary' && (
                                    <>
                                        <td className="border px-1 py-1.5 text-center print:py-3">{toHHMM(totals.target)}</td>
                                        <td className="border px-1 py-1.5 text-center print:py-3">
                                            <span>{sumToHHMM(totals.balance)}</span>
                                        </td>
                                    </>
                                )}
                                <td className="border px-1 py-1.5 print:py-3" />
                                {canCorrect && <td className="border px-1 py-1.5 print:hidden" />}
                            </tr>
                            <tr className="print:hidden">
                                <td
                                    colSpan={(selectedContract?.type === 'fixed_salary' ? 10 : 8) + (canCorrect ? 1 : 0)}
                                    className="border-t px-3 py-3 text-sm"
                                >
                                    {infoBits.length > 0 ? (
                                        <ul className="list-disc space-y-1 pl-5">
                                            {infoBits.map((t: string, i: number) => (
                                                <li key={i}>{t}</li>
                                            ))}
                                        </ul>
                                    ) : (
                                        <span className="text-muted-foreground text-xs italic">
                                            Hinweis: Schichten, die vor Mitternacht beginnen, werden dem Start-Tag zugeordnet.
                                        </span>
                                    )}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                <div className="lg:hidden print:hidden bg-blue-50 border-l-4 border-blue-400 p-4 rounded text-blue-700 space-y-2">
                    <p className="font-medium">Die tabellarische Monatsübersicht ist auf Mobilgeräten deaktiviert.</p>
                    <p className="text-sm">Bitte nutze den PDF-Export, um die vollständige Übersicht für diesen Zeitraum zu sehen.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-8 w-full print:hidden">
                    {anzeigeSelectedContract?.type === 'fixed_salary' && balanceSummary.contract && (
                        <div className="rounded border bg-card p-3 text-card-foreground shadow-sm break-inside-avoid w-full">
                            <h2 className="text-sm font-semibold mb-2 border-b pb-1">Arbeitszeit & Saldo</h2>
                            <div className="space-y-1 text-xs">
                                <div className="flex justify-between border-b pb-0.5 text-muted-foreground">
                                    <span>Wöchentliche Arbeitszeit:</span>
                                    <span className="font-medium text-foreground">{anzeigeSelectedContract.weeklyHours?.toFixed(2)} h</span>
                                </div>
                                <div className="flex justify-between border-b pb-0.5 text-muted-foreground">
                                    <span>GLZ-Übertrag aus Vormonat:</span>
                                    <span className="font-medium text-foreground">
                                        {balanceSummary.balanceAtStartOfMonthCapped?.toFixed(2)} h
                                    </span>
                                </div>
                                <div className="flex justify-between border-b pb-0.5 text-muted-foreground">
                                    <span>GLZ-Saldo aktueller Zeitraum:</span>
                                    <span className="font-medium text-foreground">
                                        {balanceSummary.balanceCurrentMonth >= 0 ? '+' : ''}
                                        {balanceSummary.balanceCurrentMonth?.toFixed(2)} h
                                    </span>
                                </div>
                                {balanceSummary.cappedHoursThisMonth > 0 && (
                                    <div className="flex justify-between border-b pb-0.5 text-red-600">
                                        <span>Gekappte Stunden (diesen Monat):</span>
                                        <span className="font-medium">(-{balanceSummary.cappedHoursThisMonth.toFixed(2)} h)</span>
                                    </div>
                                )}
                                <div className="flex justify-between pt-0.5 font-bold">
                                    <span>GLZ-Saldo (total):</span>
                                    <span>{balanceSummary.finalBalanceCapped?.toFixed(2)} h</span>
                                </div>
                                {selectedContractId && selectedUserId && (
                                    <div className="pt-2">
                                        <RecalculatePayrollButton selectedUserId={selectedUserId} year={year} month={month} />
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {selectedContract?.type === 'fixed_salary' && (
                        <VacationOverview
                            showDatePicker={false}
                            initialDate={vacationViewDate}
                            userId={selectedUserId}
                            employerGroupId={selectedContract?.employerGroupId}
                        />
                    )}
                </div>

                {selectedUserId && selectedContractId && showPayrollHourly && (
                    <div className="print:hidden">
                        <PayrollHourlyClient
                            contractId={selectedContractId}
                            contract={selectedContract}
                            year={year}
                            month={month}
                            unbilledLogs={unbilledLogs}
                            unbilledAbsences={unbilledAbsences}
                            unbilledDayStats={unbilledDayStats}
                            previousPayroll={previousPayroll}
                            currentPayrollHourly={currentPayroll}
                            initialForecast={forecast}
                            absenceForecast={absenceForecast}
                            usesForecastPlanning={usesForecastPlanning}
                            periodMode={period}
                            isAlreadyFinalized={!!currentPayroll}
                        />
                    </div>
                )}

                {/* Without a fixed salary the vacation card goes below the payroll block. */}
                {selectedUserId && selectedContract !== undefined && selectedContract.type !== 'fixed_salary' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full print:hidden">
                        <VacationOverview
                            showDatePicker={false}
                            initialDate={vacationViewDate}
                            userId={selectedUserId}
                            employerGroupId={selectedContract.employerGroupId}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
