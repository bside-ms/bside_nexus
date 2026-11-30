import { NextResponse } from 'next/server';
import { createSafeCode } from '@/lib/db/keySafeCodeActions';
import { errorResponse, guardKeyAdminRoute, readJson, validationErrorResponse, writeKeyLog } from '@/lib/key/routeHelpers';
import { describeSafeCode } from '@/lib/key/safeCodeLog';
import { parseOrError, safeCodeSchema } from '@/lib/validation/keySchemas';

export async function POST(req: Request): Promise<NextResponse> {
    const guard = await guardKeyAdminRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }

    const parsed = parseOrError(safeCodeSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const entry = await createSafeCode(parsed.data, guard.userId);
        await writeKeyLog(req, guard, 'key.safecode.create', `Tresorcode eingetragen: ${describeSafeCode(entry)}`, entry.profileUserId);
        return NextResponse.json({ success: true, id: entry.id }, { status: 201 });
    } catch (error) {
        return errorResponse(error, 'Der Tresorcode konnte nicht eingetragen werden.');
    }
}
