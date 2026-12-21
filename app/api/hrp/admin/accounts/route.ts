import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { buildAccountsCsv, getAccountsFileName, loadAccountsOverview, parseAccountsQuery } from '@/lib/hrp/accountsOverview';
import { HRP_ADMIN_ROLE } from '@/lib/hrp/adminAccess';
import { toBerlinDateString } from '@/lib/hrp/hrpLogic';

// CSV export of the flexitime and vacation accounts.
export async function GET(req: NextRequest): Promise<NextResponse> {
    const session = await getUserSession();
    if (session === null) {
        return NextResponse.json({ success: false, message: 'Nicht angemeldet.' }, { status: 401 });
    }
    if (!(session.roles?.includes(HRP_ADMIN_ROLE) ?? false)) {
        return NextResponse.json({ success: false, message: 'Du darfst die Konten nicht abrufen.' }, { status: 403 });
    }

    const today = toBerlinDateString(new Date());
    const query = parseAccountsQuery((key) => req.nextUrl.searchParams.get(key) ?? undefined, today);

    try {
        const overview = await loadAccountsOverview(session.id, query, today);
        if (overview.groups.length === 0) {
            return NextResponse.json({ success: false, message: 'Du verwaltest keine Verträge.' }, { status: 403 });
        }

        return new NextResponse(buildAccountsCsv(overview), {
            status: 200,
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="${getAccountsFileName(overview)}"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch {
        return NextResponse.json(
            { success: false, message: 'Es ist ein Fehler aufgetreten. Bitte versuche es später erneut.' },
            { status: 500 },
        );
    }
}
