import { type NextRequest, NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { canManageUser } from '@/lib/db/hrpAdminActions';
import { HRP_ADMIN_ROLE } from '@/lib/hrp/adminAccess';
import { getVacationAccountDetails } from '@/lib/hrp/vacation';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

export async function GET(req: NextRequest): Promise<NextResponse> {
    const session = await getUserSession();
    if (session === null || !(session.roles?.includes('arbeitszeiterfassung') ?? false)) {
        return NextResponse.json({ message: 'You are not authorized to perform this action.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get('date');
    const userIdParam = searchParams.get('userId');
    const employerGroupIdParam = searchParams.get('employerGroupId');
    const employerGroupId = isNotEmptyString(employerGroupIdParam) ? employerGroupIdParam : undefined;

    if (!isNotEmptyString(dateParam)) {
        return NextResponse.json({ message: 'Date parameter is required.' }, { status: 400 });
    }

    const targetDate = new Date(dateParam);
    if (isNaN(targetDate.getTime())) {
        return NextResponse.json({ message: 'Invalid date format.' }, { status: 400 });
    }

    let targetUserId = session.id;
    if (isNotEmptyString(userIdParam) && userIdParam !== session.id) {
        // Admins only see people with a contract they manage.
        if (!session.roles.includes(HRP_ADMIN_ROLE) || !(await canManageUser(session.id, userIdParam, employerGroupId))) {
            return NextResponse.json({ message: 'You are not authorized to view other users vacation data.' }, { status: 403 });
        }
        targetUserId = userIdParam;
    }

    try {
        const vacationDetails = await getVacationAccountDetails(targetUserId, targetDate, employerGroupId);
        return NextResponse.json(vacationDetails);
    } catch {
        return NextResponse.json({ message: 'Failed to get vacation account details.' }, { status: 500 });
    }
}
