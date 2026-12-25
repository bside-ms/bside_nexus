import { NextResponse } from 'next/server';
import { createProfileFromRequest, linkRequestProfile } from '@/lib/db/requestActions';
import { readJson, validationErrorResponse } from '@/lib/key/routeHelpers';
import { forbidden, guardRequestRoute, loadRequestForRoute, requestErrorResponse } from '@/lib/request/routeHelpers';
import { parseOrError } from '@/lib/validation/keySchemas';
import { requestPersonSchema } from '@/lib/validation/requestSchemas';

interface RouteContext {
    params: Promise<{ id: string }>;
}

// Links the request to a key profile, or creates the profile from the request data.
export async function POST(req: Request, ctx: RouteContext): Promise<NextResponse> {
    const guard = await guardRequestRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }
    const loaded = await loadRequestForRoute((await ctx.params).id, guard);
    if (loaded instanceof NextResponse) {
        return loaded;
    }
    if (!loaded.access.isHandler || loaded.request.category !== 'keys') {
        return forbidden('Nur die Schlüsselverwaltung kann Profile zuordnen.');
    }
    const parsed = parseOrError(requestPersonSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const actor = { userId: guard.userId };
        const request =
            parsed.data.mode === 'create'
                ? await createProfileFromRequest(loaded.request.id, actor)
                : await linkRequestProfile(loaded.request.id, parsed.data.profileId, actor, false);
        return NextResponse.json({ success: true, profileId: request.subjectProfileId });
    } catch (error) {
        return requestErrorResponse(error, 'Das Profil konnte nicht zugeordnet werden.', 'api/request/[id]/person');
    }
}
