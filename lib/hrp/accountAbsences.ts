import type { AccountAbsenceRow } from '@/lib/db/hrpAccountsActions';
import { isContinuation } from '@/lib/hrp/absenceDays';
import { toBerlinDateString } from '@/lib/hrp/hrpLogic';
import type { SickListCertificate } from '@/lib/hrp/sickList';

export type AccountAbsenceKind = 'vacation' | 'sick';

export interface AccountAbsencePeriod {
    kind: AccountAbsenceKind;
    from: string;
    to: string;
    // A day booked on two contracts counts twice, as in the vacation account
    days: number;
    hours: number;
    // After the reference day, also for sick days entered in advance
    planned: boolean;
    holidays: number;
    multiBookedDays: number;
    certificate: SickListCertificate | null;
    // Berlin dates of the earliest and latest entry
    enteredFrom: string;
    enteredTo: string;
    billedDays: number;
}

export interface AccountAbsences {
    vacation: Array<AccountAbsencePeriod>;
    sick: Array<AccountAbsencePeriod>;
}

interface AbsenceDay {
    date: string;
    entries: number;
    hours: number;
    withCertificate: boolean;
    billed: number;
    enteredFrom: string;
    enteredTo: string;
    workingDays: Array<number> | null;
}

export const EMPTY_ACCOUNT_ABSENCES: AccountAbsences = { vacation: [], sick: [] };

export const getAccountAbsencesKey = (userId: string, employerGroupId: string): string => `${userId}|${employerGroupId}`;

const roundHours = (hours: number): number => Math.round(hours * 100) / 100;

const getKind = (type: string): AccountAbsenceKind => (type === 'vacation' ? 'vacation' : 'sick');

// Merges the rows into days, they arrive ordered by date.
const toDays = (rows: Array<AccountAbsenceRow>): Array<AbsenceDay> => {
    const days: Array<AbsenceDay> = [];
    for (const row of rows) {
        const entered = toBerlinDateString(row.createdAt);
        const last = days.at(-1);
        if (last?.date === row.date) {
            last.entries += 1;
            last.hours += Number(row.hoursValue);
            last.withCertificate ||= row.type === 'sick_with';
            last.billed += row.billedAt === null ? 0 : 1;
            last.enteredFrom = entered < last.enteredFrom ? entered : last.enteredFrom;
            last.enteredTo = entered > last.enteredTo ? entered : last.enteredTo;
        } else {
            days.push({
                date: row.date,
                entries: 1,
                hours: Number(row.hoursValue),
                withCertificate: row.type === 'sick_with',
                billed: row.billedAt === null ? 0 : 1,
                enteredFrom: entered,
                enteredTo: entered,
                workingDays: row.workingDays,
            });
        }
    }
    return days;
};

const toPeriod = (kind: AccountAbsenceKind, days: Array<AbsenceDay>, planned: boolean, holidays: Set<string>): AccountAbsencePeriod => {
    const withCertificate = days.filter((day) => day.withCertificate).length;
    return {
        kind,
        from: days[0]!.date,
        to: days.at(-1)!.date,
        days: days.reduce((sum, day) => sum + day.entries, 0),
        hours: roundHours(days.reduce((sum, day) => sum + day.hours, 0)),
        planned,
        holidays: days.filter((day) => holidays.has(day.date)).length,
        multiBookedDays: days.filter((day) => day.entries > 1).length,
        certificate: kind === 'vacation' ? null : withCertificate === days.length ? 'yes' : withCertificate === 0 ? 'no' : 'partly',
        enteredFrom: days.reduce((min, day) => (day.enteredFrom < min ? day.enteredFrom : min), days[0]!.enteredFrom),
        enteredTo: days.reduce((max, day) => (day.enteredTo > max ? day.enteredTo : max), days[0]!.enteredTo),
        billedDays: days.reduce((sum, day) => sum + day.billed, 0),
    };
};

// Split at the reference day, so the days add up to taken and planned.
const toPeriods = (
    kind: AccountAbsenceKind,
    days: Array<AbsenceDay>,
    referenceDay: string,
    holidays: Set<string>,
): Array<AccountAbsencePeriod> => {
    const periods: Array<AccountAbsencePeriod> = [];
    let current: Array<AbsenceDay> = [];
    let currentPlanned = false;

    for (const day of days) {
        const planned = day.date > referenceDay;
        const previous = current.at(-1);
        if (
            previous !== undefined &&
            (planned !== currentPlanned || !isContinuation(previous.date, day.date, previous.workingDays, holidays))
        ) {
            periods.push(toPeriod(kind, current, currentPlanned, holidays));
            current = [];
        }
        current.push(day);
        currentPlanned = planned;
    }
    if (current.length > 0) {
        periods.push(toPeriod(kind, current, currentPlanned, holidays));
    }
    return periods;
};

/**
 * Vacation and sick periods per person and employer, keyed by getAccountAbsencesKey.
 */
export const buildAccountAbsences = (
    rows: Array<AccountAbsenceRow>,
    holidays: Set<string>,
    referenceDay: string,
): Map<string, AccountAbsences> => {
    const rowsByKey = new Map<string, Array<AccountAbsenceRow>>();
    for (const row of rows) {
        const key = `${getAccountAbsencesKey(row.userId, row.employerGroupId)}|${getKind(row.type)}`;
        const keyRows = rowsByKey.get(key);
        if (keyRows === undefined) {
            rowsByKey.set(key, [row]);
        } else {
            keyRows.push(row);
        }
    }

    const result = new Map<string, AccountAbsences>();
    for (const keyRows of rowsByKey.values()) {
        const first = keyRows[0]!;
        const kind = getKind(first.type);
        const key = getAccountAbsencesKey(first.userId, first.employerGroupId);
        const absences = result.get(key) ?? { vacation: [], sick: [] };
        absences[kind] = toPeriods(kind, toDays(keyRows), referenceDay, holidays);
        result.set(key, absences);
    }
    return result;
};
