import { after, NextResponse } from 'next/server';
import { cancelApproval, decideApproval } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { notifyRequest } from '@/lib/request/notifications';
import { forbidden, guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestDecisionSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string; approvalId: string }>;
}

// An approver decides.
export async function POST(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const { id, approvalId } = await ctx.params;
    const loaded = await loadRequestForRoute(id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    const parsed = parseOrError(requestDecisionSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        await decideApproval(id, approvalId, parsed.data.decision, parsed.data.comment, { userId: guard.userId }, loaded.access);
        after(() => notifyRequest(id, { kind: 'approval_decided', approvalId, actorId: guard.userId }));
        return NextResponse.json({ success: true });
    } catch (error) {
        return requestErrorResponse(error, 'Die Entscheidung konnte nicht gespeichert werden.', 'api/request/[id]/approvals/[approvalId]');
    }
}

// A handler takes an open approval step back.
export async function DELETE(_: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const { id, approvalId } = await ctx.params;
    const loaded = await loadRequestForRoute(id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    if (!loaded.access.isHandler) {
        return forbidden('Nur Bearbeitende können Genehmigungen zurücknehmen.');
    }

    try {
        await cancelApproval(id, approvalId, { userId: guard.userId });
        after(() => notifyRequest(id, { kind: 'approval_cancelled', approvalId, actorId: guard.userId }));
        return NextResponse.json({ success: true });
    } catch (error) {
        return requestErrorResponse(
            error,
            'Die Genehmigung konnte nicht zurückgenommen werden.',
            'api/request/[id]/approvals/[approvalId]',
        );
    }
}
