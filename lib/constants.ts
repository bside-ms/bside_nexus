// Project-wide limits and fixed values.
// Must stay importable in the browser and on the server, so no server-only imports here.

// Maximum number of users that can be added to a group at a time.
export const MAX_USERS_PER_ADD = 10;

// Technical group for cloud access, not shown in the group overviews.
export const KOLLEKTIV_GROUP_ID = 'ab8395a3-9a52-47e3-a9f8-0838a5484fb8';

// Account status groups. Never shown in group overviews.
export const ACCOUNT_STATUS_ROOT = '/kontostatus';
export const ACCOUNT_STATUS_GROUP_PATHS = {
    invited: `${ACCOUNT_STATUS_ROOT}/eingeladen`,
    neverActivated: `${ACCOUNT_STATUS_ROOT}/nie-aktiviert`,
    inactive: `${ACCOUNT_STATUS_ROOT}/inaktiv`,
    blocked: `${ACCOUNT_STATUS_ROOT}/gesperrt`,
} as const;

// Old status groups, unused.
export const LEGACY_STATUS_ROOT = '/status';

// Keycloak clients whose roles system admins can assign to groups. The roles always go to the member group.
export const GROUP_ROLE_CLIENTS = ['nextcloud', 'payload', 'nexus'] as const;
export type GroupRoleClient = (typeof GROUP_ROLE_CLIENTS)[number];
export const GROUP_ROLE_CLIENT_LABELS: Record<GroupRoleClient, string> = {
    nextcloud: 'Nextcloud',
    payload: 'Payload (CMS)',
    nexus: 'Nexus',
};
// New roles can only be created for these clients. Each Nextcloud role becomes a Nextcloud group.
export const GROUP_ROLE_CREATABLE_CLIENTS: ReadonlyArray<GroupRoleClient> = ['nextcloud'];

// HRP: employer-groups for contracts and other HRP-business logic.
export const HRP_EMPLOYER_GROUP_IDS = {
    gastro: 'dc4fb9a9-7a32-4318-ba33-fdd6627ccea9', // Cafe - Mitarbeitende (GmbH Gastro)
    gmbh: '1680099c-78e1-423c-bc70-92bec57e2f75', // GmbH - Mitarbeitende
    kv: '0ff34819-fbe0-4119-87d4-f73666ed2464', // Kulturverein - Mitarbeitende
} as const;

// HRP: correction group per employer group.
export const HRP_CORRECTION_GROUP_IDS: Readonly<Record<string, string | null>> = {
    [HRP_EMPLOYER_GROUP_IDS.gastro]: 'b708dce9-a35c-4c00-a4c5-30ab8994e832',
    [HRP_EMPLOYER_GROUP_IDS.gmbh]: 'ed9cb18e-d3f2-41de-9ee4-0b09f04c0b2a',
    [HRP_EMPLOYER_GROUP_IDS.kv]: '341793d8-ec6c-474d-aff8-bd11909fde0d',
};

// HRP: minijob limit (€/month) and minimum wage (€/hour) since 2027.
export const HRP_MINIJOB_LIMIT_EUR = 633;
export const HRP_MINIMUM_WAGE_EUR = 14.6;
// HRP: midijobs have at least 12 weekly hours, fewer means minijob.
export const HRP_MIDIJOB_MIN_WEEKLY_HOURS = 12;
