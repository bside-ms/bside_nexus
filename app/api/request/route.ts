import { after, NextResponse } from 'next/server';
import { createRequest } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { notifyRequest } from '@/lib/request/notifications';
import { guardRequestRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { getRequestTypeDefinition } from '@/lib/request/types';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestCreateSchema } from '@/lib/validation/requestSchemas';

export async function POST(req: Request): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const parsed = parseOrError(requestCreateSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }
    const data = getRequestTypeDefinition(parsed.data.type).parse(parsed.data.data);
    if (!data.ok) {
        return validationErrorResponse({ error: 'Validation failed', issues: data.issues });
    }

    try {
        const { request, createdApprovals } = await createRequest(
            {
                type: parsed.data.type,
                subjectKind: parsed.data.subjectKind,
                subjectUserId: parsed.data.subjectUserId ?? null,
                subjectName: parsed.data.subjectName,
                data: data.data,
            },
            { userId: guard.userId },
        );
        after(() => notifyRequest(request.id, { kind: 'created', approvalIds: createdApprovals.map((approval) => approval.id) }));
        return NextResponse.json({ success: true, id: request.id }, { status: 201 });
    } catch (error) {
        return requestErrorResponse(error, 'Der Antrag konnte nicht gespeichert werden.', 'api/request');
    }
}
