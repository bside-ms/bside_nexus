import { NextResponse } from 'next/server';
import { getUserLabel } from '@/lib/db/keyActions';
import { addApproverListMember, getApproverList, removeApproverListMember } from '@/lib/db/requestConfigActions';
import { handleRequestAdmin, writeRequestAdminLog } from '@/lib/request/routeHelpers';
import { approverListMemberSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

const describe = async (listId: string, userId: string): Promise<string> =>
    `„${(await getApproverList(listId))?.label ?? listId}“: ${(await getUserLabel(userId)) ?? userId}`;

export async function POST(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleRequestAdmin(
        req,
        approverListMemberSchema,
        'api/request/admin/lists/[id]/members',
        'Die Person konnte nicht eingetragen werden.',
        async (data, userId, ip) => {
            await addApproverListMember(id, data.userId, userId);
            await writeRequestAdminLog(
                userId,
                ip,
                'request.list.member.add',
                `Genehmiger-Liste ${await describe(id, data.userId)} eingetragen`,
            );
            return NextResponse.json({ success: true });
        },
    );
}

export async function DELETE(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const { id } = await ctx.params;
    return handleRequestAdmin(
        req,
        approverListMemberSchema,
        'api/request/admin/lists/[id]/members',
        'Die Person konnte nicht ausgetragen werden.',
        async (data, userId, ip) => {
            await removeApproverListMember(id, data.userId);
            await writeRequestAdminLog(
                userId,
                ip,
                'request.list.member.remove',
                `Genehmiger-Liste ${await describe(id, data.userId)} ausgetragen`,
            );
            return NextResponse.json({ success: true });
        },
    );
}
