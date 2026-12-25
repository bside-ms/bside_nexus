import { NextResponse } from 'next/server';
import { deleteApprovalRule } from '@/lib/db/requestConfigActions';
import { handleRequestAdmin, writeRequestAdminLog } from '@/lib/request/routeHelpers';

interface RouteContext {
    params: Promise<{ id: string }>;
}

export async function DELETE(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleRequestAdmin(
        req,
        null,
        'api/request/admin/rules/[id]',
        'Die Regel konnte nicht gelöscht werden.',
        async (_, userId, ip) => {
            const rule = await deleteApprovalRule(id);
            await writeRequestAdminLog(
                userId,
                ip,
                'request.rule.delete',
                `Genehmigungsregel ${rule.requestType}: ${rule.field} = ${rule.value} gelöscht`,
            );
            return NextResponse.json({ success: true });
        },
    );
}
