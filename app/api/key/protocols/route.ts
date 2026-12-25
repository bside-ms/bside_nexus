import { after, NextResponse } from 'next/server';
import { getKeyProfile } from '@/lib/db/keyActions';
import { createProtocols, describeProtocolForLog } from '@/lib/db/keyProtocolActions';
import { getRequest, linkRequestProtocols } from '@/lib/db/requestActions';
import { formatProfileName } from '@/lib/key/constants';
import { KeyActionError } from '@/lib/key/errors';
import { errorResponse, guardKeyRoute, readJson, validationErrorResponse, writeKeyLog } from '@/lib/key/routeHelpers';
import { notifyRequest } from '@/lib/request/notifications';
import { parseOrError, protocolCreateSchema } from '@/lib/validation/keySchemas';

// Creates one protocol per 4 lines (issuance, return or loss).
export async function POST(req: Request): Promise<NextResponse> {
    const guard = await guardKeyRoute();
    if (guard instanceof NextResponse) {
        return guard;
    }

    const parsed = parseOrError(protocolCreateSchema, await readJson(req));
    if (!parsed.ok) {
        return validationErrorResponse(parsed.error);
    }

    try {
        const requestId = parsed.data.requestId ?? null;
        if (requestId !== null) {
            const request = await getRequest(requestId);
            if (request?.category !== 'keys' || parsed.data.protocolType !== 'issuance') {
                throw new KeyActionError('Der Antrag passt nicht zu dieser Ausgabe.');
            }
        }
        const protocols = await createProtocols(parsed.data, guard);
        const profile = await getKeyProfile(parsed.data.userProfileId);
        const recipientName = profile === null ? parsed.data.userProfileId : formatProfileName(profile);
        await writeKeyLog(
            req,
            guard,
            'key.protocol.create',
            describeProtocolForLog(protocols, parsed.data.protocolType, recipientName),
            profile?.userId ?? null,
        );
        if (requestId !== null) {
            // The protocols exist at this point. A failed link must not make the user create them again.
            try {
                await linkRequestProtocols(requestId, protocols, { userId: guard.userId });
                const numbers = protocols.map((protocol) => protocol.protocolNumber).join(', ');
                after(() => notifyRequest(requestId, { kind: 'linked', text: `Ausgabeprotokoll ${numbers} angelegt.` }));
            } catch (error) {
                // eslint-disable-next-line no-console
                console.error('[api/key/protocols] linking the request failed', error);
            }
        }
        return NextResponse.json({ success: true, protocols }, { status: 201 });
    } catch (error) {
        return errorResponse(error, 'Das Protokoll konnte nicht angelegt werden.');
    }
}
