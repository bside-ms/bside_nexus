import { and, asc, eq, gte, inArray, isNull, lte, min, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { hrpAbsencesTable, hrpContractsTable, usersTable } from '@/db/schema';

export interface AccountContractRow {
    contractId: string;
    userId: string;
    userName: string | null;
    employerGroupId: string;
    type: string;
}

/**
 * Contracts of the employers that are valid on the day (YYYY-MM-DD), by calendar day like getContractAtDate.
 */
export async function getContractsValidOn(employerGroupIds: Array<string>, day: string): Promise<Array<AccountContractRow>> {
    if (employerGroupIds.length === 0) {
        return [];
    }

    return db
        .select({
            contractId: hrpContractsTable.id,
            userId: hrpContractsTable.userId,
            userName: usersTable.displayName,
            employerGroupId: hrpContractsTable.employerGroupId,
            type: hrpContractsTable.type,
        })
        .from(hrpContractsTable)
        .innerJoin(usersTable, eq(hrpContractsTable.userId, usersTable.id))
        .where(
            and(
                inArray(hrpContractsTable.employerGroupId, employerGroupIds),
                sql`${hrpContractsTable.validFrom}::date <= ${day}::date`,
                or(isNull(hrpContractsTable.validTo), sql`${hrpContractsTable.validTo}::date >= ${day}::date`),
            ),
        );
}

export async function getFirstContractYear(): Promise<number | null> {
    const [row] = await db.select({ first: min(hrpContractsTable.validFrom) }).from(hrpContractsTable);
    return row?.first ? row.first.getFullYear() : null;
}

export interface AccountAbsenceRow {
    userId: string;
    employerGroupId: string;
    workingDays: Array<number> | null;
    date: string;
    type: string;
    hoursValue: string;
    createdAt: Date;
    billedAt: Date | null;
}

/**
 * Vacation and sick days at these employers from and to (YYYY-MM-DD), ordered by date.
 */
export async function getAccountAbsences(
    employerGroupIds: Array<string>,
    userIds: Array<string>,
    from: string,
    to: string,
): Promise<Array<AccountAbsenceRow>> {
    if (employerGroupIds.length === 0 || userIds.length === 0) {
        return [];
    }

    return db
        .select({
            userId: hrpContractsTable.userId,
            employerGroupId: hrpContractsTable.employerGroupId,
            workingDays: hrpContractsTable.workingDays,
            date: hrpAbsencesTable.date,
            type: hrpAbsencesTable.type,
            hoursValue: hrpAbsencesTable.hoursValue,
            createdAt: hrpAbsencesTable.createdAt,
            billedAt: hrpAbsencesTable.abgerechnet_date,
        })
        .from(hrpAbsencesTable)
        .innerJoin(hrpContractsTable, eq(hrpAbsencesTable.contractId, hrpContractsTable.id))
        .where(
            and(
                inArray(hrpContractsTable.employerGroupId, employerGroupIds),
                inArray(hrpContractsTable.userId, userIds),
                inArray(hrpAbsencesTable.type, ['vacation', 'sick', 'sick_with']),
                isNull(hrpAbsencesTable.deletedAt),
                // Like the vacation account (any status) and the sick list (not declined)
                or(eq(hrpAbsencesTable.type, 'vacation'), isNull(hrpAbsencesTable.status), ne(hrpAbsencesTable.status, 'declined')),
                gte(hrpAbsencesTable.date, from),
                lte(hrpAbsencesTable.date, to),
            ),
        )
        .orderBy(asc(hrpAbsencesTable.date), asc(hrpAbsencesTable.createdAt));
}
