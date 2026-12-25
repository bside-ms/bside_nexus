import { NextResponse } from 'next/server';
import { deleteApproverList, updateApproverList } from '@/lib/db/requestConfigActions';
import { handleRequestAdmin, writeRequestAdminLog } from '@/lib/request/routeHelpers';
import { approverListSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

export async function PATCH(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleRequestAdmin(
        req,
        approverListSchema,
        'api/request/admin/lists/[id]',
        'Die Liste konnte nicht gespeichert werden.',
        async (data, userId, ip) => {
            const list = await updateApproverList(id, data);
            await writeRequestAdminLog(userId, ip, 'request.list.update', `Genehmiger-Liste „${list.label}“ geändert`);
            return NextResponse.json({ success: true });
        },
    );
}

export async function DELETE(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleRequestAdmin(
        req,
        null,
        'api/request/admin/lists/[id]',
        'Die Liste konnte nicht gelöscht werden.',
        async (_, userId, ip) => {
            const list = await deleteApproverList(id);
            await writeRequestAdminLog(userId, ip, 'request.list.delete', `Genehmiger-Liste „${list.label}“ gelöscht`);
            return NextResponse.json({ success: true });
        },
    );
}
