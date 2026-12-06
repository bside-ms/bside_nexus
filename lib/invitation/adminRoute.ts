import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { InvitationTypeError } from '@/lib/db/invitationTypeActions';
import { writeLogEntry } from '@/lib/db/logActions';
import { requireSystemAdmin } from '@/lib/systemAdminRoute';
import { getClientIP } from '@/lib/utils/getClientIP';
import type { z } from '@/lib/zod';

interface AdminContext {
    userId: string;
    ipAddress: string;
}

/**
 * Guard, optional validation and error handling for the invitation admin routes of system admins.
 */
export const handleInvitationAdminRequest = async <T>(
    req: NextRequest,
    schema: z.ZodType<T> | null,
    tag: string,
    errorMessage: string,
    action: (data: T, context: AdminContext) => Promise<NextResponse>,
): Promise<NextResponse> => {
    try {
        const userId = await requireSystemAdmin();
        if (userId instanceof NextResponse) {
            return userId;
        }

        let data = undefined as T;
        if (schema !== null) {
            const parsed = schema.safeParse(await req.json().catch(() => null));
            if (!parsed.success) {
                return NextResponse.json({ error: 'Die Eingaben sind ungültig.', issues: parsed.error.issues }, { status: 400 });
            }
            data = parsed.data;
        }

        return await action(data, { userId, ipAddress: getClientIP(req) });
    } catch (error: unknown) {
        if (error instanceof InvitationTypeError) {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        // Do not pass the message on, it can contain internals from the database.
        // eslint-disable-next-line no-console
        console.error(`[${tag}]`, error);
        return NextResponse.json({ error: errorMessage }, { status: 500 });
    }
};

export const writeInvitationLog = async (context: AdminContext, eventType: string, description: string): Promise<void> => {
    await writeLogEntry({
        userId: context.userId,
        ipAddress: context.ipAddress,
        eventType,
        affectedUserId: null,
        affectedGroupId: null,
        description,
    });
};
