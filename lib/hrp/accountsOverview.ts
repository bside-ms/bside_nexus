import type { AccountContractRow } from '@/lib/db/hrpAccountsActions';
import { getAccountAbsences, getContractsValidOn, getFirstContractYear } from '@/lib/db/hrpAccountsActions';
import type { EmployerGroup } from '@/lib/db/hrpAdminActions';
import { getManagedEmployerGroups } from '@/lib/db/hrpAdminActions';
import { getPublicHolidayDates } from '@/lib/db/hrpSickListActions';
import type { AccountAbsences } from '@/lib/hrp/accountAbsences';
import { buildAccountAbsences, EMPTY_ACCOUNT_ABSENCES, getAccountAbsencesKey } from '@/lib/hrp/accountAbsences';
import { calculateBalanceSummary } from '@/lib/hrp/balance';
import { buildCsv } from '@/lib/hrp/csv';
import { calculatePeriodTotals } from '@/lib/hrp/period-calculation';
import { loadNames, resolveName } from '@/lib/hrp/personNames';
import { formatGermanDate, formatHours } from '@/lib/hrp/sickList';
import type { VacationAccountDetails } from '@/lib/hrp/vacation';
import { getVacationAccountDetails } from '@/lib/hrp/vacation';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

export interface AccountsQuery {
    // 'today' or the year whose 31 December is the reference day
    asOf: 'today' | number;
    // null means all groups the user may see
    groupId: string | null;
}

export interface AccountsBalance {
    hours: number;
    // GmbH cap of 20 h reached
    atCap: boolean;
}

export interface AccountsEntry {
    userId: string;
    firstName: string;
    lastName: string;
    groupName: string;
    contractType: string;
    // null without a flexitime account (only fixed salary has one)
    balance: AccountsBalance | null;
    // Other employers with a fixed salary, the flexitime account is per person
    balanceSharedWith: Array<string>;
    vacation: VacationAccountDetails;
    // Vacation and sick periods of the reference year
    absences: AccountAbsences;
}

export interface AccountsOverview {
    query: AccountsQuery;
    // Reference day, YYYY-MM-DD
    day: string;
    // Reference day after today
    isProvisional: boolean;
    groups: Array<EmployerGroup>;
    yearOptions: Array<number>;
    entries: Array<AccountsEntry>;
}

export const CONTRACT_TYPE_LABELS: Record<string, string> = {
    fixed_salary: 'Festanstellung',
    hourly: 'Stundenlohn',
};

const YEAR_OPTION_COUNT = 5;
// Each balance reads the bookings of every month since January, so only a few run at once.
const BALANCE_CONCURRENCY = 4;

type ParamReader = (key: string) => string | undefined;

export const parseAccountsQuery = (read: ParamReader, today: string): AccountsQuery => {
    const year = Number(read('asOf'));
    const rawGroup = read('group');

    return {
        asOf: Number.isInteger(year) && year >= 2000 && year <= Number(today.slice(0, 4)) ? year : 'today',
        groupId: isNotEmptyString(rawGroup) && rawGroup !== 'all' ? rawGroup : null,
    };
};

export const toAccountsSearchParams = (query: AccountsQuery): string =>
    new URLSearchParams({ asOf: String(query.asOf), group: query.groupId ?? 'all' }).toString();

export const getAccountsFileName = (overview: AccountsOverview): string => `Stunden-und-Urlaubskonten_${overview.day}.csv`;

export const formatDays = (days: number): string => days.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });

export const formatSignedHours = (hours: number): string => `${hours > 0 ? '+' : ''}${formatHours(hours)}`;

const roundHours = (hours: number): number => Math.round(hours * 100) / 100;

const mapWithLimit = async <T, R>(items: Array<T>, limit: number, map: (item: T) => Promise<R>): Promise<Array<R>> => {
    const results: Array<R> = [];
    for (let start = 0; start < items.length; start += limit) {
        results.push(...(await Promise.all(items.slice(start, start + limit).map(map))));
    }
    return results;
};

// One row per person and employer. With parallel contracts the fixed salary wins, as in getContractAtDate.
const pickRows = (contracts: Array<AccountContractRow>): Array<AccountContractRow> => {
    const rows = new Map<string, AccountContractRow>();
    for (const contract of contracts) {
        const key = `${contract.userId}|${contract.employerGroupId}`;
        const current = rows.get(key);
        if (current === undefined || (current.type !== 'fixed_salary' && contract.type === 'fixed_salary')) {
            rows.set(key, contract);
        }
    }
    return [...rows.values()];
};

// Same value as "GLZ-Saldo (total)" in the monthly overview of the reference month.
const loadBalance = async (userId: string, day: string): Promise<AccountsBalance> => {
    const year = Number(day.slice(0, 4));
    const month = Number(day.slice(5, 7));
    const { totals } = await calculatePeriodTotals(userId, year, month - 1, 'calendar');
    const summary = await calculateBalanceSummary(userId, year, month, totals.balance / 60);

    return {
        hours: roundHours(summary.finalBalanceCapped),
        atCap: summary.isCapped && summary.finalBalanceCapped >= summary.capValue,
    };
};

const getYearOptions = (firstYear: number | null, today: string): Array<number> => {
    const currentYear = Number(today.slice(0, 4));
    const from = Math.max(firstYear ?? currentYear, currentYear - YEAR_OPTION_COUNT + 1);
    return Array.from({ length: currentYear - from + 1 }, (_, index) => currentYear - index);
};

export async function loadAccountsOverview(adminUserId: string, query: AccountsQuery, today: string): Promise<AccountsOverview> {
    const [groups, firstYear] = await Promise.all([getManagedEmployerGroups(adminUserId), getFirstContractYear()]);
    const selectedGroups = query.groupId === null ? groups : groups.filter((group) => group.id === query.groupId);
    const groupNames = new Map(groups.map((group) => [group.id, group.name]));
    const day = query.asOf === 'today' ? today : `${query.asOf}-12-31`;

    const rows = pickRows(
        await getContractsValidOn(
            selectedGroups.map((group) => group.id),
            day,
        ),
    );
    const userIds = [...new Set(rows.map((row) => row.userId))];
    const yearStart = `${day.slice(0, 4)}-01-01`;
    const yearEnd = `${day.slice(0, 4)}-12-31`;
    const [names, absenceRows, holidays] = await Promise.all([
        loadNames(userIds),
        getAccountAbsences(
            selectedGroups.map((group) => group.id),
            userIds,
            yearStart,
            yearEnd,
        ),
        getPublicHolidayDates(yearStart, yearEnd),
    ]);
    const absences = buildAccountAbsences(absenceRows, holidays, day);
    // UTC midnight, like the vacation overview API, so absences on the reference day count as taken.
    const vacationDate = new Date(`${day}T00:00:00Z`);

    // One flexitime account per person, even with fixed salary contracts at two employers.
    const balances = new Map<string, Promise<AccountsBalance>>();
    const getBalance = (userId: string): Promise<AccountsBalance> => {
        const cached = balances.get(userId);
        if (cached !== undefined) {
            return cached;
        }
        const balance = loadBalance(userId, day);
        balances.set(userId, balance);
        return balance;
    };
    const fixedGroupNames = (userId: string): Array<string> =>
        rows
            .filter((other) => other.userId === userId && other.type === 'fixed_salary')
            .map((other) => groupNames.get(other.employerGroupId) ?? '');

    const entries = await mapWithLimit(rows, BALANCE_CONCURRENCY, async (row): Promise<AccountsEntry> => {
        const groupName = groupNames.get(row.employerGroupId) ?? '';
        const isFixed = row.type === 'fixed_salary';
        return {
            userId: row.userId,
            ...resolveName(names, row.userId, row.userName),
            groupName,
            contractType: row.type,
            balance: isFixed ? await getBalance(row.userId) : null,
            balanceSharedWith: isFixed ? fixedGroupNames(row.userId).filter((name) => name !== groupName) : [],
            vacation: await getVacationAccountDetails(row.userId, vacationDate, row.employerGroupId),
            absences: absences.get(getAccountAbsencesKey(row.userId, row.employerGroupId)) ?? EMPTY_ACCOUNT_ABSENCES,
        };
    });

    entries.sort(
        (a, b) =>
            a.lastName.localeCompare(b.lastName, 'de') ||
            a.firstName.localeCompare(b.firstName, 'de') ||
            a.groupName.localeCompare(b.groupName, 'de'),
    );

    return { query, day, isProvisional: day > today, groups, yearOptions: getYearOptions(firstYear, today), entries };
}

export const getCarryOverLost = (vacation: VacationAccountDetails): number =>
    vacation.isCarryOverExpired ? vacation.carryOver - vacation.carryOverUsed : 0;

export const getAccountsHints = (entry: AccountsEntry, year: number): Array<string> => {
    const { vacation } = entry;
    const hints: Array<string> = [];
    if (!vacation.hasLeaveAccount) {
        hints.push(`Kein Jahreskonto ${year} angelegt`);
    }
    const lost = getCarryOverLost(vacation);
    if (lost > 0) {
        hints.push(`${formatDays(lost)} ${lost === 1 ? 'Tag' : 'Tage'} Resturlaub ${year - 1} verfallen`);
    }
    if (vacation.hasLeaveAccount && vacation.available < 0) {
        hints.push('Mehr Urlaub genommen oder geplant als verfügbar');
    }
    if (entry.balance?.atCap ?? false) {
        hints.push('GLZ-Obergrenze von 20 h erreicht');
    }
    if (entry.balanceSharedWith.length > 0) {
        hints.push(`GLZ-Konto gemeinsam mit ${entry.balanceSharedWith.join(', ')}`);
    }
    return hints;
};

const CSV_HEADER = [
    'Stichtag',
    'Name',
    'Vorname',
    'Arbeitgeber',
    'Vertrag',
    'GLZ-Saldo (h)',
    'Jahreskonto',
    'Jahresanspruch (Tage)',
    'Resturlaub Vorjahr (Tage)',
    'Resturlaub verfallen (Tage)',
    'Genommen (Tage)',
    'Geplant (Tage)',
    'Verfügbar (Tage)',
    'Hinweis',
];

// Empty cells instead of 0 where there is no value (no flexitime account, no leave account).
export const buildAccountsCsv = (overview: AccountsOverview): string => {
    const year = Number(overview.day.slice(0, 4));
    const lines = overview.entries.map((entry) => {
        const { vacation } = entry;
        const withAccount = (value: number): string => (vacation.hasLeaveAccount ? formatDays(value) : '');
        return [
            formatGermanDate(overview.day),
            entry.lastName,
            entry.firstName,
            entry.groupName,
            CONTRACT_TYPE_LABELS[entry.contractType] ?? entry.contractType,
            entry.balance === null ? '' : formatHours(entry.balance.hours),
            vacation.hasLeaveAccount ? 'ja' : 'fehlt',
            withAccount(vacation.annualEntitlement),
            withAccount(vacation.carryOver),
            withAccount(getCarryOverLost(vacation)),
            formatDays(vacation.taken.total),
            formatDays(vacation.planned),
            withAccount(vacation.available),
            getAccountsHints(entry, year).join(', '),
        ];
    });

    return buildCsv(CSV_HEADER, lines);
};
