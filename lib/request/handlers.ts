import { inArray } from 'drizzle-orm';
import { db } from '@/db';
import { usersTable } from '@/db/schema';
import { GLOBAL_ADMIN_IDS, isGlobalAdmin } from '@/lib/db/groupActions';
import { keycloakListClientRoleUserIds } from '@/lib/keycloak/roleActions';
import type { RequestCategory } from '@/lib/request/constants';
import { REQUEST_CATEGORY_HANDLERS } from '@/lib/request/constants';

export interface RequestUser {
    id: string;
    username: string;
    displayName: string;
}

export interface SessionLike {
    id?: string | null;
    roles?: Array<string>;
}

// Uses the roles of the session, so it needs no Keycloak call.
export const isCategoryHandler = (session: SessionLike, category: RequestCategory): boolean => {
    const handler = REQUEST_CATEGORY_HANDLERS[category];
    if (handler === 'system_admin') {
        return isGlobalAdmin(session.id ?? '');
    }
    return session.roles?.includes(handler.role) ?? false;
};

export const listUsersByIds = async (userIds: Array<string>): Promise<Array<RequestUser>> => {
    if (userIds.length === 0) {
        return [];
    }
    const rows = await db
        .select({ id: usersTable.id, username: usersTable.username, displayName: usersTable.displayName, enabled: usersTable.enabled })
        .from(usersTable)
        .where(inArray(usersTable.id, userIds));
    return rows
        .filter((row) => row.enabled)
        .map((row) => ({ id: row.id, username: row.username, displayName: row.displayName ?? row.username }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'de'));
};

const CACHE_MS = 5 * 60 * 1000;
const handlerCache = new Map<RequestCategory, { at: number; userIds: Array<string> }>();

// Everyone who handles a category. Role holders come from Keycloak and are cached for a few minutes.
export const listCategoryHandlers = async (category: RequestCategory): Promise<Array<RequestUser>> => {
    const handler = REQUEST_CATEGORY_HANDLERS[category];
    if (handler === 'system_admin') {
        return listUsersByIds([...GLOBAL_ADMIN_IDS]);
    }
    const cached = handlerCache.get(category);
    if (cached !== undefined && Date.now() - cached.at < CACHE_MS) {
        return listUsersByIds(cached.userIds);
    }
    const userIds = await keycloakListClientRoleUserIds('nexus', handler.role);
    handlerCache.set(category, { at: Date.now(), userIds });
    return listUsersByIds(userIds);
};
