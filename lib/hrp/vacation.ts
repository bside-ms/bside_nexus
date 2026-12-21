import { and, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { db } from '@/db';
import { hrpAbsencesTable, hrpContractsTable, hrpLeaveAccountsTable } from '@/db/schema';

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

/**
 * Vacation account of a user on the given day. With an employer, only the contracts with this employer count.
 */
export async function getVacationAccountDetails(
    userId: string,
    targetDate: Date,
    employerGroupId?: string,
): Promise<VacationAccountDetails> {
    const year = targetDate.getFullYear();
    const firstDayOfYear = new Date(year, 0, 1);
    const lastDayOfYear = new Date(year, 11, 31);

    // Contracts that overlap the year
    const userContracts = await db
        .select({
            id: hrpContractsTable.id,
        })
        .from(hrpContractsTable)
        .where(
            and(
                eq(hrpContractsTable.userId, userId),
                employerGroupId === undefined ? undefined : eq(hrpContractsTable.employerGroupId, employerGroupId),
                lte(hrpContractsTable.validFrom, lastDayOfYear),
                or(gte(hrpContractsTable.validTo, firstDayOfYear), isNull(hrpContractsTable.validTo)),
            ),
        );

    if (userContracts.length === 0) {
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

    const contractIds = userContracts.map((c) => c.id);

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
                // Date strings, toISOString() of a local midnight is the previous day outside UTC.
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

    // What is lost depends on all absences before 1 April, planned ones too.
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
