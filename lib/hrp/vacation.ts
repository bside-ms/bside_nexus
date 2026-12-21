import { and, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { db } from '@/db';
import { hrpAbsencesTable, hrpContractsTable, hrpLeaveAccountsTable } from '@/db/schema';
import { HrpValidationError } from '@/lib/hrp/corrections';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type DbOrTransaction = typeof db | Transaction;

export interface VacationAccountDetails {
    // false without a leave account (Jahreskonto) for the year
    hasLeaveAccount: boolean;
    annualEntitlement: number;
    carryOver: number;
    carryOverUsed: number;
    taken: {
        total: number;
        fromCarryOver: number;
        fromAnnual: number;
    };
    planned: number;
    available: number;
    isCarryOverExpired: boolean;
}

// Contracts overlapping the year, optionally of one employer.
async function getAccountContractIds(
    executor: DbOrTransaction,
    userId: string,
    year: number,
    employerGroupId?: string,
): Promise<Array<string>> {
    const contracts = await executor
        .select({ id: hrpContractsTable.id })
        .from(hrpContractsTable)
        .where(
            and(
                eq(hrpContractsTable.userId, userId),
                employerGroupId === undefined ? undefined : eq(hrpContractsTable.employerGroupId, employerGroupId),
                lte(hrpContractsTable.validFrom, new Date(year, 11, 31)),
                or(gte(hrpContractsTable.validTo, new Date(year, 0, 1)), isNull(hrpContractsTable.validTo)),
            ),
        );
    return contracts.map((c) => c.id);
}

/**
 * Vacation account on a day, optionally of one employer.
 */
export async function getVacationAccountDetails(
    userId: string,
    targetDate: Date,
    employerGroupId?: string,
): Promise<VacationAccountDetails> {
    const year = targetDate.getFullYear();
    const contractIds = await getAccountContractIds(db, userId, year, employerGroupId);

    if (contractIds.length === 0) {
        return {
            hasLeaveAccount: false,
            annualEntitlement: 0,
            carryOver: 0,
            carryOverUsed: 0,
            taken: { total: 0, fromCarryOver: 0, fromAnnual: 0 },
            planned: 0,
            available: 0,
            isCarryOverExpired: false,
        };
    }

    const leaveAccounts = await db
        .select({
            totalVacationDays: hrpLeaveAccountsTable.totalVacationDays,
            remainingDaysFromLastYear: hrpLeaveAccountsTable.remainingDaysFromLastYear,
        })
        .from(hrpLeaveAccountsTable)
        .where(and(eq(hrpLeaveAccountsTable.year, year), inArray(hrpLeaveAccountsTable.contractId, contractIds)));

    const annualEntitlement = leaveAccounts.reduce((sum, acc) => sum + (acc.totalVacationDays || 0), 0);
    const carryOver = leaveAccounts.reduce((sum, acc) => sum + (acc.remainingDaysFromLastYear || 0), 0);

    const absences = await db
        .select({
            date: hrpAbsencesTable.date,
        })
        .from(hrpAbsencesTable)
        .where(
            and(
                inArray(hrpAbsencesTable.contractId, contractIds),
                eq(hrpAbsencesTable.type, 'vacation'),
                // Compare strings, toISOString() can shift the day.
                gte(hrpAbsencesTable.date, `${year}-01-01`),
                lte(hrpAbsencesTable.date, `${year}-12-31`),
                isNull(hrpAbsencesTable.deletedAt),
            ),
        );

    // The carryover expires on 1 April.
    const expirationDate = new Date(year, 3, 1);
    const isCarryOverExpiredByTargetDate = targetDate >= expirationDate;

    const pastAbsences = absences.filter((a) => new Date(a.date) <= targetDate);
    const pastAbsencesBeforeExpiration = pastAbsences.filter((a) => new Date(a.date) < expirationDate);
    const takenTotal = pastAbsences.length;
    const takenFromCarryOver = Math.min(pastAbsencesBeforeExpiration.length, carryOver);
    const takenFromAnnual = takenTotal - takenFromCarryOver;

    // Planned days before 1 April also use up the carryover.
    const allAbsencesBeforeExpiration = absences.filter((a) => new Date(a.date) < expirationDate);
    const carryOverUsed = Math.min(allAbsencesBeforeExpiration.length, carryOver);
    const carryOverLost = carryOver - carryOverUsed;

    const planned = absences.filter((a) => new Date(a.date) > targetDate).length;

    const totalYearlyEntitlement = annualEntitlement + carryOver;

    let available = totalYearlyEntitlement - takenTotal - planned;
    if (isCarryOverExpiredByTargetDate) {
        available -= carryOverLost;
    }

    return {
        hasLeaveAccount: leaveAccounts.length > 0,
        annualEntitlement,
        carryOver,
        carryOverUsed,
        taken: {
            total: takenTotal,
            fromCarryOver: takenFromCarryOver,
            fromAnnual: takenFromAnnual,
        },
        planned,
        available,
        isCarryOverExpired: isCarryOverExpiredByTargetDate,
    };
}

// How many of the new days, in date order, fit into the account.
const countFittingVacationDays = (
    account: { annualEntitlement: number; carryOver: number },
    year: number,
    existingDates: Array<string>,
    newDates: Array<string>,
): number => {
    const expiry = `${year}-04-01`;
    let beforeExpiry = existingDates.filter((d) => d < expiry).length;
    let total = existingDates.length;
    let fitting = 0;
    // Adding a day never helps, so stop at the first misfit.
    for (const date of [...newDates].sort()) {
        beforeExpiry += date < expiry ? 1 : 0;
        total += 1;
        if (total > account.annualEntitlement + Math.min(beforeExpiry, account.carryOver)) {
            break;
        }
        fitting += 1;
    }
    return fitting;
};

const formatVacationDays = (count: number): string => (count === 1 ? '1 Urlaubstag' : `${count} Urlaubstage`);

/**
 * Rejects vacation days without a leave account or free days.
 */
export async function assertVacationDaysAvailable(
    tx: Transaction,
    booking: {
        userId: string;
        employerGroupId: string;
        contractId: string;
        dates: Array<string>;
        // createAbsence replaces unbilled vacation in this range.
        replacedRange: { startDate: string; endDate: string };
    },
): Promise<void> {
    const { userId, employerGroupId, contractId, dates, replacedRange } = booking;
    const years = [...new Set(dates.map((d) => Number(d.slice(0, 4))))].sort((a, b) => a - b);

    for (const year of years) {
        const newDates = dates.filter((d) => d.startsWith(`${year}-`));
        const contractIds = await getAccountContractIds(tx, userId, year, employerGroupId);

        // Locked so parallel bookings wait for each other.
        const leaveAccounts =
            contractIds.length === 0
                ? []
                : await tx
                      .select({
                          totalVacationDays: hrpLeaveAccountsTable.totalVacationDays,
                          remainingDaysFromLastYear: hrpLeaveAccountsTable.remainingDaysFromLastYear,
                      })
                      .from(hrpLeaveAccountsTable)
                      .where(and(eq(hrpLeaveAccountsTable.year, year), inArray(hrpLeaveAccountsTable.contractId, contractIds)))
                      .for('update');

        if (leaveAccounts.length === 0) {
            throw new HrpValidationError(
                `Für ${year} gibt es noch kein Urlaubskonto. Urlaub kann erst eingetragen werden, wenn es angelegt ist.`,
            );
        }

        const account = {
            annualEntitlement: leaveAccounts.reduce((sum, acc) => sum + acc.totalVacationDays, 0),
            carryOver: leaveAccounts.reduce((sum, acc) => sum + (acc.remainingDaysFromLastYear ?? 0), 0),
        };

        const existing = await tx
            .select({ contractId: hrpAbsencesTable.contractId, date: hrpAbsencesTable.date, billedAt: hrpAbsencesTable.abgerechnet_date })
            .from(hrpAbsencesTable)
            .where(
                and(
                    inArray(hrpAbsencesTable.contractId, contractIds),
                    eq(hrpAbsencesTable.type, 'vacation'),
                    gte(hrpAbsencesTable.date, `${year}-01-01`),
                    lte(hrpAbsencesTable.date, `${year}-12-31`),
                    isNull(hrpAbsencesTable.deletedAt),
                ),
            );
        const existingDates = existing
            .filter(
                (a) =>
                    !(
                        a.contractId === contractId &&
                        a.billedAt === null &&
                        a.date >= replacedRange.startDate &&
                        a.date <= replacedRange.endDate
                    ),
            )
            .map((a) => a.date);

        const fitting = countFittingVacationDays(account, year, existingDates, newDates);
        if (fitting < newDates.length) {
            const expiry = `${year}-04-01`;
            const beforeExpiry = [...existingDates, ...newDates].filter((d) => d < expiry).length;
            const carryOverHint =
                newDates.some((d) => d >= expiry) && account.carryOver > beforeExpiry
                    ? ' Resturlaub aus dem Vorjahr kann nur bis zum 31.03. genommen werden.'
                    : '';
            const freeDays =
                fitting === 0
                    ? `Im Urlaubskonto ${year} sind keine Urlaubstage mehr frei.`
                    : `Im Urlaubskonto ${year} sind nur noch ${formatVacationDays(fitting)} frei, der Zeitraum umfasst ${formatVacationDays(newDates.length)}.`;
            throw new HrpValidationError(`${freeDays}${carryOverHint}`);
        }
    }
}
