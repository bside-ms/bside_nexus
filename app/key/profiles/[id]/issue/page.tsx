import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import type { InitialIssueLine } from '@/components/key/IssueForm';
import IssueForm from '@/components/key/IssueForm';
import KeyPageShell from '@/components/key/KeyPageShell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { RequestEntry } from '@/db/schema';
import { getKeyProfile, getProfileKind, listKeyTypes } from '@/lib/db/keyActions';
import { getRequest } from '@/lib/db/requestActions';
import { formatProfileName } from '@/lib/key/constants';
import requireKeyPageAccess from '@/lib/key/requireKeyPageAccess';
import { formatRequestNumber } from '@/lib/request/constants';
import { keyRequestSchema } from '@/lib/request/types/keyRequest';
import { TRANSPONDER_REASON_LABELS, transponderRequestSchema } from '@/lib/request/types/transponderRequest';

// Lines of an issuance for a key or transponder request. Unknown key types are left out.
const linesFromRequest = (request: RequestEntry): Array<InitialIssueLine> => {
    if (request.type === 'key') {
        const parsed = keyRequestSchema.safeParse(request.data);
        return parsed.success
            ? parsed.data.positions.flatMap((position) =>
                  position.keyTypeId === null
                      ? []
                      : [{ lineType: 'key' as const, keyTypeId: position.keyTypeId, quantity: position.quantity }],
              )
            : [];
    }
    if (request.type === 'transponder') {
        const parsed = transponderRequestSchema.safeParse(request.data);
        return parsed.success
            ? Array.from({ length: parsed.data.quantity }, () => ({
                  lineType: 'transponder' as const,
                  description: `Transponder (${TRANSPONDER_REASON_LABELS[parsed.data.reason]})`,
              }))
            : [];
    }
    return [];
};

export default async function KeyIssuePage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ request?: string }>;
}): Promise<ReactElement> {
    await requireKeyPageAccess();
    const { id } = await params;
    const profile = await getKeyProfile(id);
    if (profile === null) {
        notFound();
    }
    const requestId = (await searchParams).request;
    const request = requestId === undefined ? null : await getRequest(requestId);
    const fromRequest = request !== null && request.category === 'keys' ? request : null;
    const keyTypes = await listKeyTypes();
    const name = formatProfileName(profile);
    const isSafe = getProfileKind(profile) === 'safe';

    return (
        <KeyPageShell
            breadcrumbs={[
                { title: 'Personen und Tresore', url: '/key/profiles' },
                { title: name, url: `/key/profiles/${id}` },
                { title: isSafe ? 'Hineinlegen' : 'Ausgabe' },
            ]}
            title={isSafe ? `In den Tresor legen: ${name}` : `Schlüssel ausgeben an ${name}`}
            description={
                isSafe
                    ? undefined
                    : 'Nach dem Speichern kannst du die Quittung als PDF herunterladen, ausdrucken und unterschreiben lassen.'
            }
        >
            {fromRequest !== null && (
                <Alert>
                    <AlertDescription>
                        Vorausgefüllt aus Antrag{' '}
                        <Link href={`/request/${fromRequest.id}`} className="underline">
                            {formatRequestNumber(fromRequest.requestNumber)}
                        </Link>
                        . Die Protokolle werden mit dem Antrag verknüpft. Unbekannte Schließungen und Transpondernummern bitte ergänzen.
                    </AlertDescription>
                </Alert>
            )}
            {keyTypes.length === 0 ? (
                <p className="text-muted-foreground">Lege zuerst unter „Schließungen“ die Schlüsselarten an.</p>
            ) : (
                <IssueForm
                    profileId={id}
                    isSafe={isSafe}
                    keyTypes={keyTypes}
                    initialLines={fromRequest === null ? undefined : linesFromRequest(fromRequest)}
                    requestId={fromRequest?.id}
                />
            )}
        </KeyPageShell>
    );
}
