import type { Session } from 'next-auth';
import getUserSession from '@/lib/auth/getUserSession';
import { HRP_CORRECTION_GROUP_IDS, HRP_EMPLOYER_GROUP_IDS } from '@/lib/constants';
import { getGroupAdminStatus, isGlobalAdmin } from '@/lib/db/groupActions';
import type { ContractDetails } from '@/lib/db/hrpAdminActions';
import { canManageContract, getContractById } from '@/lib/db/hrpAdminActions';
import { formatProfileName, getProfileNames } from '@/lib/db/personNameActions';
import type { HrpAdminActor } from '@/lib/hrp/corrections';
import { addOneBerlinDay, toBerlinDateString } from '@/lib/hrp/hrpLogic';
import { getClientIP } from '@/lib/utils/getClientIP';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

export const HRP_ADMIN_ROLE = 'arbeitszeiterfassung-admin';

/**
 * Session of the current user if they are an HRP admin and manage the contract.
 */
export async function getContractAdminSession(contractId: string): Promise<Session['user'] | null> {
    const session = await getUserSession();
    if (session === null || !(session.roles?.includes(HRP_ADMIN_ROLE) ?? false)) {
        return null;
    }

    return (await canManageContract(session.id, contractId)) ? session : null;
}

export interface ContractEditorAccess {
    session: Session['user'];
    contract: ContractDetails;
}

/**
 * Whether the user may correct bookings and absences of the contract.
 * System admins may correct all contracts, others only as members of the correction group and never their own.
 */
export async function getContractEditorAccess(contractId: string): Promise<ContractEditorAccess | null> {
    const session = await getUserSession();
    if (session === null || !(session.roles?.includes(HRP_ADMIN_ROLE) ?? false)) {
        return null;
    }

    const contract = await getContractById(contractId);
    if (contract === null) {
        return null;
    }

    if (isGlobalAdmin(session.id)) {
        return { session, contract };
    }

    if (contract.userId === session.id || !(await canManageContract(session.id, contractId))) {
        return null;
    }

    const correctionGroupId = HRP_CORRECTION_GROUP_IDS[contract.employerGroupId] ?? null;
    if (correctionGroupId === null || (await getGroupAdminStatus(session.id, correctionGroupId)) === 'None') {
        return null;
    }

    return { session, contract };
}

/**
 * Session of a user who may plan Café hours.
 */
export async function getForecastPlannerSession(): Promise<Session['user'] | null> {
    const session = await getUserSession();
    if (session === null || !(session.roles?.includes(HRP_ADMIN_ROLE) ?? false)) {
        return null;
    }

    if (isGlobalAdmin(session.id)) {
        return session;
    }

    const correctionGroupId = HRP_CORRECTION_GROUP_IDS[HRP_EMPLOYER_GROUP_IDS.gastro] ?? null;
    if (correctionGroupId === null) {
        return null;
    }

    const [employerStatus, correctionStatus] = await Promise.all([
        getGroupAdminStatus(session.id, HRP_EMPLOYER_GROUP_IDS.gastro),
        getGroupAdminStatus(session.id, correctionGroupId),
    ]);

    return employerStatus === 'Admin' && correctionStatus !== 'None' ? session : null;
}

/**
 * Actor of an admin change. The name for correction comments comes from the profile if there is one.
 */
export const buildAdminActor = async (session: Session['user'], req: Request, reason: string): Promise<HrpAdminActor> => {
    const profileName = (await getProfileNames([session.id])).get(session.id);
    const sessionName = isNotEmptyString(session.name) ? session.name : session.username;
    return {
        userId: session.id,
        name: profileName === undefined ? sessionName : formatProfileName(profileName),
        ipAddress: isNotEmptyString(getClientIP(req)) ? getClientIP(req) : 'unknown',
        reason,
    };
};

/**
 * Whether the booking lies within the contract. Stop and breaks may lie one day later (night shift).
 */
export const isWithinContract = (contract: ContractDetails, entryType: string, timestamp: Date): boolean => {
    const day = toBerlinDateString(timestamp);
    if (day < toBerlinDateString(contract.validFrom)) {
        return false;
    }
    if (contract.validTo === null) {
        return true;
    }
    const lastDay = toBerlinDateString(entryType === 'start' ? contract.validTo : addOneBerlinDay(contract.validTo));
    return day <= lastDay;
};
