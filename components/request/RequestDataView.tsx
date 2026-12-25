import type { ReactElement, ReactNode } from 'react';
import type { KeyRequestData } from '@/lib/request/types/keyRequest';
import type { RequestTypeContext } from '@/lib/request/types/shared';
import type { RequestRecipient, RequestType } from '@/lib/request/types/shared';
import { formatRecipientName, RECIPIENT_FIELD_LABELS } from '@/lib/request/types/shared';
import type { TransponderExtensionData, TransponderRequestData } from '@/lib/request/types/transponderRequest';
import {
    TRANSPONDER_DOOR_LABELS,
    TRANSPONDER_REASON_DETAIL_LABELS,
    TRANSPONDER_REASON_LABELS,
    transponderAllowedDoors,
    transponderCostBearer,
    transponderDoorsFor,
} from '@/lib/request/types/transponderRequest';

const Row = ({ label, children }: { label: string; children: ReactNode }): ReactElement => (
    <>
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="whitespace-pre-wrap">{children}</dd>
    </>
);

const RecipientRows = ({ recipient }: { recipient: RequestRecipient }): ReactElement => {
    const address = [
        [recipient.addressStreet, recipient.addressHouseNumber].filter(Boolean).join(' '),
        [recipient.addressZipCode, recipient.addressCity].filter(Boolean).join(' '),
    ]
        .filter((part) => part !== '')
        .join(', ');
    return (
        <>
            <Row label="Name">{formatRecipientName(recipient) || '–'}</Row>
            <Row label="Adresse">{address === '' ? '–' : address}</Row>
            <Row label={RECIPIENT_FIELD_LABELS.emailAddress}>{recipient.emailAddress ?? '–'}</Row>
            <Row label={RECIPIENT_FIELD_LABELS.phoneNumber}>{recipient.phoneNumber ?? '–'}</Row>
        </>
    );
};

interface DataRowsInput {
    type: RequestType;
    data: Record<string, unknown>;
    ctx: RequestTypeContext;
    // The requester does not see the contact data of another account.
    showRecipient: boolean;
}

const dataRows = ({ type, data, ctx, showRecipient }: DataRowsInput): ReactNode => {
    if (type === 'key') {
        const keyData = data as KeyRequestData;
        return (
            <>
                {showRecipient && <RecipientRows recipient={keyData.recipient} />}
                <Row label="Schlüssel">
                    {keyData.positions
                        .map(
                            (position) =>
                                `${position.quantity}× ${position.keyTypeId === null ? 'Schließung unbekannt' : ctx.keyTypeLabel(position.keyTypeId)}${position.room === null ? '' : ` (Raum: ${position.room})`}`,
                        )
                        .join('\n')}
                </Row>
                <Row label="Wofür">{keyData.reason}</Row>
                <Row label="Kosten">{keyData.costBearer === 'self' ? 'trägt die Person selbst' : (keyData.costBearerText ?? '–')}</Row>
            </>
        );
    }
    if (type === 'transponder') {
        const transponder = data as TransponderRequestData;
        const detailLabel = TRANSPONDER_REASON_DETAIL_LABELS[transponder.reason];
        return (
            <>
                {showRecipient && <RecipientRows recipient={transponder.recipient} />}
                <Row label="Anzahl">{transponder.quantity}</Row>
                <Row label="Grund">{TRANSPONDER_REASON_LABELS[transponder.reason]}</Row>
                {detailLabel !== undefined && <Row label={detailLabel}>{transponder.reasonDetail ?? '–'}</Row>}
                {transponder.reason === 'nuev' && (
                    <Row label="Vertrag">
                        {transponder.nuevFirstTransponder === true ? 'erster Transponder zum Vertrag' : 'weiterer Transponder'}
                        {transponder.nuevUsesRehearsalRooms === true ? ', nutzt die Proberäume' : ''}
                    </Row>
                )}
                <Row label="Türen">
                    {transponder.reason === 'other'
                        ? 'entscheiden die Bearbeitenden'
                        : transponderDoorsFor(transponder.reason, transponder.nuevUsesRehearsalRooms)
                              .map((door) => TRANSPONDER_DOOR_LABELS[door])
                              .join(', ')}
                </Row>
                <Row label="Kosten">{transponderCostBearer(transponder.reason, transponder.nuevFirstTransponder)}</Row>
            </>
        );
    }
    const extension = data as TransponderExtensionData;
    const extensionDetailLabel = TRANSPONDER_REASON_DETAIL_LABELS[extension.reason];
    const outside = extension.doors.filter((door) => !transponderAllowedDoors(extension.reason).includes(door));
    return (
        <>
            <Row label="Transponder">{extension.transponderSerial}</Row>
            <Row label="Weitere Türen">{extension.doors.map((door) => TRANSPONDER_DOOR_LABELS[door]).join(', ')}</Row>
            <Row label="Grund">{TRANSPONDER_REASON_LABELS[extension.reason]}</Row>
            {extensionDetailLabel !== undefined && <Row label={extensionDetailLabel}>{extension.reasonDetail ?? '–'}</Row>}
            {outside.length > 0 && (
                <Row label="Hinweis">{`${outside.map((door) => TRANSPONDER_DOOR_LABELS[door]).join(', ')} gehört nicht zu diesem Grund.`}</Row>
            )}
        </>
    );
};

// Shows the form data of a request. The data was checked against the type's schema before.
const RequestDataView = ({ type, data, ctx, showRecipient }: DataRowsInput): ReactElement => (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">{dataRows({ type, data, ctx, showRecipient })}</dl>
);

export default RequestDataView;
