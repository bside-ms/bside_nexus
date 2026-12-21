import { and, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db } from '@/db';
import type { HrpAbsenceEntry } from '@/db/schema';
import { hrpAbsencesTable, hrpContractsTable, hrpEventLogTable } from '@/db/schema';
import { addDays } from '@/lib/hrp/absenceDays';
import type { AverageHours } from '@/lib/hrp/averageAbsenceHours';
import { buildAverageHours, formatAbsenceHours, getReferencePeriod, usesAverageHours } from '@/lib/hrp/averageAbsenceHours';
import { computeDayStats, groupEntriesByWorkday, toBerlinDateString } from '@/lib/hrp/hrpLogic';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type DbOrTransaction = typeof db | Transaction;

export interface AbsenceHoursContract {
    userId: string;
    employerGroupId: string;
    type: string;
    weeklyHours: number | null;
    workingDays: Array<number> | null;
}

/**
 * Weekly hours divided by working days.
 */
export const getFixedHoursPerDay = (contract: Pick<AbsenceHoursContract, 'weeklyHours' | 'workingDays'>): string => {
    const workingDaysCount = contract.workingDays !== null && contract.workingDays.length > 0 ? contract.workingDays.length : 5;
    return contract.weeklyHours !== null && contract.weeklyHours > 0 ? (contract.weeklyHours / workingDaysCount).toFixed(6) : '0.00';
};

/**
 * Daily averages per absence month (yyyy-MM).
 */
export async function getAverageHoursByMonth(
    contract: AbsenceHoursContract,
    months: Array<string>,
    executor: DbOrTransaction = db,
): Promise<Map<string, AverageHours>> {
    const { userId, employerGroupId } = contract;
    const uniqueMonths = [...new Set(months)];
    if (uniqueMonths.length === 0) {
        return new Map();
    }

    const today = toBerlinDateString(new Date());
    const periods = uniqueMonths.map((month) => ({ month, period: getReferencePeriod(month, today) }));
    const rangeStart = periods.map(({ period }) => period.start).sort()[0]!;
    const rangeEnd = periods
        .map(({ period }) => period.end)
        .sort()
        .at(-1)!;

    const covered = await executor
        .select({
            id: hrpContractsTable.id,
            from: sql<string>`to_char(${hrpContractsTable.validFrom}, 'YYYY-MM-DD')`,
            to: sql<string | null>`to_char(${hrpContractsTable.validTo}, 'YYYY-MM-DD')`,
        })
        .from(hrpContractsTable)
        .where(and(eq(hrpContractsTable.userId, userId), eq(hrpContractsTable.employerGroupId, employerGroupId)));
    const contractIds = covered.map((range) => range.id);
    const minutesByDay = new Map<string, number>();

    if (contractIds.length > 0) {
        // Buffer for night shifts and the time zone.
        const [logs, absences] = await Promise.all([
            executor
                .select()
                .from(hrpEventLogTable)
                .where(
                    and(
                        eq(hrpEventLogTable.userId, userId),
                        inArray(hrpEventLogTable.contractId, contractIds),
                        gte(hrpEventLogTable.loggedTimestamp, new Date(`${addDays(rangeStart, -1)}T00:00:00Z`)),
                        lt(hrpEventLogTable.loggedTimestamp, new Date(`${addDays(rangeEnd, 1)}T00:00:00Z`)),
                        isNull(hrpEventLogTable.deletedAt),
                    ),
                ),
            executor
                .select({ date: hrpAbsencesTable.date, hoursValue: hrpAbsencesTable.hoursValue })
                .from(hrpAbsencesTable)
                .where(
                    and(
                        inArray(hrpAbsencesTable.contractId, contractIds),
                        gte(hrpAbsencesTable.date, rangeStart),
                        lt(hrpAbsencesTable.date, rangeEnd),
                        isNull(hrpAbsencesTable.deletedAt),
                    ),
                ),
        ]);

        for (const [day, entries] of Object.entries(groupEntriesByWorkday(logs))) {
            minutesByDay.set(day, (minutesByDay.get(day) ?? 0) + computeDayStats(entries).netMinutes);
        }
        // Paid absences count like worked hours.
        for (const absence of absences) {
            const minutes = Math.round(Number(absence.hoursValue) * 60);
            minutesByDay.set(absence.date, (minutesByDay.get(absence.date) ?? 0) + (Number.isNaN(minutes) ? 0 : minutes));
        }
    }

    return new Map(periods.map(({ month, period }) => [month, buildAverageHours(period, minutesByDay, covered, contract.weeklyHours)]));
}

/**
 * Daily average by month as hours_value.
 */
export async function getAverageAbsenceHoursByMonth(
    contract: AbsenceHoursContract,
    months: Array<string>,
    executor: DbOrTransaction = db,
): Promise<Map<string, string>> {
    const averages = await getAverageHoursByMonth(contract, months, executor);
    return new Map(months.map((month) => [month, formatAbsenceHours(averages.get(month)?.hoursPerDay ?? 0)]));
}

/**
 * Hours per absence day by month, averaged on hourly Café contracts.
 */
export async function getAbsenceHoursByMonth(
    contract: AbsenceHoursContract,
    absenceType: string,
    months: Array<string>,
    executor: DbOrTransaction = db,
): Promise<Map<string, string>> {
    if (!usesAverageHours(contract, absenceType)) {
        const fixed = getFixedHoursPerDay(contract);
        return new Map(months.map((month) => [month, fixed]));
    }
    return getAverageAbsenceHoursByMonth(contract, months, executor);
}

export interface AverageHoursAbsence {
    absence: HrpAbsenceEntry;
    // null = not averaged
    average: AverageHours | null;
}

/**
 * Absences with the current daily average.
 */
export async function withAverageHours(
    contract: AbsenceHoursContract,
    absences: Array<HrpAbsenceEntry>,
    executor: DbOrTransaction = db,
): Promise<Array<AverageHoursAbsence>> {
    const averaged = absences.filter((absence) => usesAverageHours(contract, absence.type));
    if (averaged.length === 0) {
        return absences.map((absence) => ({ absence, average: null }));
    }

    const averages = await getAverageHoursByMonth(
        contract,
        averaged.map((absence) => absence.date.slice(0, 7)),
        executor,
    );

    return absences.map((absence) => {
        const average = usesAverageHours(contract, absence.type) ? (averages.get(absence.date.slice(0, 7)) ?? null) : null;
        return average === null
            ? { absence, average }
            : { absence: { ...absence, hoursValue: formatAbsenceHours(average.hoursPerDay) }, average };
    });
}

/**
 * Stores the current daily average on billed absences.
 */
export async function storeAverageHours(
    executor: DbOrTransaction,
    contract: AbsenceHoursContract,
    absenceIds: Array<string>,
): Promise<void> {
    if (absenceIds.length === 0) {
        return;
    }

    const absences = await executor
        .select()
        .from(hrpAbsencesTable)
        .where(and(inArray(hrpAbsencesTable.id, absenceIds), isNull(hrpAbsencesTable.deletedAt)));

    for (const { absence, average } of await withAverageHours(contract, absences, executor)) {
        const stored = absences.find((a) => a.id === absence.id);
        if (average !== null && stored !== undefined && Number(stored.hoursValue) !== Number(absence.hoursValue)) {
            await executor.update(hrpAbsencesTable).set({ hoursValue: absence.hoursValue }).where(eq(hrpAbsencesTable.id, absence.id));
        }
    }
}
