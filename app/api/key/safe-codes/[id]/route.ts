import { NextResponse } from 'next/server';
import { releaseSafeCode, updateSafeCode } from '@/lib/db/keySafeCodeActions';
import { errorResponse, guardKeyAdminRoute, readJson, validationErrorResponse, writeKeyLog } from '@/lib/key/routeHelpers';
import { describeSafeCode } from '@/lib/key/safeCodeLog';
import { parseOrError, safeCodeSchema } from '@/lib/validation/keySchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

export async function PATCH(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardKeyAdminRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }

    const parsed = parseOrError(safeCodeSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const { id } = await ctx.params;
        const { before, after } = await updateSafeCode(id, parsed.data);
        await writeKeyLog(
            req,
            guard,
            'key.safecode.update',
            `Tresorcode geändert: ${describeSafeCode(before)} → ${describeSafeCode(after)}`,
            after.profileUserId,
        );
        return NextResponse.json({ success: true, id: after.id });
    } catch (error) {
        return errorResponse(error, 'Der Tresorcode konnte nicht gespeichert werden.');
    }
}

export async function DELETE(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardKeyAdminRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }

    try {
        const { id } = await ctx.params;
        const entry = await releaseSafeCode(id, guard.userId);
        await writeKeyLog(req, guard, 'key.safecode.release', `Tresorcode freigegeben: ${describeSafeCode(entry)}`, entry.profileUserId);
        return NextResponse.json({ success: true });
    } catch (error) {
        return errorResponse(error, 'Der Tresorcode konnte nicht freigegeben werden.');
    }
}
