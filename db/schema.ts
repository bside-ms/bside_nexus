import {
    boolean,
    date,
    decimal,
    index,
    integer,
    json,
    jsonb,
    pgTable,
    primaryKey,
    real,
    text,
    timestamp,
    uniqueIndex,
    varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm/sql';

// General
export type Group = typeof groupsTable.$inferSelect;
export type User = typeof usersTable.$inferSelect;
export type MemberEntry = typeof membersTable.$inferSelect;
export type LogEntry = typeof logsTable.$inferSelect;

// Arbeitszeiterfassung
export type HrpEventLogEntry = typeof hrpEventLogTable.$inferSelect;
export type HrpContractEntry = typeof hrpContractsTable.$inferSelect;
export type HrpYearlyEntry = typeof hrpLeaveAccountsTable.$inferSelect;
export type HrpAbsenceEntry = typeof hrpAbsencesTable.$inferSelect;
export type HrpDailyEntry = typeof hrpDailyRecordTable.$inferSelect;
export type HrpMonthlyPayrollEntry = typeof hrpPayrollHourlyTable.$inferSelect;
export type HrpMonthlyFixedEntry = typeof hrpPayrollFixedTable.$inferSelect;
export type HrpPublicHolidayEntry = typeof hrpPublicHolidaysTable.$inferSelect;
export type HrpHolidayConfigEntry = typeof hrpHolidayConfigsTable.$inferSelect;
export type HrpPayrollHourlyForecastEntry = typeof hrpPayrollHourlyForecastsTable.$inferSelect;

// Einladungen
export type InvitationTypeEntry = typeof invitationTypesTable.$inferSelect;
export type InvitationEntry = typeof invitationsTable.$inferSelect;

// Schlüsselverwaltung
export type UserProfileEntry = typeof userProfilesTable.$inferSelect;
export type KeySafeCodeEntry = typeof keySafeCodesTable.$inferSelect;
export type KeysBaseEntry = typeof keysBaseTable.$inferSelect;
export type KeyProtocolEntry = typeof keyProtocolsTable.$inferSelect;
export type KeyProtocolItemEntry = typeof keyProtocolItemsTable.$inferSelect;
export type KeyProtocolFileEntry = typeof keyProtocolFilesTable.$inferSelect;

// Anträge
export type RequestEntry = typeof requestsTable.$inferSelect;
export type RequestEventEntry = typeof requestEventsTable.$inferSelect;
export type RequestApprovalEntry = typeof requestApprovalsTable.$inferSelect;
export type RequestLinkEntry = typeof requestLinksTable.$inferSelect;
export type RequestNotificationEntry = typeof requestNotificationsTable.$inferSelect;
export type RequestApproverListEntry = typeof requestApproverListsTable.$inferSelect;
export type RequestApprovalRuleEntry = typeof requestApprovalRulesTable.$inferSelect;

export const groupsTable = pgTable('groups', {
    id: varchar({ length: 255 }).primaryKey(),
    name: varchar({ length: 255 }).notNull(),
    path: varchar({ length: 255 }).notNull(),
    groupType: varchar({ length: 255 }).notNull(),
    categoryName: varchar({ length: 255 }).notNull(),
    displayName: varchar({ length: 255 }).notNull(),
    description: text(),
    wikiLink: varchar({ length: 255 }),
    websiteLink: varchar({ length: 255 }),
    memberGroup: varchar({ length: 255 }),
    adminGroup: varchar({ length: 255 }),
    parentGroup: varchar({ length: 255 }),
    parentAdminsManage: boolean().notNull().default(false),
    hidden: boolean().notNull().default(false),
    status: varchar({ length: 50 }).notNull().default('active'),
    includedGroups: varchar({ length: 255 })
        .array()
        .notNull()
        .default(sql`'{}'`),
    deletedAt: timestamp(),
});

export const usersTable = pgTable('users', {
    id: varchar({ length: 255 }).primaryKey(),
    username: varchar({ length: 255 }).notNull(),
    displayName: varchar({ length: 255 }),
    email: varchar({ length: 255 }).notNull(),
    enabled: boolean().default(false).notNull(),
});

export const userProfilesTable = pgTable(
    'user_profiles',
    {
        id: varchar({ length: 255 }).primaryKey(),
        userId: varchar({ length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        // Sequential profile number for receipts
        // BY DEFAULT, so the import can keep the numbers of the old receipts.
        profileNumber: integer().generatedByDefaultAsIdentity(),
        // 'person' or 'safe' (key safe). Safes keep their name in firstName and their location in description.
        profileKind: varchar('profile_kind', { length: 20 }).notNull().default('person'),
        firstName: varchar({ length: 255 }).notNull(),
        lastName: varchar({ length: 255 }),
        addressStreet: varchar({ length: 255 }),
        addressHouseNumber: varchar({ length: 50 }),
        addressZipCode: varchar({ length: 20 }),
        addressCity: varchar({ length: 255 }),
        phoneNumber: varchar({ length: 50 }),
        emailAddress: varchar({ length: 255 }),
        description: text(),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        updatedAt: timestamp('updated_at'),
        deleteAt: timestamp('delete_at'),
        createdBy: varchar({ length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    },
    (table) => {
        return {
            // All versions of a user's profile
            userProfileVersionsIdx: index('user_profiles_user_id_version_created_at_idx').on(table.userId, table.createdAt),

            // Only one active version (unique only if userId is set).
            currentUserProfileIdx: uniqueIndex('user_profiles_user_id_current_unique_idx')
                .on(table.userId)
                .where(sql`${table.updatedAt} IS NULL AND ${table.deleteAt} IS NULL AND ${table.userId} IS NOT NULL`),

            // Unique sequential profile number
            userProfileNumberUniqueIdx: uniqueIndex('user_profiles_profile_number_unique_idx').on(table.profileNumber),
        };
    },
);

export const membersTable = pgTable(
    'members',
    {
        userId: varchar({ length: 255 })
            .notNull()
            .references(() => usersTable.id),
        groupId: varchar({ length: 255 })
            .notNull()
            .references(() => groupsTable.id),
        isAdmin: boolean().notNull().default(false),
    },
    (members) => ({
        primaryKey: primaryKey(members.userId, members.groupId),
    }),
);

export const logsTable = pgTable('logs', {
    id: varchar({ length: 36 }).primaryKey(),
    timestamp: timestamp().defaultNow().notNull(),
    userId: varchar({ length: 255 })
        .notNull()
        .references(() => usersTable.id),
    ipAddress: varchar({ length: 255 }).notNull(),
    eventType: varchar({ length: 255 }).notNull(),
    affectedUserId: varchar({ length: 255 }).references(() => usersTable.id),
    affectedGroupId: varchar({ length: 255 }).references(() => groupsTable.id),
    // resourceType: varchar({ length: 255 }).notNull(),
    // resourceId: varchar({ length: 255 }),
    description: text().notNull().default(''),
});

// ==========================================
// Schlüsselverwaltung
// ==========================================

export const keysBaseTable = pgTable(
    'key_types',
    {
        id: varchar({ length: 36 }).primaryKey(),
        keyNr: integer().notNull(), // e.g. 1 or 58
        keyDescription: text().notNull(),
        // All keys of this key type, issued ones included. null = unknown.
        // Single copies are not tracked, the keys carry no sub-numbers.
        totalQuantity: integer(),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        updatedAt: timestamp('updated_at'),
        deleteAt: timestamp('delete_at'),
        createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    },
    (table) => {
        return {
            // Every key type that is not deleted has a unique number
            keyNrUniqueIdx: uniqueIndex('key_types_key_nr_unique_idx')
                .on(table.keyNr)
                .where(sql`${table.deleteAt} IS NULL`),
        };
    },
);

// Recipient data at the time of the protocol. Later profile changes don't change old receipts.
export interface KeyProtocolRecipient {
    name: string;
    profileNumber: number | null;
    address: string;
    mail: string;
    phone: string;
}

// Issuance, return or loss. At most 4 lines per receipt (template).
export const keyProtocolsTable = pgTable(
    'key_protocols',
    {
        id: varchar({ length: 36 }).primaryKey(),
        // Readable number, e.g. "0231". Imported duplicates of old receipts get a letter ("0062a").
        protocolNumber: varchar('protocol_number', { length: 20 }).notNull(),
        protocolType: varchar('protocol_type', { length: 20 }).notNull(), // 'issuance' | 'return' | 'lost'
        userProfileId: varchar('user_profile_id', { length: 255 })
            .notNull()
            .references(() => userProfilesTable.id, { onDelete: 'restrict' }),
        // null = date unknown (old paper receipts)
        protocolDate: date('protocol_date', { mode: 'string' }),
        issuerName: varchar('issuer_name', { length: 255 }),
        recipient: json().$type<KeyProtocolRecipient>().notNull(),
        comment: text(),
        // File name of the original receipt (import)
        sourceFile: varchar('source_file', { length: 255 }),
        // Set while the protocol is not verified (e.g. imported without a signed scan). null = verified.
        uncertainReason: text('uncertain_reason'),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        // Marked invalid: 'cancelled' (created by mistake) or 'destroyed' (paper receipt destroyed or void).
        // Either way it no longer counts for the stock.
        deletedAt: timestamp('deleted_at'),
        deletionKind: varchar('deletion_kind', { length: 20 }),
        deletedBy: varchar('deleted_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        deletionReason: text('deletion_reason'),
    },
    (table) => ({
        protocolNumberUniqueIdx: uniqueIndex('key_protocols_protocol_number_unique_idx').on(table.protocolNumber),
        userProfileIdx: index('key_protocols_user_profile_idx').on(table.userProfileId),
    }),
);

// One line of a receipt: key type + quantity, or a transponder.
// Transponders are managed in wAppLoxx and are only listed here for the receipt.
export const keyProtocolItemsTable = pgTable(
    'key_protocol_items',
    {
        id: varchar({ length: 36 }).primaryKey(),
        protocolId: varchar('protocol_id', { length: 36 })
            .notNull()
            .references(() => keyProtocolsTable.id, { onDelete: 'cascade' }),
        position: integer().notNull(),
        lineType: varchar('line_type', { length: 20 }).notNull(), // 'key' | 'transponder'
        keyTypeId: varchar('key_type_id', { length: 36 }).references(() => keysBaseTable.id, { onDelete: 'restrict' }),
        quantity: integer().notNull(),
        transponderSerial: varchar('transponder_serial', { length: 50 }),
        // Text on the receipt ("Veranstaltungstechnik", "Transponder (grün)")
        description: varchar({ length: 255 }),
        // Returns and losses: the issuance this line refers to
        issuanceProtocolId: varchar('issuance_protocol_id', { length: 36 }).references(() => keyProtocolsTable.id, {
            onDelete: 'restrict',
        }),
    },
    (table) => ({
        protocolIdx: index('key_protocol_items_protocol_idx').on(table.protocolId),
        keyTypeIdx: index('key_protocol_items_key_type_idx').on(table.keyTypeId),
        transponderIdx: index('key_protocol_items_transponder_idx').on(table.transponderSerial),
    }),
);

// Signed scans of a receipt, stored in Nextcloud. Files are never overwritten or deleted there.
export const keyProtocolFilesTable = pgTable(
    'key_protocol_files',
    {
        id: varchar({ length: 36 }).primaryKey(),
        protocolId: varchar('protocol_id', { length: 36 })
            .notNull()
            .references(() => keyProtocolsTable.id, { onDelete: 'restrict' }),
        // Path below the configured Nextcloud folder, e.g. "Ausgabe/0231 - Kai Brüske.pdf"
        filePath: text('file_path').notNull(),
        originalName: varchar('original_name', { length: 255 }),
        contentType: varchar('content_type', { length: 100 }).notNull(),
        size: integer().notNull(),
        uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
        uploadedBy: varchar('uploaded_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    },
    (table) => ({
        protocolIdx: index('key_protocol_files_protocol_idx').on(table.protocolId),
    }),
);

// Safe codes. Only the identifying first two digits are stored, never the rest of the code.
export const keySafeCodesTable = pgTable(
    'key_safe_codes',
    {
        id: varchar({ length: 36 }).primaryKey(),
        codeNumber: integer('code_number').notNull(), // e.g. 7 for "07"
        // null = no profile, e.g. a master code
        userProfileId: varchar('user_profile_id', { length: 255 }).references(() => userProfilesTable.id, { onDelete: 'restrict' }),
        comment: text(),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        updatedAt: timestamp('updated_at'),
        // Set while the code is deactivated. The number stays reserved.
        deactivatedAt: timestamp('deactivated_at'),
        deactivatedBy: varchar('deactivated_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        // Released: the number is free again, the row stays as history.
        deletedAt: timestamp('deleted_at'),
        deletedBy: varchar('deleted_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    },
    (table) => ({
        // Every number that is not released is unique
        codeNumberUniqueIdx: uniqueIndex('key_safe_codes_code_number_unique_idx')
            .on(table.codeNumber)
            .where(sql`${table.deletedAt} IS NULL`),
        userProfileIdx: index('key_safe_codes_user_profile_idx').on(table.userProfileId),
    }),
);

// ==========================================
// Arbeitszeiterfassung
// ==========================================

export const hrpContractsTable = pgTable('hrp_contracts', {
    id: varchar({ length: 36 }).primaryKey(),
    userId: varchar('userId', { length: 255 })
        .notNull()
        .references(() => usersTable.id),
    employerGroupId: varchar({ length: 255 })
        .notNull()
        .references(() => groupsTable.id),

    type: varchar({ length: 50 }).notNull(), // fixed_salary, hourly

    weeklyHours: real().default(0),
    vacationDaysPerYear: integer().default(0),
    hourlyRate: decimal('hourly_rate', { precision: 10, scale: 2 }).default('0.00'),

    workingDays: json('working_days').$type<Array<number>>().default([1, 2, 3, 4, 5]), // e.g. [1, 2, 3, 4, 5] for Mon–Fri

    validFrom: timestamp('valid_from').notNull(),
    validTo: timestamp('valid_to'), // null = open-ended

    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrpEventLogTable = pgTable('hrp_event_log', {
    id: varchar({ length: 36 }).primaryKey(),
    userId: varchar({ length: 255 })
        .notNull()
        .references(() => usersTable.id),
    contractId: varchar({ length: 36 }).references(() => hrpContractsTable.id),
    ipAddress: varchar({ length: 255 }).notNull(),
    entryType: varchar({ length: 255 }).notNull(), // start, stop, pause, pause_end
    eventType: varchar({ length: 255 }).notNull(), // quick, advanced
    loggedTimestamp: timestamp().notNull(),
    comment: varchar({ length: 500 }),
    approvedBy: varchar({ length: 255 }).references(() => usersTable.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    approvedAt: timestamp('approved_at'),
    deletedAt: timestamp('deleted_at'),
    abgerechnet: boolean().default(false).notNull(),
    abgerechnet_date: timestamp('abgerechnet_date'),
    deletedBy: varchar('deletedBy', { length: 255 }).references(() => usersTable.id),
    deletionReason: text('deletionReason'),
});

// Leave accounts per year (vacation and overtime carryover)
export const hrpLeaveAccountsTable = pgTable(
    'hrp_leave_accounts',
    {
        id: varchar({ length: 36 }).primaryKey(),
        contractId: varchar({ length: 36 })
            .notNull()
            .references(() => hrpContractsTable.id),
        year: integer().notNull(),

        totalVacationDays: real().notNull().default(0),
        remainingDaysFromLastYear: real().default(0),

        overtimeCarryoverHours: decimal('overtime_carryover', { precision: 10, scale: 2 }).default('0.00'), // Overtime balance from the previous year

        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => ({
        uniqueYearContract: uniqueIndex('leave_acc_idx').on(table.contractId, table.year),
    }),
);

// Absences, one row per day
export const hrpAbsencesTable = pgTable('hrp_absences', {
    id: varchar({ length: 36 }).primaryKey(),
    contractId: varchar({ length: 36 })
        .notNull()
        .references(() => hrpContractsTable.id),

    type: varchar({ length: 50 }).notNull(), // 'vacation', 'sick', 'sick_with', 'holiday', 'compensatory_day'
    date: date('date').notNull(), // YYYY-MM-DD

    hoursValue: decimal('hours_value', { precision: 10, scale: 2 }).notNull().default('0.00'),
    status: varchar({ length: 50 }).default('approved'), // 'approved', 'declined'
    abgerechnet_date: timestamp('abgerechnet_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    deletedBy: varchar('deletedBy', { length: 255 }).references(() => usersTable.id),
    deletionReason: text('deletionReason'),
});

// Derived per day by aggregateDay after every write
export const hrpDailyRecordTable = pgTable(
    'hrp_daily_record',
    {
        id: varchar({ length: 36 }).primaryKey(),
        userId: varchar({ length: 255 })
            .notNull()
            .references(() => usersTable.id),
        contractId: varchar({ length: 36 }).references(() => hrpContractsTable.id),

        date: date('date').notNull(), // Workday, the day the shift started

        dayType: varchar({ length: 50 }).default('work'), // 'work', 'sick', 'vacation'

        totalWorkHours: decimal('total_work_hours', { precision: 10, scale: 6 }).default('0.00'),
        totalBreakHours: decimal('total_break_hours', { precision: 10, scale: 6 }).default('0.00'),

        hasErrors: boolean().default(false),
        errorDetails: text(),

        updatedAt: timestamp('updated_at').defaultNow(),
    },
    (table) => ({
        uniqueDay: uniqueIndex('daily_record_idx').on(table.userId, table.date, table.contractId),
    }),
);

// ==========================================
// Payroll
// ==========================================

// Hourly contracts, period 23rd to 22nd.
export const hrpPayrollHourlyTable = pgTable(
    'hrp_payroll_hourly',
    {
        id: varchar({ length: 36 }).primaryKey(),
        contractId: varchar({ length: 36 })
            .notNull()
            .references(() => hrpContractsTable.id),

        year: integer().notNull(),
        month: integer().notNull(),

        // Bookings and absences billed in this run
        recordedHours: decimal('recorded_hours', { precision: 10, scale: 2 }).default('0.00'),

        // Planned hours for the 23rd to the month end
        forecastedHoursLateMonth: decimal('forecasted_hours', { precision: 10, scale: 2 }).default('0.00'),

        // Vacation from the 23rd, corrected like the forecast
        forecastedAbsenceHours: decimal('forecasted_absence_hours', { precision: 10, scale: 2 }).default('0.00'),

        // Both forecasts of the previous month, subtracted
        correctionFromPrevMonth: decimal('correction_prev_month', { precision: 10, scale: 2 }).default('0.00'),

        finalPayoutHours: decimal('final_payout_hours', { precision: 10, scale: 2 }).default('0.00'),

        status: varchar({ length: 50 }).default('open'),
        finalizedAt: timestamp('finalized_at'),
    },
    (table) => ({
        uniqueIdx: uniqueIndex('payroll_hourly_idx').on(table.contractId, table.year, table.month),
    }),
);

// Fixed salary contracts, calendar month and flexitime account.
export const hrpPayrollFixedTable = pgTable(
    'hrp_payroll_fixed',
    {
        id: varchar({ length: 36 }).primaryKey(),
        contractId: varchar({ length: 36 })
            .notNull()
            .references(() => hrpContractsTable.id),

        year: integer().notNull(),
        month: integer().notNull(),

        targetHours: decimal('target_hours', { precision: 10, scale: 2 }).default('0.00'),
        actualWorkHours: decimal('actual_work_hours', { precision: 10, scale: 2 }).default('0.00'),

        approvedOvertime: decimal('approved_overtime', { precision: 10, scale: 2 }).default('0.00'),

        // After the overtime cap
        creditedHours: decimal('credited_hours', { precision: 10, scale: 2 }).default('0.00'),

        status: varchar({ length: 50 }).default('open'),
        finalizedAt: timestamp('finalized_at'),
    },
    (table) => ({
        uniqueIdx: uniqueIndex('payroll_fixed_idx').on(table.contractId, table.year, table.month),
    }),
);

export const hrpPublicHolidaysTable = pgTable(
    'hrp_public_holidays',
    {
        id: varchar({ length: 36 }).primaryKey(),
        date: date('date').notNull(),
        name: varchar({ length: 255 }).notNull(),
        year: integer().notNull(),
    },
    (table) => ({
        yearIdx: index('holiday_year_idx').on(table.year),
    }),
);

export const hrpHolidayConfigsTable = pgTable(
    'hrp_holiday_configs',
    {
        id: varchar({ length: 36 }).primaryKey(),
        contractId: varchar({ length: 36 })
            .notNull()
            .references(() => hrpContractsTable.id),
        date: date('date').notNull(),
        // 'off' (day off), 'credited' or 'work_required' (work ordered)
        strategy: varchar({ length: 50 }).notNull().default('off'),
        // 'open', 'taken', 'expired' or 'none'
        status: varchar({ length: 50 }).notNull().default('none'),
        compensatoryAbsenceId: varchar({ length: 36 }).references(() => hrpAbsencesTable.id),
        comment: text('comment'),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => ({
        uniqueDateContract: uniqueIndex('holiday_config_idx').on(table.contractId, table.date),
    }),
);

export const hrpPayrollHourlyForecastsTable = pgTable(
    'hrp_payroll_hourly_forecasts',
    {
        id: varchar({ length: 36 }).primaryKey(),
        contractId: varchar({ length: 36 })
            .notNull()
            .references(() => hrpContractsTable.id),
        year: integer().notNull(),
        month: integer().notNull(),
        forecastedHours: decimal('forecasted_hours', { precision: 10, scale: 2 }).default('0.00'),
    },
    (table) => ({
        uniqueIdx: uniqueIndex('payroll_hourly_forecast_idx').on(table.contractId, table.year, table.month),
    }),
);

// ==========================================
// Einladungen
// ==========================================

export const invitationTypesTable = pgTable('invitation_types', {
    id: varchar({ length: 36 }).primaryKey(),
    name: varchar({ length: 255 }).notNull(),
    description: text(),
    // Members of this group may use the type. null = system admins only.
    inviterGroupId: varchar('inviter_group_id', { length: 255 }).references(() => groupsTable.id),
    // Plain text with {{placeholders}}, see lib/invitation/mailTemplate.ts
    mailSubject: varchar('mail_subject', { length: 255 }).notNull(),
    mailBody: text('mail_body').notNull(),
    replyTo: varchar('reply_to', { length: 255 }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at'),
    updatedBy: varchar('updated_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    deletedAt: timestamp('deleted_at'),
    deletedBy: varchar('deleted_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
});

// Default groups of a type. New accounts become members of their mitglieder group.
export const invitationTypeGroupsTable = pgTable(
    'invitation_type_groups',
    {
        typeId: varchar('type_id', { length: 36 })
            .notNull()
            .references(() => invitationTypesTable.id, { onDelete: 'cascade' }),
        groupId: varchar('group_id', { length: 255 })
            .notNull()
            .references(() => groupsTable.id),
    },
    (table) => ({
        primaryKey: primaryKey({ columns: [table.typeId, table.groupId] }),
    }),
);

// One invitation of a person. Never store the temporary password or the mail text here.
// Statuses: lib/invitation/status.ts
export const invitationsTable = pgTable(
    'invitations',
    {
        id: varchar({ length: 36 }).primaryKey(),
        typeId: varchar('type_id', { length: 36 })
            .notNull()
            .references(() => invitationTypesTable.id),
        firstName: varchar('first_name', { length: 255 }).notNull(),
        lastName: varchar('last_name', { length: 255 }),
        email: varchar({ length: 255 }).notNull(),
        invitedBy: varchar('invited_by', { length: 255 })
            .notNull()
            .references(() => usersTable.id),
        // Created by a member of the review group. Never shown to the inviter.
        reviewRequired: boolean('review_required').notNull().default(false),
        status: varchar({ length: 20 }).notNull(),
        reviewedBy: varchar('reviewed_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        reviewedAt: timestamp('reviewed_at'),
        reviewNote: text('review_note'),
        // The created (or reactivated) account
        userId: varchar('user_id', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
        sentAt: timestamp('sent_at'),
        expiresAt: timestamp('expires_at'),
        acceptedAt: timestamp('accepted_at'),
        expiredAt: timestamp('expired_at'),
        lastError: text('last_error'),
        previousInvitationId: varchar('previous_invitation_id', { length: 36 }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        updatedAt: timestamp('updated_at'),
    },
    (table) => ({
        // One open invitation per address
        openEmailUniqueIdx: uniqueIndex('invitations_open_email_unique_idx')
            .on(sql`lower(${table.email})`)
            .where(sql`${table.status} in ('queued', 'processing', 'in_review', 'failed', 'sent')`),
        invitedByIdx: index('invitations_invited_by_idx').on(table.invitedBy),
        statusIdx: index('invitations_status_idx').on(table.status),
    }),
);

// One row (id 'default'). Missing row = no review group.
export const invitationSettingsTable = pgTable('invitation_settings', {
    id: varchar({ length: 36 }).primaryKey(),
    // Invitations of its members (except system admins) wait for a review.
    reviewGroupId: varchar('review_group_id', { length: 255 }).references(() => groupsTable.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at'),
    updatedBy: varchar('updated_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
});

// ==========================================
// Anträge
// ==========================================

// Types, categories and statuses are defined in lib/request. Type-specific form data lives in `data`.
export const requestsTable = pgTable(
    'requests',
    {
        id: varchar({ length: 36 }).primaryKey(),
        // Shown as "A-0042"
        requestNumber: integer('request_number').generatedAlwaysAsIdentity().notNull(),
        category: varchar({ length: 30 }).notNull(),
        type: varchar({ length: 50 }).notNull(),
        typeVersion: integer('type_version').notNull(),
        status: varchar({ length: 30 }).notNull(),
        requestedBy: varchar('requested_by', { length: 255 })
            .notNull()
            .references(() => usersTable.id),
        // 'self' | 'user' | 'other'
        subjectKind: varchar('subject_kind', { length: 20 }).notNull(),
        subjectUserId: varchar('subject_user_id', { length: 255 }).references(() => usersTable.id),
        // Set by the handlers when they check the person
        subjectProfileId: varchar('subject_profile_id', { length: 255 }).references(() => userProfilesTable.id, { onDelete: 'restrict' }),
        // Name for lists and messages
        subjectName: varchar('subject_name', { length: 255 }).notNull(),
        data: jsonb().$type<Record<string, unknown>>().notNull(),
        assigneeId: varchar('assignee_id', { length: 255 }).references(() => usersTable.id),
        mattermostRootPostId: varchar('mattermost_root_post_id', { length: 50 }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        updatedAt: timestamp('updated_at').defaultNow().notNull(),
        closedAt: timestamp('closed_at'),
        closedBy: varchar('closed_by', { length: 255 }).references(() => usersTable.id),
    },
    (table) => ({
        requestNumberUniqueIdx: uniqueIndex('requests_request_number_unique_idx').on(table.requestNumber),
        requestedByIdx: index('requests_requested_by_idx').on(table.requestedBy),
        categoryStatusIdx: index('requests_category_status_idx').on(table.category, table.status),
    }),
);

// Timeline of a request: messages and everything that happened. Internal entries are hidden from the requester.
export const requestEventsTable = pgTable(
    'request_events',
    {
        id: varchar({ length: 36 }).primaryKey(),
        requestId: varchar('request_id', { length: 36 })
            .notNull()
            .references(() => requestsTable.id, { onDelete: 'restrict' }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        // null = Nexus itself
        authorId: varchar('author_id', { length: 255 }).references(() => usersTable.id),
        kind: varchar({ length: 30 }).notNull(),
        // 'public' | 'internal'
        visibility: varchar({ length: 10 }).notNull(),
        body: text(),
        payload: jsonb().$type<Record<string, unknown>>(),
    },
    (table) => ({
        requestIdx: index('request_events_request_idx').on(table.requestId, table.createdAt),
    }),
);

export const requestApproverListsTable = pgTable('request_approver_lists', {
    id: varchar({ length: 36 }).primaryKey(),
    label: varchar({ length: 255 }).notNull(),
    description: text(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    deletedAt: timestamp('deleted_at'),
});

export const requestApproverListMembersTable = pgTable(
    'request_approver_list_members',
    {
        listId: varchar('list_id', { length: 36 })
            .notNull()
            .references(() => requestApproverListsTable.id, { onDelete: 'cascade' }),
        userId: varchar('user_id', { length: 255 })
            .notNull()
            .references(() => usersTable.id, { onDelete: 'cascade' }),
        addedAt: timestamp('added_at').defaultNow().notNull(),
        addedBy: varchar('added_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    },
    (table) => ({
        primaryKey: primaryKey({ columns: [table.listId, table.userId] }),
    }),
);

// Which field value of a request type needs which approver list, e.g. ('key', 'keyTypeId', <id>) → Werkstatt.
export const requestApprovalRulesTable = pgTable(
    'request_approval_rules',
    {
        id: varchar({ length: 36 }).primaryKey(),
        requestType: varchar('request_type', { length: 50 }).notNull(),
        field: varchar({ length: 50 }).notNull(),
        value: varchar({ length: 255 }).notNull(),
        listId: varchar('list_id', { length: 36 })
            .notNull()
            .references(() => requestApproverListsTable.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
    },
    (table) => ({
        ruleUniqueIdx: uniqueIndex('request_approval_rules_unique_idx').on(table.requestType, table.field, table.value, table.listId),
    }),
);

// One approval step. The current members of the list decide (or the users picked by hand), the first decision counts.
export const requestApprovalsTable = pgTable(
    'request_approvals',
    {
        id: varchar({ length: 36 }).primaryKey(),
        requestId: varchar('request_id', { length: 36 })
            .notNull()
            .references(() => requestsTable.id, { onDelete: 'restrict' }),
        listId: varchar('list_id', { length: 36 }).references(() => requestApproverListsTable.id, { onDelete: 'restrict' }),
        // Picked by hand instead of a list
        userIds: varchar('user_ids', { length: 255 })
            .array()
            .notNull()
            .default(sql`'{}'`),
        label: varchar({ length: 255 }).notNull(),
        // What the step is about, e.g. "Schließung 02"
        scope: text(),
        note: text(),
        // Who got the message when the step was created
        notifiedUserIds: varchar('notified_user_ids', { length: 255 })
            .array()
            .notNull()
            .default(sql`'{}'`),
        // null = assigned automatically by a rule
        requestedBy: varchar('requested_by', { length: 255 }).references(() => usersTable.id),
        requestedAt: timestamp('requested_at').defaultNow().notNull(),
        // 'pending' | 'approved' | 'rejected' | 'cancelled'
        decision: varchar({ length: 20 }).notNull().default('pending'),
        decidedBy: varchar('decided_by', { length: 255 }).references(() => usersTable.id),
        decidedAt: timestamp('decided_at'),
        comment: text(),
    },
    (table) => ({
        requestIdx: index('request_approvals_request_idx').on(table.requestId),
    }),
);

// Results of a request, e.g. the key protocols created for it.
export const requestLinksTable = pgTable(
    'request_links',
    {
        requestId: varchar('request_id', { length: 36 })
            .notNull()
            .references(() => requestsTable.id, { onDelete: 'restrict' }),
        // 'key_protocol' | 'user_profile'
        entityType: varchar('entity_type', { length: 30 }).notNull(),
        entityId: varchar('entity_id', { length: 255 }).notNull(),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        createdBy: varchar('created_by', { length: 255 }).references(() => usersTable.id),
    },
    (table) => ({
        primaryKey: primaryKey({ columns: [table.requestId, table.entityType, table.entityId] }),
        entityIdx: index('request_links_entity_idx').on(table.entityType, table.entityId),
    }),
);

// Mattermost messages. Sent right away; failed ones can be sent again from the request.
export const requestNotificationsTable = pgTable(
    'request_notifications',
    {
        id: varchar({ length: 36 }).primaryKey(),
        requestId: varchar('request_id', { length: 36 })
            .notNull()
            .references(() => requestsTable.id, { onDelete: 'restrict' }),
        // 'dm' | 'channel_root' | 'channel_reply'
        kind: varchar({ length: 20 }).notNull(),
        // Username for DMs, null for channel posts
        recipient: varchar({ length: 255 }),
        message: text().notNull(),
        // 'pending' | 'sent' | 'redirected' | 'skipped' | 'failed'
        status: varchar({ length: 20 }).notNull().default('pending'),
        attempts: integer().notNull().default(0),
        lastError: text('last_error'),
        postId: varchar('post_id', { length: 50 }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
        sentAt: timestamp('sent_at'),
    },
    (table) => ({
        requestIdx: index('request_notifications_request_idx').on(table.requestId),
    }),
);

// Settings per category (categories are defined in lib/request).
export const requestCategorySettingsTable = pgTable('request_category_settings', {
    category: varchar({ length: 30 }).primaryKey(),
    mattermostChannelId: varchar('mattermost_channel_id', { length: 50 }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    updatedBy: varchar('updated_by', { length: 255 }).references(() => usersTable.id, { onDelete: 'set null' }),
});
