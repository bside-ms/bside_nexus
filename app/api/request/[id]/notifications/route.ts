import { NextResponse } from 'next/server';
import { retryRequestNotifications } from '@/lib/request/notifications';
import { forbidden, guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';

interface RouteContext {
    params: Promise<{ id: string }>;
}

// Sends the Mattermost messages of a request again that failed before.
export async function POST(_: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const loaded = await loadRequestForRoute((await ctx.params).id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    if (!loaded.access.isHandler) {
        return forbidden('Nur Bearbeitende können Nachrichten erneut senden.');
    }

    try {
        const count = await retryRequestNotifications(loaded.request.id);
        return NextResponse.json({ success: true, count });
    } catch (error) {
        return requestErrorResponse(error, 'Die Nachrichten konnten nicht gesendet werden.', 'api/request/[id]/notifications');
    }
}
