import { NextResponse } from 'next/server';
import type { RequestEntry } from '@/db/schema';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { writeLogEntry } from '@/lib/db/logActions';
import type { RequestAccess } from '@/lib/db/requestActions';
import { getRequest, getRequestAccess } from '@/lib/db/requestActions';
import { KeyActionError } from '@/lib/key/errors';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { RequestActionError } from '@/lib/request/errors';
import { getClientIP } from '@/lib/utils/getClientIP';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { parseOrError } from '@/lib/validation/keySchemas';
import type { z } from '@/lib/zod';

export interface RequestGuard {
    userId: string;
    username: string;
    roles: Array<string>;
    isSystemAdmin: boolean;
}

// Every logged-in user may use requests. The middleware does not cover /api.
export const guardRequestRoute = async (): Promise<RequestGuard | NextResponse> => {
    const user = await getUserSession();
    if (user === null || !isNotEmptyString(user.id)) {
        return NextResponse.json({ success: false, error: 'Du bist nicht eingeloggt.' }, { status: 401 });
    }
    return { userId: user.id, username: user.username, roles: user.roles ?? [], isSystemAdmin: isGlobalAdmin(user.id) };
};

export interface LoadedRequest {
    request: RequestEntry;
    access: RequestAccess;
}

// 404 for requests the user may not see, so their existence does not leak.
export const loadRequestForRoute = async (id: string, guard: RequestGuard): Promise<LoadedRequest | NextResponse> => {
    const request = await getRequest(id);
    if (request === null) {
        return NextResponse.json({ success: false, error: 'Den Antrag gibt es nicht.' }, { status: 404 });
    }
    const access = await getRequestAccess(request, { id: guard.userId, roles: guard.roles });
    if (!access.canView) {
        return NextResponse.json({ success: false, error: 'Den Antrag gibt es nicht.' }, { status: 404 });
    }
    return { request, access };
};

export const forbidden = (text: string): NextResponse => NextResponse.json({ success: false, error: text }, { status: 403 });

// Expected errors keep their message, all others get a generic one.
export const requestErrorResponse = (error: unknown, fallback: string, tag: string): NextResponse => {
    if (error instanceof RequestActionError || error instanceof KeyActionError) {
        return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    // eslint-disable-next-line no-console
    console.error(`[${tag}]`, error);
    return NextResponse.json({ success: false, error: fallback }, { status: 500 });
};

/**
 * Guard (system admins only), validation and error handling for the settings routes.
 * The action gets the parsed body, the user id and the IP address.
 */
export const handleRequestAdmin = async <T>(
    req: Request,
    schema: z.ZodType<T> | null,
    tag: string,
    fallback: string,
    action: (data: T, userId: string, ipAddress: string) => Promise<NextResponse>,
): Promise<NextResponse> => {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    if (!guard.isSystemAdmin) {
        return forbidden('Nur System-Admins dürfen die Anträge einrichten.');
    }
    let data = undefined as T;
    if (schema !== null) {
        const parsed = parseOrError(schema, await readJson(req));
        if (!parsed.ok) {
            return validationErrorResponse(parsed.error);
        }
        data = parsed.data;
    }
    try {
        return await action(data, guard.userId, getClientIP(req));
    } catch (error) {
        return requestErrorResponse(error, fallback, tag);
    }
};

export const writeRequestAdminLog = async (userId: string, ipAddress: string, eventType: string, description: string): Promise<void> => {
    await writeLogEntry({ userId, ipAddress, eventType, affectedUserId: null, affectedGroupId: null, description });
};
