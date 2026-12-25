import { NextResponse } from 'next/server';
import { createApprovalRule } from '@/lib/db/requestConfigActions';
import { RequestActionError } from '@/lib/request/errors';
import { handleRequestAdmin, writeRequestAdminLog } from '@/lib/request/routeHelpers';
import { getRequestTypeDefinition } from '@/lib/request/types';
import { approvalRuleSchema } from '@/lib/validation/requestSchemas';

export async function POST(req: Request): Promise<NextResponse> {
    return handleRequestAdmin(
        req,
        approvalRuleSchema,
        'api/request/admin/rules',
        'Die Regel konnte nicht gespeichert werden.',
        async (data, userId, ip) => {
            const definition = getRequestTypeDefinition(data.requestType);
            if (!definition.ruleFields.some((ruleField) => ruleField.field === data.field)) {
                throw new RequestActionError('Für dieses Feld gibt es keine Regeln.');
            }
            await createApprovalRule(data, userId);
            await writeRequestAdminLog(
                userId,
                ip,
                'request.rule.create',
                `Genehmigungsregel ${definition.label}: ${data.field} = ${data.value} → Liste ${data.listId}`,
            );
            return NextResponse.json({ success: true }, { status: 201 });
        },
    );
}
