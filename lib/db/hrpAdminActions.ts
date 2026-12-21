// No 'use server': client components only call the checked actions in lib/hrp/adminServerActions.ts.
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { getAbsences } from './hrpAbsenceActions';
import { db } from '@/db';
import type {
    HrpAbsenceEntry,
    HrpContractEntry,
    HrpEventLogEntry,
    HrpHolidayConfigEntry,
    HrpMonthlyFixedEntry,
    HrpMonthlyPayrollEntry,
    HrpPayrollHourlyForecastEntry,
    HrpPublicHolidayEntry,
    HrpYearlyEntry,
} from '@/db/schema';
import {
    groupsTable,
    hrpAbsencesTable,
    hrpContractsTable,
    hrpEventLogTable,
    hrpHolidayConfigsTable,
    hrpLeaveAccountsTable,
    hrpPayrollFixedTable,
    hrpPayrollHourlyForecastsTable,
    hrpPayrollHourlyTable,
    hrpPublicHolidaysTable,
    logsTable,
    membersTable,
    usersTable,
} from '@/db/schema';
import getUserSession from '@/lib/auth/getUserSession';
import { HRP_EMPLOYER_GROUP_IDS } from '@/lib/constants';
import { getContractAtDate, getContractChainIds } from '@/lib/db/contractActions';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { getAbsenceHoursByMonth, storeAverageHours } from '@/lib/db/hrpAverageHoursActions';
import { hrpPersonNameSql } from '@/lib/db/personNameActions';
import { isCafeHourlyContract, usesAverageHours } from '@/lib/hrp/averageAbsenceHours';
import type { HrpAdminActor } from '@/lib/hrp/corrections';
import { HrpValidationError } from '@/lib/hrp/corrections';
import { FORECAST_ABSENCE_TYPES, getForecastWindow } from '@/lib/hrp/forecast';
import { computeDayStats, type DayEntries, groupEntriesByWorkday } from '@/lib/hrp/hrpLogic';
import { format } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

/**
 * IDs of the groups the user is an admin of.
 */
export async function getManagedGroupIds(userId: string): Promise<Array<string>> {
    const memberships = await db
        .select({ groupId: membersTable.groupId })
        .from(membersTable)
        .where(and(eq(membersTable.userId, userId), eq(membersTable.isAdmin, true)));

    return memberships.map((m) => m.groupId);
}

/**
 * Only admins of the Café group and system admins may use the payroll functions.
 */
export async function canViewPayroll(): Promise<boolean> {
    const userId = (await getUserSession())?.id;
    if (userId === undefined) {
        return false;
    }

    if (isGlobalAdmin(userId)) {
        return true;
    }

    const managedGroupIds = await getManagedGroupIds(userId);
    return managedGroupIds.includes(HRP_EMPLOYER_GROUP_IDS.gastro);
}

export interface ManagedContract {
    id: string;
    userId: string;
    userName: string | null;
    groupName: string;
    type: string;
    weeklyHours: number | null;
    hourlyRate: string | null;
    validFrom: Date;
    validTo: Date | null;
}

/**
 * Contracts of the employer groups the user is an admin of. System admins manage all contracts.
 */
export async function getManagedContracts(adminUserId: string): Promise<Array<ManagedContract>> {
    const isSystemAdmin = isGlobalAdmin(adminUserId);
    const managedGroupIds = isSystemAdmin ? [] : await getManagedGroupIds(adminUserId);
    if (!isSystemAdmin && managedGroupIds.length === 0) {
        return [];
    }

    const contracts = await db
        .select({
            id: hrpContractsTable.id,
            userId: hrpContractsTable.userId,
            userName: hrpPersonNameSql(),
            groupName: groupsTable.displayName,
            type: hrpContractsTable.type,
            weeklyHours: hrpContractsTable.weeklyHours,
            hourlyRate: hrpContractsTable.hourlyRate,
            validFrom: hrpContractsTable.validFrom,
            validTo: hrpContractsTable.validTo,
        })
        .from(hrpContractsTable)
        .innerJoin(usersTable, eq(hrpContractsTable.userId, usersTable.id))
        .innerJoin(groupsTable, eq(hrpContractsTable.employerGroupId, groupsTable.id))
        .where(isSystemAdmin ? undefined : inArray(hrpContractsTable.employerGroupId, managedGroupIds))
        .orderBy(desc(hrpContractsTable.validFrom), groupsTable.displayName, hrpPersonNameSql());

    return contracts;
}

export interface EmployerGroup {
    id: string;
    name: string;
}

/**
 * Employer groups whose sick list and accounts the user may see. Same rule as getManagedContracts.
 */
export async function getManagedEmployerGroups(adminUserId: string): Promise<Array<EmployerGroup>> {
    const groups = await db
        .selectDistinct({ id: groupsTable.id, name: groupsTable.displayName })
        .from(hrpContractsTable)
        .innerJoin(groupsTable, eq(hrpContractsTable.employerGroupId, groupsTable.id));

    const managedGroupIds = isGlobalAdmin(adminUserId) ? null : new Set(await getManagedGroupIds(adminUserId));

    return groups
        .filter((group) => managedGroupIds === null || managedGroupIds.has(group.id))
        .map((group) => ({ id: group.id, name: group.name.replace(/ - Mitarbeitende$/, '') }))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/**
 * Whether the user manages the contract. Same rule as getManagedContracts.
 */
export async function canManageContract(adminUserId: string, contractId: string): Promise<boolean> {
    const contract = await db.query.hrpContractsTable.findFirst({
        where: eq(hrpContractsTable.id, contractId),
        columns: { employerGroupId: true },
    });
    if (!contract) {
        return false;
    }

    if (isGlobalAdmin(adminUserId)) {
        return true;
    }

    const managedGroupIds = await getManagedGroupIds(adminUserId);
    return managedGroupIds.includes(contract.employerGroupId);
}

/**
 * Whether the user manages a contract of the person, optionally only with the given employer.
 */
export async function canManageUser(adminUserId: string, userId: string, employerGroupId?: string): Promise<boolean> {
    if (isGlobalAdmin(adminUserId)) {
        return true;
    }

    const managedGroupIds = await getManagedGroupIds(adminUserId);
    const groupIds = employerGroupId === undefined ? managedGroupIds : managedGroupIds.filter((id) => id === employerGroupId);
    if (groupIds.length === 0) {
        return false;
    }

    const contract = await db.query.hrpContractsTable.findFirst({
        where: and(eq(hrpContractsTable.userId, userId), inArray(hrpContractsTable.employerGroupId, groupIds)),
        columns: { id: true },
    });
    return contract !== undefined;
}

export interface ContractDetails {
    id: string;
    userId: string;
    userName: string | null;
    userEmail: string;
    groupName: string;
    employerGroupId: string;
    type: string;
    weeklyHours: number | null;
    hourlyRate: string | null;
    vacationDaysPerYear: number | null;
    workingDays: Array<number> | null;
    validFrom: Date;
    validTo: Date | null;
}

export async function getContractById(contractId: string): Promise<ContractDetails | null> {
    const result = await db
        .select({
            id: hrpContractsTable.id,
            userId: hrpContractsTable.userId,
            userName: hrpPersonNameSql(),
            userEmail: usersTable.email,
            groupName: groupsTable.displayName,
            employerGroupId: hrpContractsTable.employerGroupId,
            type: hrpContractsTable.type,
            weeklyHours: hrpContractsTable.weeklyHours,
            hourlyRate: hrpContractsTable.hourlyRate,
            vacationDaysPerYear: hrpContractsTable.vacationDaysPerYear,
            workingDays: hrpContractsTable.workingDays,
            validFrom: hrpContractsTable.validFrom,
            validTo: hrpContractsTable.validTo,
        })
        .from(hrpContractsTable)
        .innerJoin(usersTable, eq(hrpContractsTable.userId, usersTable.id))
        .innerJoin(groupsTable, eq(hrpContractsTable.employerGroupId, groupsTable.id))
        .where(eq(hrpContractsTable.id, contractId))
        .limit(1);

    return result[0] ?? null;
}

export async function getLeaveAccounts(contractId: string): Promise<Array<HrpYearlyEntry>> {
    // eslint-disable-next-line no-return-await
    return await db.query.hrpLeaveAccountsTable.findMany({
        where: eq(hrpLeaveAccountsTable.contractId, contractId),
        orderBy: (table, { desc: orderDesc }) => [orderDesc(table.year)],
    });
}

/**
 * Creates or changes a leave account (Jahreskonto).
 * This function is triggered by the /api/hrp/leave-accounts endpoint.
 */
export async function upsertLeaveAccount(data: {
    id?: string;
    contractId: string;
    year: number;
    totalVacationDays: number;
    remainingDaysFromLastYear: number;
    overtimeCarryoverHours: string;
}): Promise<Array<HrpYearlyEntry>> {
    const { id, ...values } = data;

    if (id) {
        // eslint-disable-next-line no-return-await
        return await db.update(hrpLeaveAccountsTable).set(values).where(eq(hrpLeaveAccountsTable.id, id)).returning();
    } else {
        // eslint-disable-next-line no-return-await
        return await db
            .insert(hrpLeaveAccountsTable)
            .values({
                id: uuidv4(),
                ...values,
            })
            .returning();
    }
}

/**
 * Deletes a leave account.
 * This function is triggered by the /api/hrp/leave-accounts endpoint.
 */
export async function deleteLeaveAccount(id: string): Promise<Array<HrpYearlyEntry>> {
    // eslint-disable-next-line no-return-await
    return await db.delete(hrpLeaveAccountsTable).where(eq(hrpLeaveAccountsTable.id, id)).returning();
}

/**
 * Target hours of a month from the working days of the contract.
 */
// eslint-disable-next-line @typescript-eslint/require-await
export async function calculateTargetHoursForMonth(
    contract: { weeklyHours: number | null; workingDays: Array<number> | null },
    year: number,
    month: number,
): Promise<number> {
    const workingDays = contract.workingDays || [1, 2, 3, 4, 5]; // Mon–Fri
    const weeklyHours = contract.weeklyHours || 0;

    const daysPerWeek = workingDays.length;
    if (daysPerWeek === 0) {
        return 0;
    }

    const hoursPerDay = weeklyHours / daysPerWeek;

    let workDaysInMonth = 0;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const dayOfWeek = date.getDay();
        // getDay() starts with Sunday = 0, workingDays uses 1–7 for Mon–Sun.
        const dayMapping = dayOfWeek === 0 ? 7 : dayOfWeek;

        if (workingDays.includes(dayMapping)) {
            workDaysInMonth++;
        }
    }

    return workDaysInMonth * hoursPerDay;
}

export async function getHolidayConfigs(contractIds: Array<string>, year: number): Promise<Array<HrpHolidayConfigEntry>> {
    return db
        .select()
        .from(hrpHolidayConfigsTable)
        .where(
            and(inArray(hrpHolidayConfigsTable.contractId, contractIds), sql`EXTRACT(YEAR FROM ${hrpHolidayConfigsTable.date}) = ${year}`),
        );
}

export async function getHolidayConfigById(id: string): Promise<HrpHolidayConfigEntry | null> {
    return (await db.query.hrpHolidayConfigsTable.findFirst({ where: eq(hrpHolidayConfigsTable.id, id) })) ?? null;
}

/**
 * Whether the entries to be billed belong to the person and the absences to their hourly contracts with this employer.
 */
export async function belongToContractUser(contractId: string, eventLogIds: Array<string>, absenceIds: Array<string>): Promise<boolean> {
    const contract = await db.query.hrpContractsTable.findFirst({
        where: eq(hrpContractsTable.id, contractId),
        columns: { userId: true, employerGroupId: true },
    });
    if (!contract) {
        return false;
    }

    const uniqueLogIds = [...new Set(eventLogIds)];
    if (uniqueLogIds.length > 0) {
        const logs = await db
            .select({ id: hrpEventLogTable.id })
            .from(hrpEventLogTable)
            .where(and(inArray(hrpEventLogTable.id, uniqueLogIds), eq(hrpEventLogTable.userId, contract.userId)));
        if (logs.length !== uniqueLogIds.length) {
            return false;
        }
    }

    const uniqueAbsenceIds = [...new Set(absenceIds)];
    if (uniqueAbsenceIds.length > 0) {
        const absences = await db
            .select({ id: hrpAbsencesTable.id })
            .from(hrpAbsencesTable)
            .innerJoin(hrpContractsTable, eq(hrpAbsencesTable.contractId, hrpContractsTable.id))
            .where(
                and(
                    inArray(hrpAbsencesTable.id, uniqueAbsenceIds),
                    eq(hrpContractsTable.userId, contract.userId),
                    eq(hrpContractsTable.employerGroupId, contract.employerGroupId),
                    eq(hrpContractsTable.type, 'hourly'),
                ),
            );
        if (absences.length !== uniqueAbsenceIds.length) {
            return false;
        }
    }

    return true;
}

export async function getHolidaysWithConfigs(
    contractIds: Array<string>,
    year: number,
): Promise<Array<HrpPublicHolidayEntry & { config?: HrpHolidayConfigEntry }>> {
    const globalHolidays = await db.query.hrpPublicHolidaysTable.findMany({
        where: eq(hrpPublicHolidaysTable.year, year),
    });

    const configs = await getHolidayConfigs(contractIds, year);
    const configMap = new Map(configs.map((c) => [c.date, c]));

    return globalHolidays.map((h) => ({
        ...h,
        config: configMap.get(h.date),
    }));
}

/**
 * Creates or changes how a contract handles a public holiday.
 * This function is triggered by the server action of the same name in lib/hrp/adminServerActions.ts.
 */
export async function upsertHolidayConfig(data: {
    id?: string;
    contractId: string;
    date: string;
    strategy: 'off' | 'work_required' | 'credited';
    status?: 'open' | 'taken' | 'expired' | 'none';
    compensatoryAbsenceId?: string | null;
    comment?: string;
}): Promise<{ success: boolean; data?: HrpHolidayConfigEntry; error?: string }> {
    if (!data.contractId) {
        return { success: false, error: 'Contract ID is required' };
    }
    const { id, ...values } = data;
    if (values.strategy === 'off') {
        values.status = 'none';
    }
    try {
        if (id) {
            const result = (await db.update(hrpHolidayConfigsTable).set(values).where(eq(hrpHolidayConfigsTable.id, id)).returning())[0];
            if (!result) {
                return { success: false, error: 'Holiday config not found' };
            }
            return { success: true, data: result };
        } else {
            const result = (
                await db
                    .insert(hrpHolidayConfigsTable)
                    .values({
                        id: uuidv4(),
                        ...values,
                    })
                    .returning()
            )[0];
            if (!result) {
                return { success: false, error: 'Holiday config could not be created' };
            }
            return { success: true, data: result };
        }
    } catch (e) {
        // eslint-disable-next-line no-console
        console.error('Error in upsertHolidayConfig:', e);
        return { success: false, error: 'Database error' };
    }
}

// ==========================================
// Hourly Forecasts
// ==========================================
export async function getForecastForContract(
    contractId: string,
    year: number,
    month: number,
): Promise<HrpPayrollHourlyForecastEntry | null> {
    // The plan may sit on another version of the contract.
    const chainIds = await getContractChainIds(contractId);
    const rows = await db
        .select()
        .from(hrpPayrollHourlyForecastsTable)
        .where(
            and(
                inArray(hrpPayrollHourlyForecastsTable.contractId, chainIds),
                eq(hrpPayrollHourlyForecastsTable.year, year),
                eq(hrpPayrollHourlyForecastsTable.month, month),
            ),
        );

    return rows.find((row) => row.contractId === contractId) ?? rows[0] ?? null;
}

export interface ForecastPlanRow {
    contractId: string;
    userId: string;
    userName: string;
    validTo: Date | null;
    plannedHours: string | null;
    // Forecast stored in the finished payroll, null while the month is open.
    finalizedHours: string | null;
}

/**
 * Café staff with an hourly contract that overlaps the 23rd to the end of the month, one row per person.
 */
export async function getForecastPlanRows(year: number, month: number): Promise<Array<ForecastPlanRow>> {
    const { from, to } = getForecastWindow(year, month);
    const contracts = await db
        .select({
            contractId: hrpContractsTable.id,
            userId: hrpContractsTable.userId,
            displayName: hrpPersonNameSql(),
            username: usersTable.username,
            validTo: hrpContractsTable.validTo,
        })
        .from(hrpContractsTable)
        .innerJoin(usersTable, eq(hrpContractsTable.userId, usersTable.id))
        .where(
            and(
                eq(hrpContractsTable.employerGroupId, HRP_EMPLOYER_GROUP_IDS.gastro),
                eq(hrpContractsTable.type, 'hourly'),
                sql`${hrpContractsTable.validFrom}::date <= ${to}::date`,
                or(isNull(hrpContractsTable.validTo), sql`${hrpContractsTable.validTo}::date >= ${from}::date`),
            ),
        )
        .orderBy(desc(hrpContractsTable.validFrom));

    // Newest contract version wins.
    const latestByUser = new Map<string, (typeof contracts)[number]>();
    for (const contract of contracts) {
        if (!latestByUser.has(contract.userId)) {
            latestByUser.set(contract.userId, contract);
        }
    }
    if (latestByUser.size === 0) {
        return [];
    }
    const userIds = [...latestByUser.keys()];
    const gastroUserCondition = and(
        eq(hrpContractsTable.employerGroupId, HRP_EMPLOYER_GROUP_IDS.gastro),
        inArray(hrpContractsTable.userId, userIds),
    );

    const [forecasts, payrolls] = await Promise.all([
        db
            .select({
                userId: hrpContractsTable.userId,
                contractId: hrpPayrollHourlyForecastsTable.contractId,
                forecastedHours: hrpPayrollHourlyForecastsTable.forecastedHours,
            })
            .from(hrpPayrollHourlyForecastsTable)
            .innerJoin(hrpContractsTable, eq(hrpPayrollHourlyForecastsTable.contractId, hrpContractsTable.id))
            .where(
                and(gastroUserCondition, eq(hrpPayrollHourlyForecastsTable.year, year), eq(hrpPayrollHourlyForecastsTable.month, month)),
            ),
        db
            .select({ userId: hrpContractsTable.userId, forecastedHours: hrpPayrollHourlyTable.forecastedHoursLateMonth })
            .from(hrpPayrollHourlyTable)
            .innerJoin(hrpContractsTable, eq(hrpPayrollHourlyTable.contractId, hrpContractsTable.id))
            .where(and(gastroUserCondition, eq(hrpPayrollHourlyTable.year, year), eq(hrpPayrollHourlyTable.month, month))),
    ]);

    return [...latestByUser.values()]
        .map((contract) => {
            const userForecasts = forecasts.filter((f) => f.userId === contract.userId);
            const forecast = userForecasts.find((f) => f.contractId === contract.contractId) ?? userForecasts[0];
            const payroll = payrolls.find((p) => p.userId === contract.userId);

            return {
                contractId: contract.contractId,
                userId: contract.userId,
                userName: contract.displayName?.trim() || contract.username,
                validTo: contract.validTo,
                plannedHours: forecast?.forecastedHours ?? null,
                finalizedHours: payroll === undefined ? null : (payroll.forecastedHours ?? '0.00'),
            };
        })
        .sort((a, b) => a.userName.localeCompare(b.userName, 'de'));
}

/**
 * Stores the planned hours. Keeps one row per person and month, also across contract versions.
 * This function is triggered by the /api/hrp/admin/forecasts endpoint.
 */
export async function saveForecastPlan({
    year,
    month,
    changes,
    actor,
}: {
    year: number;
    month: number;
    changes: Array<{ row: ForecastPlanRow; hours: string | null }>;
    actor: HrpAdminActor;
}): Promise<void> {
    const { label } = getForecastWindow(year, month);

    await db.transaction(async (tx) => {
        for (const { row, hours } of changes) {
            const chain = await tx
                .select({ id: hrpContractsTable.id })
                .from(hrpContractsTable)
                .where(and(eq(hrpContractsTable.userId, row.userId), eq(hrpContractsTable.employerGroupId, HRP_EMPLOYER_GROUP_IDS.gastro)));
            const chainIds = chain.map((c) => c.id);

            const billed = await tx
                .select({ id: hrpPayrollHourlyTable.id })
                .from(hrpPayrollHourlyTable)
                .where(
                    and(
                        inArray(hrpPayrollHourlyTable.contractId, chainIds),
                        eq(hrpPayrollHourlyTable.year, year),
                        eq(hrpPayrollHourlyTable.month, month),
                    ),
                )
                .limit(1);
            if (billed.length > 0) {
                throw new HrpValidationError(`${row.userName} wurde für diesen Monat bereits abgerechnet.`);
            }

            await tx
                .delete(hrpPayrollHourlyForecastsTable)
                .where(
                    and(
                        inArray(hrpPayrollHourlyForecastsTable.contractId, chainIds),
                        eq(hrpPayrollHourlyForecastsTable.year, year),
                        eq(hrpPayrollHourlyForecastsTable.month, month),
                    ),
                );
            if (hours !== null) {
                await tx
                    .insert(hrpPayrollHourlyForecastsTable)
                    .values({ id: uuidv4(), contractId: row.contractId, year, month, forecastedHours: hours });
            }

            await tx.insert(logsTable).values({
                id: uuidv4(),
                userId: actor.userId,
                ipAddress: actor.ipAddress,
                eventType: 'hrp.forecast.update',
                affectedUserId: row.userId,
                affectedGroupId: HRP_EMPLOYER_GROUP_IDS.gastro,
                description: `Geplante Stunden ${label} für Vertrag ${row.contractId}: ${row.plannedHours ?? 'keine'} -> ${hours ?? 'keine'}`,
            });
        }
    });
}

/**
 * Finalizes the hourly payroll of a month and marks its bookings and absences as billed.
 * This function is triggered by the server action of the same name in lib/hrp/adminServerActions.ts.
 */
export async function createPayrollHourly(data: {
    contractId: string;
    year: number;
    month: number;
    recordedHours: string;
    forecastedHours: string;
    forecastedAbsenceHours: string;
    correctionFromPrevMonth: string;
    finalPayoutHours: string;
    eventLogIds: Array<string>;
    absenceIds?: Array<string>;
}): Promise<string> {
    if (!(await canViewPayroll())) {
        throw new Error('Not allowed to manage payrolls');
    }

    const contract = await db.query.hrpContractsTable.findFirst({ where: eq(hrpContractsTable.id, data.contractId) });

    // eslint-disable-next-line no-return-await
    return await db.transaction(async (tx) => {
        const id = uuidv4();
        const now = new Date();

        // Billed absences keep the daily average shown in the payroll.
        if (contract && isCafeHourlyContract(contract) && data.absenceIds && data.absenceIds.length > 0) {
            await storeAverageHours(tx, contract, data.absenceIds);
        }

        await tx.insert(hrpPayrollHourlyTable).values({
            id,
            contractId: data.contractId,
            year: data.year,
            month: data.month,
            recordedHours: data.recordedHours,
            forecastedHoursLateMonth: data.forecastedHours,
            forecastedAbsenceHours: data.forecastedAbsenceHours,
            correctionFromPrevMonth: data.correctionFromPrevMonth,
            finalPayoutHours: data.finalPayoutHours,
            status: 'finalized',
            finalizedAt: now,
        });

        if (data.eventLogIds.length > 0) {
            await tx
                .update(hrpEventLogTable)
                .set({
                    abgerechnet: true,
                    abgerechnet_date: now,
                })
                .where(inArray(hrpEventLogTable.id, data.eventLogIds));
        }

        if (data.absenceIds && data.absenceIds.length > 0) {
            await tx
                .update(hrpAbsencesTable)
                .set({
                    abgerechnet_date: now,
                })
                .where(inArray(hrpAbsencesTable.id, data.absenceIds));
        }

        return id;
    });
}

export interface ReopenedPayrollHourly {
    year: number;
    month: number;
    eventLogCount: number;
    absenceCount: number;
}

const payrollMonthLabel = (year: number, month: number): string =>
    new Date(year, month, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

/**
 * Deletes an hourly payroll and marks its entries as unbilled again.
 * This function is triggered by the /api/hrp/admin/payroll/reopen endpoint.
 */
export async function reopenPayrollHourly(
    payrollId: string,
    actor: Pick<HrpAdminActor, 'userId' | 'ipAddress'>,
): Promise<ReopenedPayrollHourly> {
    // eslint-disable-next-line no-return-await
    return await db.transaction(async (tx) => {
        const [payroll] = await tx.select().from(hrpPayrollHourlyTable).where(eq(hrpPayrollHourlyTable.id, payrollId)).for('update');
        if (payroll === undefined) {
            throw new HrpValidationError('Die Abrechnung wurde nicht gefunden. Vielleicht wurde sie bereits wieder geöffnet.');
        }
        if (payroll.finalizedAt === null) {
            throw new HrpValidationError('Die Abrechnung hat kein Abschlussdatum, ihre Einträge lassen sich nicht zuordnen.');
        }

        const [contract] = await tx
            .select({ userId: hrpContractsTable.userId, employerGroupId: hrpContractsTable.employerGroupId })
            .from(hrpContractsTable)
            .where(eq(hrpContractsTable.id, payroll.contractId));
        if (contract === undefined) {
            throw new HrpValidationError('Der Vertrag der Abrechnung wurde nicht gefunden.');
        }

        const chainIds = (
            await tx
                .select({ id: hrpContractsTable.id })
                .from(hrpContractsTable)
                .where(and(eq(hrpContractsTable.userId, contract.userId), eq(hrpContractsTable.employerGroupId, contract.employerGroupId)))
        ).map((c) => c.id);

        // The next month corrects the forecasts of this one.
        const [later] = await tx
            .select({ year: hrpPayrollHourlyTable.year, month: hrpPayrollHourlyTable.month })
            .from(hrpPayrollHourlyTable)
            .where(
                and(
                    inArray(hrpPayrollHourlyTable.contractId, chainIds),
                    or(
                        gt(hrpPayrollHourlyTable.year, payroll.year),
                        and(eq(hrpPayrollHourlyTable.year, payroll.year), gt(hrpPayrollHourlyTable.month, payroll.month)),
                    ),
                ),
            )
            .orderBy(desc(hrpPayrollHourlyTable.year), desc(hrpPayrollHourlyTable.month))
            .limit(1);
        if (later !== undefined) {
            throw new HrpValidationError(
                `Für ${payrollMonthLabel(later.year, later.month)} gibt es bereits eine Abrechnung. Öffne zuerst die neueren Abrechnungen wieder.`,
            );
        }

        // Billed entries carry finalizedAt as their billing date.
        const eventLogs = await tx
            .update(hrpEventLogTable)
            .set({ abgerechnet: false, abgerechnet_date: null })
            .where(and(eq(hrpEventLogTable.userId, contract.userId), eq(hrpEventLogTable.abgerechnet_date, payroll.finalizedAt)))
            .returning({ id: hrpEventLogTable.id });

        const absences = await tx
            .update(hrpAbsencesTable)
            .set({ abgerechnet_date: null })
            .where(and(inArray(hrpAbsencesTable.contractId, chainIds), eq(hrpAbsencesTable.abgerechnet_date, payroll.finalizedAt)))
            .returning({ id: hrpAbsencesTable.id });

        await tx.delete(hrpPayrollHourlyTable).where(eq(hrpPayrollHourlyTable.id, payroll.id));

        const finalizedAt = new Intl.DateTimeFormat('de-DE', {
            dateStyle: 'medium',
            timeStyle: 'medium',
            timeZone: 'Europe/Berlin',
        }).format(payroll.finalizedAt);
        await tx.insert(logsTable).values({
            id: uuidv4(),
            userId: actor.userId,
            ipAddress: actor.ipAddress,
            eventType: 'hrp.payroll.reopen',
            affectedUserId: contract.userId,
            affectedGroupId: contract.employerGroupId,
            description:
                `Abrechnung ${payrollMonthLabel(payroll.year, payroll.month)} (Vertrag ${payroll.contractId}, abgeschlossen am ${finalizedAt}) wieder geöffnet. ` +
                `Gelöschte Werte: erfasst ${payroll.recordedHours} h, geplant ${payroll.forecastedHoursLateMonth} h, ` +
                `Urlaub bis Monatsende ${payroll.forecastedAbsenceHours} h, Korrektur Vormonat ${payroll.correctionFromPrevMonth} h, ` +
                `Auszahlung ${payroll.finalPayoutHours} h. Wieder offen: ${eventLogs.length} Buchungen, ${absences.length} Abwesenheiten.`,
        });

        return { year: payroll.year, month: payroll.month, eventLogCount: eventLogs.length, absenceCount: absences.length };
    });
}

export async function getPreviousPayrollHourly(contractId: string, year: number, month: number): Promise<HrpMonthlyPayrollEntry | null> {
    let prevYear = year;
    let prevMonth = month - 1;
    if (prevMonth < 0) {
        prevMonth = 11;
        prevYear -= 1;
    }

    const contract = await db.query.hrpContractsTable.findFirst({
        where: eq(hrpContractsTable.id, contractId),
    });
    if (!contract) {
        return null;
    }

    // After a contract change, the payroll of the previous month belongs to the older contract version.
    const result = await db
        .select({ payroll: hrpPayrollHourlyTable })
        .from(hrpPayrollHourlyTable)
        .innerJoin(hrpContractsTable, eq(hrpPayrollHourlyTable.contractId, hrpContractsTable.id))
        .where(
            and(
                eq(hrpContractsTable.userId, contract.userId),
                eq(hrpContractsTable.employerGroupId, contract.employerGroupId),
                eq(hrpPayrollHourlyTable.year, prevYear),
                eq(hrpPayrollHourlyTable.month, prevMonth),
            ),
        )
        .orderBy(desc(hrpPayrollHourlyTable.finalizedAt))
        .limit(1);

    return result[0]?.payroll ?? null;
}

export async function getCurrentPayrollHourly(contractId: string, year: number, month: number): Promise<HrpMonthlyPayrollEntry | null> {
    const result = await db
        .select()
        .from(hrpPayrollHourlyTable)
        .where(
            and(
                eq(hrpPayrollHourlyTable.contractId, contractId),
                eq(hrpPayrollHourlyTable.year, year),
                eq(hrpPayrollHourlyTable.month, month),
            ),
        )
        .limit(1);

    return result[0] ?? null;
}

export async function getAllPayrollHourly(): Promise<Array<HrpMonthlyPayrollEntry & { userName: string | null }>> {
    if (!(await canViewPayroll())) {
        return [];
    }

    const results = await db
        .select({
            payroll: hrpPayrollHourlyTable,
            userName: hrpPersonNameSql(),
        })
        .from(hrpPayrollHourlyTable)
        .innerJoin(hrpContractsTable, eq(hrpPayrollHourlyTable.contractId, hrpContractsTable.id))
        .innerJoin(usersTable, eq(hrpContractsTable.userId, usersTable.id))
        .orderBy(desc(hrpPayrollHourlyTable.year), desc(hrpPayrollHourlyTable.month), desc(hrpPayrollHourlyTable.finalizedAt));

    return results.map((r) => ({
        ...r.payroll,
        userName: r.userName,
    }));
}

export async function getUnbilledAbsences(contractId: string, upToDate: Date): Promise<Array<HrpAbsenceEntry>> {
    // eslint-disable-next-line no-return-await
    return await db
        .select()
        .from(hrpAbsencesTable)
        .where(
            and(
                eq(hrpAbsencesTable.contractId, contractId),
                isNull(hrpAbsencesTable.abgerechnet_date),
                isNull(hrpAbsencesTable.deletedAt),
                lte(hrpAbsencesTable.date, format(upToDate, 'yyyy-MM-dd')),
            ),
        )
        .orderBy(desc(hrpAbsencesTable.date));
}

/**
 * Unbilled absences up to the day from the person's hourly contracts with this employer.
 */
export async function getUnbilledHourlyAbsences(contractId: string, upToDate: Date): Promise<Array<HrpAbsenceEntry>> {
    const chainIds = await getContractChainIds(contractId);
    const results = await db
        .select({
            absence: hrpAbsencesTable,
        })
        .from(hrpAbsencesTable)
        .innerJoin(hrpContractsTable, eq(hrpAbsencesTable.contractId, hrpContractsTable.id))
        .where(
            and(
                inArray(hrpAbsencesTable.contractId, chainIds),
                eq(hrpContractsTable.type, 'hourly'),
                isNull(hrpAbsencesTable.abgerechnet_date),
                isNull(hrpAbsencesTable.deletedAt),
                lte(hrpAbsencesTable.date, format(upToDate, 'yyyy-MM-dd')),
            ),
        )
        .orderBy(desc(hrpAbsencesTable.date));

    return results.map((r) => r.absence);
}

/**
 * Unbilled forecast absences from and to (YYYY-MM-DD).
 */
export async function getForecastAbsences(contractId: string, from: string, to: string): Promise<Array<HrpAbsenceEntry>> {
    const chainIds = await getContractChainIds(contractId);
    const results = await db
        .select({ absence: hrpAbsencesTable })
        .from(hrpAbsencesTable)
        .innerJoin(hrpContractsTable, eq(hrpAbsencesTable.contractId, hrpContractsTable.id))
        .where(
            and(
                inArray(hrpAbsencesTable.contractId, chainIds),
                eq(hrpContractsTable.type, 'hourly'),
                inArray(hrpAbsencesTable.type, FORECAST_ABSENCE_TYPES),
                isNull(hrpAbsencesTable.abgerechnet_date),
                isNull(hrpAbsencesTable.deletedAt),
                gte(hrpAbsencesTable.date, from),
                lte(hrpAbsencesTable.date, to),
            ),
        )
        .orderBy(asc(hrpAbsencesTable.date));

    return results.map((r) => r.absence);
}

export async function getUnbilledLogs(
    userId: string,
    contractId: string,
    upToDate: Date,
    previousVersionsSince: Date,
): Promise<Array<HrpEventLogEntry>> {
    // Open bookings of older contract versions too, otherwise they would never be billed after a change.
    const previousVersionIds = (await getContractChainIds(contractId)).filter((id) => id !== contractId);
    const contractCondition =
        previousVersionIds.length > 0
            ? or(
                  eq(hrpEventLogTable.contractId, contractId),
                  and(
                      inArray(hrpEventLogTable.contractId, previousVersionIds),
                      gte(hrpEventLogTable.loggedTimestamp, previousVersionsSince),
                  ),
              )
            : eq(hrpEventLogTable.contractId, contractId);

    // eslint-disable-next-line no-return-await
    return await db
        .select()
        .from(hrpEventLogTable)
        .where(
            and(
                eq(hrpEventLogTable.userId, userId),
                contractCondition,
                eq(hrpEventLogTable.abgerechnet, false),
                isNull(hrpEventLogTable.abgerechnet_date),
                isNull(hrpEventLogTable.deletedAt),
                lt(hrpEventLogTable.loggedTimestamp, upToDate),
            ),
        )
        .orderBy(desc(hrpEventLogTable.loggedTimestamp));
}

/**
 * Ends the contract on the given day.
 * This function is triggered by the /api/hrp/contracts/[id] endpoint.
 */
export async function terminateContract(contractId: string, terminationDate: Date): Promise<Array<HrpContractEntry>> {
    return db.update(hrpContractsTable).set({ validTo: terminationDate }).where(eq(hrpContractsTable.id, contractId)).returning();
}

export async function getPayrollFixedEntries(contractId: string, year: number): Promise<Array<HrpMonthlyFixedEntry>> {
    return db.query.hrpPayrollFixedTable.findMany({
        where: and(eq(hrpPayrollFixedTable.contractId, contractId), eq(hrpPayrollFixedTable.year, year)),
        orderBy: (table, { asc: ascCallback }) => [ascCallback(table.month)],
    });
}

export async function getPayrollFixedEntriesForUser(userId: string, year: number): Promise<Array<HrpMonthlyFixedEntry>> {
    return db
        .select({
            payroll: hrpPayrollFixedTable,
        })
        .from(hrpPayrollFixedTable)
        .innerJoin(hrpContractsTable, eq(hrpPayrollFixedTable.contractId, hrpContractsTable.id))
        .where(and(eq(hrpContractsTable.userId, userId), eq(hrpPayrollFixedTable.year, year)))
        .orderBy(asc(hrpPayrollFixedTable.month))
        .then((res) => res.map((r) => r.payroll));
}

export async function upsertPayrollFixedEntry(data: {
    id?: string;
    contractId: string;
    year: number;
    month: number;
    targetHours: string;
    actualWorkHours: string;
    approvedOvertime: string;
    creditedHours: string;
    status?: string;
}): Promise<Array<HrpMonthlyFixedEntry>> {
    const { id, ...values } = data;
    if (id) {
        return db
            .update(hrpPayrollFixedTable)
            .set({ ...values, finalizedAt: values.status === 'finalized' ? new Date() : null })
            .where(eq(hrpPayrollFixedTable.id, id))
            .returning();
    } else {
        return db
            .insert(hrpPayrollFixedTable)
            .values({
                id: uuidv4(),
                ...values,
                finalizedAt: values.status === 'finalized' ? new Date() : null,
            })
            .returning();
    }
}

/**
 * Recalculates the fixed-salary payroll of a month from the bookings.
 * This function is triggered by the recalculatePayrollFixedForUserAtDate server action in lib/hrp/adminServerActions.ts.
 */
export async function recalculatePayrollFixed(contractId: string, year: number, month: number): Promise<void> {
    const contract = await db.query.hrpContractsTable.findFirst({
        where: eq(hrpContractsTable.id, contractId),
    });

    if (!contract) {
        throw new Error('Vertrag nicht gefunden');
    }

    const dailyLogs = await db.query.hrpEventLogTable.findMany({
        where: and(
            eq(hrpEventLogTable.userId, contract.userId),
            gte(hrpEventLogTable.loggedTimestamp, new Date(year, month, 1, 0, 0, 0)),
            lt(hrpEventLogTable.loggedTimestamp, new Date(year, month + 1, 1, 0, 0, 0)),
            isNull(hrpEventLogTable.deletedAt),
        ),
    });

    const groupedLogs = groupEntriesByWorkday(dailyLogs);

    let actualWorkHoursMinutes = 0;

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, month, d);
        const dateStr = format(date, 'yyyy-MM-dd');

        const dayLogs = groupedLogs[dateStr] || [];
        const absences = await getAbsences(contractId, dateStr, dateStr);

        const dayEntries: DayEntries = [
            ...dayLogs,
            ...absences.map((a) => ({
                id: a.id,
                entryType: 'absence',
                loggedTimestamp: a.date,
                absence: a,
            })),
        ] as DayEntries;

        const stats = computeDayStats(
            dayEntries,
            { weeklyHours: contract.weeklyHours, workingDays: contract.workingDays, type: contract.type },
            date,
        );
        actualWorkHoursMinutes += stats.netMinutes;
    }

    const actualWorkHours = actualWorkHoursMinutes / 60;
    const targetHours = await calculateTargetHoursForMonth(contract, year, month);

    // Not checked yet whether public holidays are handled correctly here. actualWorkHours matches the UI.
    const creditedHours = actualWorkHours - targetHours;

    const existing = await db.query.hrpPayrollFixedTable.findFirst({
        where: and(
            eq(hrpPayrollFixedTable.contractId, contractId),
            eq(hrpPayrollFixedTable.year, year),
            eq(hrpPayrollFixedTable.month, month),
        ),
    });

    await upsertPayrollFixedEntry({
        id: existing?.id,
        contractId,
        year,
        month,
        targetHours: targetHours.toFixed(6),
        actualWorkHours: actualWorkHours.toFixed(6),
        approvedOvertime: '0.000000', // Manual approval is not built yet
        creditedHours: creditedHours.toFixed(6),
        status: 'open',
    });
}

export async function recalculatePayrollFixedForUserAtDate(userId: string, year: number, month: number): Promise<void> {
    const targetDate = new Date(year, month, 1);
    const contractForMonth = await getContractAtDate(userId, targetDate);
    if (!contractForMonth) {
        throw new Error('Kein gültiger Vertrag für diesen Monat gefunden');
    }
    await recalculatePayrollFixed(contractForMonth.contractId, year, month);
}

/**
 * Sets the status of past public holidays from their strategy and the booked absences.
 * This function is triggered by the /api/hrp/admin/holidays/update-status endpoint.
 */
export async function updateAllHolidayStatuses(): Promise<void> {
    const pastHolidays = await db
        .select()
        .from(hrpHolidayConfigsTable)
        .where(and(lt(hrpHolidayConfigsTable.date, new Date().toISOString().split('T')[0]!), eq(hrpHolidayConfigsTable.status, 'none')));

    for (const holiday of pastHolidays) {
        const existingAbsence = await db
            .select()
            .from(hrpAbsencesTable)
            .where(
                and(
                    eq(hrpAbsencesTable.date, holiday.date),
                    eq(hrpAbsencesTable.contractId, holiday.contractId),
                    eq(hrpAbsencesTable.type, 'compensatory_day'),
                ),
            )
            .limit(1);

        if (existingAbsence.length > 0) {
            await db
                .update(hrpHolidayConfigsTable)
                .set({ status: 'taken', compensatoryAbsenceId: existingAbsence[0]!.id })
                .where(eq(hrpHolidayConfigsTable.id, holiday.id));
        } else if (holiday.strategy === 'off') {
            await db.update(hrpHolidayConfigsTable).set({ status: 'none' }).where(eq(hrpHolidayConfigsTable.id, holiday.id));
        } else if (holiday.strategy === 'work_required') {
            const innerExistingAbsence = await db
                .select()
                .from(hrpAbsencesTable)
                .where(
                    and(
                        eq(hrpAbsencesTable.date, holiday.date),
                        eq(hrpAbsencesTable.contractId, holiday.contractId),
                        eq(hrpAbsencesTable.type, 'compensatory_day'),
                    ),
                )
                .limit(1);

            if (innerExistingAbsence.length > 0) {
                await db
                    .update(hrpHolidayConfigsTable)
                    .set({ status: 'taken', compensatoryAbsenceId: innerExistingAbsence[0]!.id })
                    .where(eq(hrpHolidayConfigsTable.id, holiday.id));
            } else {
                // Expires after 7 days.
                const sevenDaysAgo = new Date();
                sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
                if (new Date(holiday.date) < sevenDaysAgo) {
                    await db.update(hrpHolidayConfigsTable).set({ status: 'expired' }).where(eq(hrpHolidayConfigsTable.id, holiday.id));
                } else {
                    await db.update(hrpHolidayConfigsTable).set({ status: 'none' }).where(eq(hrpHolidayConfigsTable.id, holiday.id));
                }
            }
        } else if (holiday.strategy === 'credited') {
            const innerExistingAbsence = await db
                .select()
                .from(hrpAbsencesTable)
                .where(
                    and(
                        eq(hrpAbsencesTable.date, holiday.date),
                        eq(hrpAbsencesTable.contractId, holiday.contractId),
                        eq(hrpAbsencesTable.type, 'holiday'),
                    ),
                )
                .limit(1);

            if (innerExistingAbsence.length > 0) {
                await db
                    .update(hrpHolidayConfigsTable)
                    .set({ status: 'taken', compensatoryAbsenceId: innerExistingAbsence[0]!.id })
                    .where(eq(hrpHolidayConfigsTable.id, holiday.id));
            } else {
                await db.update(hrpHolidayConfigsTable).set({ status: 'none' }).where(eq(hrpHolidayConfigsTable.id, holiday.id));
            }
        } else {
            // Past holidays with another strategy count as taken.
            await db.update(hrpHolidayConfigsTable).set({ status: 'taken' }).where(eq(hrpHolidayConfigsTable.id, holiday.id));
        }
    }
}

/**
 * Books a public holiday as absence and marks it as taken.
 * This function is triggered by the server action of the same name in lib/hrp/adminServerActions.ts.
 */
export async function bookHoliday(holidayId: string, userId: string, contractId: string, date: string): Promise<void> {
    const contract = await db.query.hrpContractsTable.findFirst({ where: eq(hrpContractsTable.id, contractId) });
    // Only hourly Café contracts get hours, others keep the default 0.
    const hoursValue =
        contract && usesAverageHours(contract, 'holiday')
            ? (await getAbsenceHoursByMonth(contract, 'holiday', [date.slice(0, 7)])).get(date.slice(0, 7))
            : undefined;

    const absenceId = uuidv4();
    await db.insert(hrpAbsencesTable).values({
        id: absenceId,
        contractId,
        date,
        type: 'holiday',
        hoursValue,
    });

    const d = new Date(date);
    await recalculatePayrollFixedForUserAtDate(userId, d.getFullYear(), d.getMonth());

    await db
        .update(hrpHolidayConfigsTable)
        .set({ status: 'taken', compensatoryAbsenceId: absenceId })
        .where(eq(hrpHolidayConfigsTable.id, holidayId));
}
