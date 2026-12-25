import { NextResponse } from 'next/server';
import { createApproverList } from '@/lib/db/requestConfigActions';
import { handleRequestAdmin, writeRequestAdminLog } from '@/lib/request/routeHelpers';
import { approverListSchema } from '@/lib/validation/requestSchemas';

export async function POST(req: Request): Promise<NextResponse> {
    return handleRequestAdmin(
        req,
        approverListSchema,
        'api/request/admin/lists',
        'Die Liste konnte nicht angelegt werden.',
        async (data, userId, ip) => {
            const list = await createApproverList(data, userId);
            await writeRequestAdminLog(userId, ip, 'request.list.create', `Genehmiger-Liste „${list.label}“ angelegt`);
            return NextResponse.json({ success: true, id: list.id }, { status: 201 });
        },
    );
}
