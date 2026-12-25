'use client';

import { useState } from 'react';
import { KeyRound, Loader2, PlusCircle, Trash2 } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { KeyTypeOption } from '@/lib/request/context';
import type { KeyCostBearer, KeyRequestData } from '@/lib/request/types/keyRequest';
import { KEY_PRICE_HINT, KEY_REQUEST_MAX_POSITIONS } from '@/lib/request/types/keyRequest';
import type { RequestRecipient } from '@/lib/request/types/shared';
import { EMPTY_RECIPIENT } from '@/lib/request/types/shared';

const UNKNOWN = '__unknown__';

interface Position {
    id: number;
    keyTypeId: string;
    quantity: string;
    room: string;
}

interface KeyRequestFormProps {
    mode: RequestFormMode;
    users: Array<LinkableUser>;
    keyTypes: Array<KeyTypeOption>;
    initial: KeyRequestData | null;
    ownRecipient: RequestRecipient | null;
}

const KeyRequestForm = ({ mode, users, keyTypes, initial, ownRecipient }: KeyRequestFormProps): ReactElement => {
    const [subject, setSubject] = useState<SubjectValue>({ kind: mode.subjectKind, userId: '', name: '' });
    const [recipient, setRecipient] = useState<RecipientValue>(
        toRecipientValue(initial?.recipient ?? (mode.subjectKind === 'self' ? ownRecipient : null)),
    );
    const [positions, setPositions] = useState<Array<Position>>(
        initial?.positions.map((position, index) => ({
            id: index + 1,
            keyTypeId: position.keyTypeId ?? UNKNOWN,
            quantity: String(position.quantity),
            room: position.room ?? '',
        })) ?? [{ id: 1, keyTypeId: '', quantity: '1', room: '' }],
    );
    const [nextId, setNextId] = useState((initial?.positions.length ?? 1) + 1);
    const [reason, setReason] = useState(initial?.reason ?? '');
    const [costBearer, setCostBearer] = useState<KeyCostBearer>(initial?.costBearer ?? 'self');
    const [costBearerText, setCostBearerText] = useState(initial?.costBearerText ?? '');
    const [terms, setTerms] = useState(initial !== null);
    const { isLoading, submit } = useRequestSubmit('key', mode.requestId, subject);

    const isCreate = mode.requestId === null;
    const showRecipient = isCreate ? subject.kind !== 'user' : mode.showRecipient;

    const changeSubject = (value: SubjectValue): void => {
        if (value.kind === 'self' && subject.kind !== 'self' && ownRecipient !== null) {
            setRecipient(toRecipientValue(ownRecipient));
        }
        setSubject(value);
    };

    const updatePosition = (id: number, patch: Partial<Position>): void => {
        setPositions((current) => current.map((position) => (position.id === id ? { ...position, ...patch } : position)));
    };

    const positionsComplete = positions.every(
        (position) =>
            position.keyTypeId !== '' && /^\d+$/.test(position.quantity) && (position.keyTypeId !== UNKNOWN || position.room.trim() !== ''),
    );
    const canSubmit =
        positions.length > 0 &&
        positionsComplete &&
        reason.trim().length >= 3 &&
        (costBearer === 'self' || costBearerText.trim() !== '') &&
        terms &&
        (!showRecipient || subject.kind === 'user' || isRecipientValueComplete(recipient)) &&
        (subject.kind !== 'user' || !isCreate || subject.userId !== '');

    const onSubmit = async (): Promise<void> => {
        await submit({
            recipient: showRecipient ? recipient : EMPTY_RECIPIENT,
            positions: positions.map((position) => ({
                keyTypeId: position.keyTypeId === UNKNOWN ? null : position.keyTypeId,
                quantity: Number(position.quantity),
                room: position.room,
            })),
            reason,
            costBearer,
            costBearerText: costBearer === 'other' ? costBearerText : null,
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
                    <CardTitle>Welche Schlüssel?</CardTitle>
                    <CardDescription>Wenn du die Schließung nicht kennst, wähle „Weiß ich nicht“ und beschreibe den Raum.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {positions.map((position) => (
                        <div key={position.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_6rem_auto] sm:items-end">
                            <div className="grid gap-1.5">
                                <Label htmlFor={`position-${position.id}-type`} className="flex items-center gap-1.5">
                                    <KeyRound className="size-4" /> Schließung
                                </Label>
                                <Select
                                    value={position.keyTypeId}
                                    onValueChange={(value) => updatePosition(position.id, { keyTypeId: value })}
                                >
                                    <SelectTrigger id={`position-${position.id}-type`}>
                                        <SelectValue placeholder="Schließung wählen" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={UNKNOWN}>Weiß ich nicht</SelectItem>
                                        {keyTypes.map((keyType) => (
                                            <SelectItem key={keyType.id} value={keyType.id}>
                                                {keyType.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor={`position-${position.id}-quantity`}>Anzahl</Label>
                                <Input
                                    id={`position-${position.id}-quantity`}
                                    inputMode="numeric"
                                    value={position.quantity}
                                    onChange={(event) => updatePosition(position.id, { quantity: event.target.value })}
                                />
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Zeile entfernen"
                                disabled={positions.length === 1}
                                onClick={() => setPositions((current) => current.filter((entry) => entry.id !== position.id))}
                            >
                                <Trash2 />
                            </Button>
                            <div className="grid gap-1.5 sm:col-span-3">
                                <Label htmlFor={`position-${position.id}-room`}>
                                    Raum (Nummer oder Beschreibung){position.keyTypeId === UNKNOWN ? '' : ' (optional)'}
                                </Label>
                                <Input
                                    id={`position-${position.id}-room`}
                                    value={position.room}
                                    onChange={(event) => updatePosition(position.id, { room: event.target.value })}
                                />
                            </div>
                        </div>
                    ))}
                    <Button
                        type="button"
                        variant="outline"
                        disabled={positions.length >= KEY_REQUEST_MAX_POSITIONS}
                        onClick={() => {
                            setPositions((current) => [...current, { id: nextId, keyTypeId: '', quantity: '1', room: '' }]);
                            setNextId((id) => id + 1);
                        }}
                    >
                        <PlusCircle /> Weitere Schließung
                    </Button>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Wofür und wer zahlt?</CardTitle>
                    <CardDescription>{KEY_PRICE_HINT}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid gap-1.5">
                        <Label htmlFor="reason">Wofür werden die Schlüssel gebraucht?</Label>
                        <Textarea
                            id="reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="z.B. Nutzungsüberlassungsvertrag für Raum 207, Mitarbeit in der Werkstatt …"
                        />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="cost-bearer">Kosten</Label>
                            <Select value={costBearer} onValueChange={(value) => setCostBearer(value as KeyCostBearer)}>
                                <SelectTrigger id="cost-bearer">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="self">Trägt die Person selbst</SelectItem>
                                    <SelectItem value="other">Trägt jemand anderes</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {costBearer === 'other' && (
                            <div className="grid gap-1.5">
                                <Label htmlFor="cost-bearer-text">Wer trägt die Kosten?</Label>
                                <Input
                                    id="cost-bearer-text"
                                    value={costBearerText}
                                    onChange={(event) => setCostBearerText(event.target.value)}
                                />
                            </div>
                        )}
                    </div>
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

export default KeyRequestForm;
