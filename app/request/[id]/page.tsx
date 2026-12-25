import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import ApprovalSection from '@/components/request/ApprovalSection';
import NotificationRetry from '@/components/request/NotificationRetry';
import type { ProfileDifference } from '@/components/request/PersonSection';
import PersonSection from '@/components/request/PersonSection';
import RequestActionBar from '@/components/request/RequestActionBar';
import RequestDataView from '@/components/request/RequestDataView';
import RequestMessageForm from '@/components/request/RequestMessageForm';
import RequestPageShell from '@/components/request/RequestPageShell';
import RequestStatusBadge from '@/components/request/RequestStatusBadge';
import RequestTimeline from '@/components/request/RequestTimeline';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getKeyProfile, listKeyProfiles, listLinkableUsers } from '@/lib/db/keyActions';
import {
    countUndeliveredNotifications,
    findProfileSuggestions,
    getRequest,
    getRequestAccess,
    listLinkedProtocols,
    listRequestApprovals,
    listRequestEvents,
} from '@/lib/db/requestActions';
import { listApproverLists } from '@/lib/db/requestConfigActions';
import { formatProfileName } from '@/lib/key/constants';
import type { RequestVisibility } from '@/lib/request/constants';
import {
    formatRequestNumber,
    isOpenRequestStatus,
    REQUEST_SUBJECT_KIND_LABELS,
    toRequestStatus,
    toRequestSubjectKind,
} from '@/lib/request/constants';
import { getRequestTypeContext } from '@/lib/request/context';
import { requireRequestViewer } from '@/lib/request/pageAccess';
import { getRequestTypeDefinition } from '@/lib/request/types';
import type { RequestRecipient } from '@/lib/request/types/shared';
import { isRequestType, RECIPIENT_FIELD_LABELS } from '@/lib/request/types/shared';

const profileLabel = (profile: { firstName: string; lastName: string | null; profileNumber: number | null }): string =>
    `${formatProfileName(profile)}${profile.profileNumber === null ? '' : ` (Nr. ${profile.profileNumber})`}`;

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    const request = await getRequest((await params).id);
    if (request === null || !isRequestType(request.type)) {
        notFound();
    }
    const access = await getRequestAccess(request, viewer);
    if (!access.canView) {
        notFound();
    }

    const definition = getRequestTypeDefinition(request.type);
    const status = toRequestStatus(request.status);
    const isOpen = isOpenRequestStatus(status);
    const subjectKind = toRequestSubjectKind(request.subjectKind);
    const seesInternal = access.isHandler || access.isApprover;
    const parsed = definition.parse(request.data);
    const ctx = await getRequestTypeContext();

    const [events, approvals, protocols, undelivered] = await Promise.all([
        listRequestEvents(request.id, seesInternal),
        seesInternal ? listRequestApprovals(request.id, viewer.id, access.listIds) : Promise.resolve([]),
        listLinkedProtocols(request.id),
        access.isHandler ? countUndeliveredNotifications(request.id) : Promise.resolve(0),
    ]);

    // Person check, only for the key management.
    const showPerson = access.isHandler && request.category === 'keys' && definition.withRecipient;
    let personProps: Parameters<typeof PersonSection>[0] | null = null;
    if (showPerson) {
        const linked = request.subjectProfileId === null ? null : await getKeyProfile(request.subjectProfileId);
        const recipient = definition.recipient(request.data);
        const differences: Array<ProfileDifference> =
            linked === null || recipient === null
                ? []
                : (Object.keys(RECIPIENT_FIELD_LABELS) as Array<keyof RequestRecipient>)
                      .filter((field) => recipient[field] !== null && (recipient[field] ?? '') !== (linked[field] ?? ''))
                      .map((field) => ({
                          label: RECIPIENT_FIELD_LABELS[field],
                          request: recipient[field] ?? '',
                          profile: linked[field] ?? '',
                      }));
        const [suggestions, profiles] = await Promise.all([findProfileSuggestions(request), listKeyProfiles()]);
        personProps = {
            requestId: request.id,
            isOpen,
            canIssue: request.type === 'key' || request.type === 'transponder',
            linkedProfile: linked === null ? null : { id: linked.id, label: profileLabel(linked) },
            differences,
            suggestions: suggestions.map((suggestion) => ({
                id: suggestion.profile.id,
                label: profileLabel(suggestion.profile),
                reasons: suggestion.reasons,
            })),
            profiles: profiles
                .filter((profile) => profile.profileKind === 'person')
                .map((profile) => ({
                    id: profile.id,
                    label: `${profile.name}${profile.profileNumber === null ? '' : ` (Nr. ${profile.profileNumber})`}`,
                })),
        };
    }

    const [lists, users] = access.isHandler ? await Promise.all([listApproverLists(), listLinkableUsers()]) : [[], []];

    const visibilities: Array<RequestVisibility> = [
        ...(access.isRequester || access.isHandler ? (['public'] as const) : []),
        ...(seesInternal ? (['internal'] as const) : []),
    ];
    const number = formatRequestNumber(request.requestNumber);

    return (
        <RequestPageShell
            breadcrumbs={[
                ...(access.isHandler && !access.isRequester ? [{ title: 'Bearbeitung', url: '/request/inbox' }] : []),
                { title: number },
            ]}
            title={
                <span className="flex flex-wrap items-center gap-3">
                    {number} · {definition.label}
                    <RequestStatusBadge status={status} />
                </span>
            }
            description={`Für ${request.subjectName} (${REQUEST_SUBJECT_KIND_LABELS[subjectKind]}) · ${definition.summary(request.data, ctx)}`}
        >
            {undelivered > 0 && <NotificationRetry requestId={request.id} count={undelivered} />}

            <RequestActionBar
                requestId={request.id}
                status={status}
                isRequester={access.isRequester}
                isHandler={access.isHandler}
                isAssignee={request.assigneeId === viewer.id}
            />

            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <div className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Angaben</CardTitle>
                            {subjectKind === 'user' && !access.isHandler && (
                                <CardDescription>Die Kontaktdaten für die Quittung ergänzt die Schlüsselverwaltung.</CardDescription>
                            )}
                        </CardHeader>
                        <CardContent>
                            {parsed.ok ? (
                                <RequestDataView
                                    type={request.type}
                                    data={parsed.data}
                                    ctx={ctx}
                                    showRecipient={access.isHandler || subjectKind !== 'user'}
                                />
                            ) : (
                                <p className="text-sm text-muted-foreground">
                                    Die Angaben passen nicht mehr zum Formular. Bitte über „Angaben ändern“ prüfen.
                                </p>
                            )}
                            {protocols.length > 0 && (
                                <p className="mt-4 text-sm">
                                    Protokolle:{' '}
                                    {protocols.map((protocol, index) => (
                                        <span key={protocol.id}>
                                            {index > 0 && ', '}
                                            {access.isHandler ? (
                                                <Link href={`/key/protocols/${protocol.id}`} className="underline">
                                                    {protocol.protocolNumber}
                                                </Link>
                                            ) : (
                                                protocol.protocolNumber
                                            )}
                                        </span>
                                    ))}
                                </p>
                            )}
                        </CardContent>
                    </Card>

                    {personProps !== null && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Person prüfen</CardTitle>
                                <CardDescription>
                                    Ein Profil wird nie automatisch angelegt. Ordne ein vorhandenes zu oder lege es bewusst an.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <PersonSection {...personProps} />
                            </CardContent>
                        </Card>
                    )}

                    {seesInternal && (
                        <Card>
                            <CardHeader>
                                <CardTitle>Genehmigungen</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ApprovalSection
                                    requestId={request.id}
                                    approvals={approvals}
                                    isHandler={access.isHandler}
                                    isOpen={isOpen}
                                    lists={lists.map((list) => ({ id: list.id, label: list.label, memberCount: list.members.length }))}
                                    users={users}
                                />
                            </CardContent>
                        </Card>
                    )}
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Verlauf</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <RequestTimeline events={events} ctx={ctx} />
                        <RequestMessageForm requestId={request.id} visibilities={visibilities} />
                    </CardContent>
                </Card>
            </div>
        </RequestPageShell>
    );
}
