'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ReactElement } from 'react';
import type { RecipientValue, RequestFormMode, SubjectValue } from '@/components/request/forms/FormParts';
import {
    isRecipientValueComplete,
    RecipientFields,
    SubjectFields,
    TermsField,
    toRecipientValue,
} from '@/components/request/forms/FormParts';
import useRequestSubmit from '@/components/request/forms/useRequestSubmit';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { RequestRecipient } from '@/lib/request/types/shared';
import { EMPTY_RECIPIENT } from '@/lib/request/types/shared';
import type { TransponderReason, TransponderRequestData } from '@/lib/request/types/transponderRequest';
import {
    TRANSPONDER_DOOR_LABELS,
    TRANSPONDER_PRICE_HINT,
    TRANSPONDER_REASON_DETAIL_LABELS,
    TRANSPONDER_REASON_LABELS,
    TRANSPONDER_REASONS,
    transponderCostBearer,
    transponderDoorsFor,
} from '@/lib/request/types/transponderRequest';

interface TransponderRequestFormProps {
    mode: RequestFormMode;
    users: Array<LinkableUser>;
    initial: TransponderRequestData | null;
    ownRecipient: RequestRecipient | null;
}

const TransponderRequestForm = ({ mode, users, initial, ownRecipient }: TransponderRequestFormProps): ReactElement => {
    const [subject, setSubject] = useState<SubjectValue>({ kind: mode.subjectKind, userId: '', name: '' });
    const [recipient, setRecipient] = useState<RecipientValue>(
        toRecipientValue(initial?.recipient ?? (mode.subjectKind === 'self' ? ownRecipient : null)),
    );
    const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1));
    const [reason, setReason] = useState<TransponderReason | ''>(initial?.reason ?? '');
    const [reasonDetail, setReasonDetail] = useState(initial?.reasonDetail ?? '');
    const [firstTransponder, setFirstTransponder] = useState(initial?.nuevFirstTransponder ?? false);
    const [usesRehearsalRooms, setUsesRehearsalRooms] = useState(initial?.nuevUsesRehearsalRooms ?? false);
    const [terms, setTerms] = useState(initial !== null);
    const { isLoading, submit } = useRequestSubmit('transponder', mode.requestId, subject);

    const isCreate = mode.requestId === null;
    const showRecipient = isCreate ? subject.kind !== 'user' : mode.showRecipient;
    const detailLabel = reason === '' ? undefined : TRANSPONDER_REASON_DETAIL_LABELS[reason];

    const changeSubject = (value: SubjectValue): void => {
        if (value.kind === 'self' && subject.kind !== 'self' && ownRecipient !== null) {
            setRecipient(toRecipientValue(ownRecipient));
        }
        setSubject(value);
    };

    const canSubmit =
        reason !== '' &&
        /^[1-3]$/.test(quantity) &&
        (detailLabel === undefined || reasonDetail.trim() !== '') &&
        terms &&
        (!showRecipient || subject.kind === 'user' || isRecipientValueComplete(recipient)) &&
        (subject.kind !== 'user' || !isCreate || subject.userId !== '');

    const onSubmit = async (): Promise<void> => {
        await submit({
            recipient: showRecipient ? recipient : EMPTY_RECIPIENT,
            quantity: Number(quantity),
            reason,
            reasonDetail: detailLabel === undefined ? null : reasonDetail,
            nuevFirstTransponder: reason === 'nuev' ? firstTransponder : null,
            nuevUsesRehearsalRooms: reason === 'nuev' ? usesRehearsalRooms : null,
            termsAccepted: terms,
        });
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Für wen?</CardTitle>
                    <CardDescription>
                        {subject.kind === 'user'
                            ? 'Die Kontaktdaten für die Quittung ergänzt die Schlüsselverwaltung aus dem Profil der Person.'
                            : 'Die Kontaktdaten kommen auf die Quittung, die bei der Übergabe unterschrieben wird.'}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {isCreate && <SubjectFields value={subject} onChange={changeSubject} users={users} askName={false} />}
                    {showRecipient && <RecipientFields value={recipient} onChange={setRecipient} />}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Warum wird der Transponder gebraucht?</CardTitle>
                    <CardDescription>
                        Bitte gib einen Grund an. Für weitere Türen gibt es später den Antrag „Transponder erweitern“.{' '}
                        {TRANSPONDER_PRICE_HINT}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-[1fr_6rem]">
                        <div className="grid gap-1.5">
                            <Label htmlFor="reason">Grund</Label>
                            <Select value={reason} onValueChange={(value) => setReason(value as TransponderReason)}>
                                <SelectTrigger id="reason">
                                    <SelectValue placeholder="Grund wählen" />
                                </SelectTrigger>
                                <SelectContent>
                                    {TRANSPONDER_REASONS.map((entry) => (
                                        <SelectItem key={entry} value={entry}>
                                            {TRANSPONDER_REASON_LABELS[entry]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="quantity">Anzahl</Label>
                            <Input
                                id="quantity"
                                inputMode="numeric"
                                value={quantity}
                                onChange={(event) => setQuantity(event.target.value)}
                            />
                        </div>
                    </div>
                    {detailLabel !== undefined && (
                        <div className="grid gap-1.5">
                            <Label htmlFor="reason-detail">{detailLabel}</Label>
                            <Input id="reason-detail" value={reasonDetail} onChange={(event) => setReasonDetail(event.target.value)} />
                        </div>
                    )}
                    {reason === 'nuev' && (
                        <div className="space-y-2">
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="first"
                                    checked={firstTransponder}
                                    onCheckedChange={(state) => setFirstTransponder(state === true)}
                                />
                                <Label htmlFor="first">Es ist der erste Transponder zu diesem Vertrag.</Label>
                            </div>
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="rehearsal"
                                    checked={usesRehearsalRooms}
                                    onCheckedChange={(state) => setUsesRehearsalRooms(state === true)}
                                />
                                <Label htmlFor="rehearsal">Die Person nutzt die Proberäume.</Label>
                            </div>
                        </div>
                    )}
                    {reason !== '' && reason !== 'other' && (
                        <p className="rounded-lg bg-muted p-3 text-sm">
                            Türen:{' '}
                            {transponderDoorsFor(reason, usesRehearsalRooms)
                                .map((door) => TRANSPONDER_DOOR_LABELS[door])
                                .join(', ')}
                            <br />
                            Kosten: {transponderCostBearer(reason, firstTransponder)}
                        </p>
                    )}
                    {isCreate && <TermsField checked={terms} onChange={setTerms} />}
                </CardContent>
            </Card>

            <div className="flex justify-end">
                <Button onClick={onSubmit} disabled={!canSubmit || isLoading}>
                    {isLoading && <Loader2 className="animate-spin" />}
                    {isCreate ? 'Antrag einreichen' : 'Änderungen speichern'}
                </Button>
            </div>
        </div>
    );
};

export default TransponderRequestForm;
