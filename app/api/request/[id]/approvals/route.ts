import { after, NextResponse } from 'next/server';
import { requestManualApproval } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { notifyRequest } from '@/lib/request/notifications';
import { forbidden, guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestManualApprovalSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

// Handlers assign an approval step by hand: a list or single persons.
export async function POST(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const loaded = await loadRequestForRoute((await ctx.params).id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    if (!loaded.access.isHandler) {
        return forbidden('Nur Bearbeitende können Genehmigungen anfragen.');
    }
    const parsed = parseOrError(requestManualApprovalSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const { request, createdApprovals } = await requestManualApproval(loaded.request.id, parsed.data, { userId: guard.userId });
        after(() =>
            notifyRequest(request.id, { kind: 'approvals_requested', approvalIds: createdApprovals.map((approval) => approval.id) }),
        );
        return NextResponse.json({ success: true }, { status: 201 });
    } catch (error) {
        return requestErrorResponse(error, 'Die Genehmigung konnte nicht angefragt werden.', 'api/request/[id]/approvals');
    }
}
