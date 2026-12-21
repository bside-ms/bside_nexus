import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { isGlobalAdmin } from '@/lib/db/groupActions';
import { reopenPayrollHourly } from '@/lib/db/hrpAdminActions';
import { HrpValidationError } from '@/lib/hrp/corrections';
import { getClientIP } from '@/lib/utils/getClientIP';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { payrollReopenSchema } from '@/lib/validation/hrpSchemas';
import { parseOrError } from '@/lib/validation/keySchemas';

export async function POST(req: NextRequest): Promise<NextResponse> {
    const session = await getUserSession();
    if (session === null) {
        return NextResponse.json({ success: false, message: 'Du bist nicht eingeloggt.' }, { status: 401 });
    }
    if (!isGlobalAdmin(session.id)) {
        return NextResponse.json({ success: false, message: 'Nur System-Admins dürfen Abrechnungen wieder öffnen.' }, { status: 403 });
    }

    const parsed = parseOrError(payrollReopenSchema, await req.json());
    if (!parsed.ok) {
        return NextResponse.json({ success: false, message: 'Ungültige Eingaben.', ...parsed.error }, { status: 400 });
    }

    try {
        const ipAddress = getClientIP(req);
        const result = await reopenPayrollHourly(parsed.data.payrollId, {
            userId: session.id,
            ipAddress: isNotEmptyString(ipAddress) ? ipAddress : 'unknown',
        });
        return NextResponse.json({ success: true, ...result });
    } catch (error) {
        if (error instanceof HrpValidationError) {
            return NextResponse.json({ success: false, message: error.message }, { status: 409 });
        }
        return NextResponse.json(
            { success: false, message: 'Es ist ein Fehler aufgetreten. Bitte versuche es später erneut.' },
            { status: 500 },
        );
    }
}
