import { and, eq, inArray, isNull, min, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { hrpContractsTable, usersTable } from '@/db/schema';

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
