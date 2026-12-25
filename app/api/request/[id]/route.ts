import { after, NextResponse } from 'next/server';
import { updateRequestData } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { notifyRequest } from '@/lib/request/notifications';
import { guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestUpdateSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

// Changes the form data: the requester while the request is returned, handlers while it is open.
export async function PATCH(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const loaded = await loadRequestForRoute((await ctx.params).id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    const parsed = parseOrError(requestUpdateSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const { request, createdApprovals, changes } = await updateRequestData(
            loaded.request.id,
            parsed.data.data,
            { userId: guard.userId },
            loaded.access,
        );
        // Changes of the requester are announced on resubmit.
        if (changes.length > 0 && loaded.access.isHandler) {
            after(() =>
                notifyRequest(request.id, {
                    kind: 'edited',
                    actorId: guard.userId,
                    approvalIds: createdApprovals.map((approval) => approval.id),
                }),
            );
        }
        return NextResponse.json({ success: true, changes: changes.length });
    } catch (error) {
        return requestErrorResponse(error, 'Die Änderungen konnten nicht gespeichert werden.', 'api/request/[id]');
    }
}
