import { after, NextResponse } from 'next/server';
import { performRequestAction } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { toRequestStatus } from '@/lib/request/constants';
import { notifyRequest } from '@/lib/request/notifications';
import { guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestActionSchema } from '@/lib/validation/requestSchemas';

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
    const parsed = parseOrError(requestActionSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const { action, message } = parsed.data;
        const result = await performRequestAction(loaded.request.id, action, message, { userId: guard.userId }, loaded.access);
        const to = toRequestStatus(result.request.status);
        after(async () => {
            if (action === 'take') {
                await notifyRequest(result.request.id, { kind: 'assigned', actorId: guard.userId });
                return;
            }
            if (result.from !== to) {
                await notifyRequest(result.request.id, { kind: 'status', from: result.from, to, actorId: guard.userId });
            }
            if (result.createdApprovals.length > 0) {
                await notifyRequest(result.request.id, {
                    kind: 'approvals_requested',
                    approvalIds: result.createdApprovals.map((approval) => approval.id),
                });
            }
        });
        return NextResponse.json({ success: true, status: to });
    } catch (error) {
        return requestErrorResponse(error, 'Die Aktion konnte nicht ausgeführt werden.', 'api/request/[id]/actions');
    }
}
