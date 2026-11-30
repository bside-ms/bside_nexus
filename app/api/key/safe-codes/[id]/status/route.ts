import { NextResponse } from 'next/server';
import { setSafeCodeActive } from '@/lib/db/keySafeCodeActions';
import { errorResponse, guardKeyAdminRoute, readJson, validationErrorResponse, writeKeyLog } from '@/lib/key/routeHelpers';
import { describeSafeCode } from '@/lib/key/safeCodeLog';
import { parseOrError, safeCodeStatusSchema } from '@/lib/validation/keySchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

// Deactivates or reactivates a safe code.
export async function POST(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardKeyAdminRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }

    const parsed = parseOrError(safeCodeStatusSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const { id } = await ctx.params;
        const { active } = parsed.data;
        const entry = await setSafeCodeActive(id, active, guard.userId);
        await writeKeyLog(
            req,
            guard,
            active ? 'key.safecode.activate' : 'key.safecode.deactivate',
            `Tresorcode ${active ? 'reaktiviert' : 'deaktiviert'}: ${describeSafeCode(entry)}`,
            entry.profileUserId,
        );
        return NextResponse.json({ success: true });
    } catch (error) {
        return errorResponse(error, 'Der Status des Tresorcodes konnte nicht geändert werden.');
    }
}
