import { after, NextResponse } from 'next/server';
import { addRequestMessage } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { notifyRequest } from '@/lib/request/notifications';
import { guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestMessageSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

export async function POST(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const loaded = await loadRequestForRoute((await ctx.params).id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    const parsed = parseOrError(requestMessageSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const { visibility, body } = parsed.data;
        await addRequestMessage(loaded.request.id, visibility, body, { userId: guard.userId }, loaded.access);
        after(() => notifyRequest(loaded.request.id, { kind: 'message', visibility, actorId: guard.userId }));
        return NextResponse.json({ success: true }, { status: 201 });
    } catch (error) {
        return requestErrorResponse(error, 'Die Nachricht konnte nicht gespeichert werden.', 'api/request/[id]/messages');
    }
}
