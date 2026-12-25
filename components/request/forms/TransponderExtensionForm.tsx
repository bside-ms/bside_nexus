'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ReactElement } from 'react';
import type { RequestFormMode, SubjectValue } from '@/components/request/forms/FormParts';
import { SubjectFields } from '@/components/request/forms/FormParts';
import useRequestSubmit from '@/components/request/forms/useRequestSubmit';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { TransponderDoor, TransponderExtensionData, TransponderReason } from '@/lib/request/types/transponderRequest';
import {
    TRANSPONDER_DOOR_LABELS,
    TRANSPONDER_DOORS,
    TRANSPONDER_REASON_DETAIL_LABELS,
    TRANSPONDER_REASON_LABELS,
    TRANSPONDER_REASONS,
    transponderAllowedDoors,
} from '@/lib/request/types/transponderRequest';

interface TransponderExtensionFormProps {
    mode: RequestFormMode;
    users: Array<LinkableUser>;
    initial: TransponderExtensionData | null;
    // Transponders of the own profile, for "Ich"
    ownTransponders: Array<string>;
}

const TransponderExtensionForm = ({ mode, users, initial, ownTransponders }: TransponderExtensionFormProps): ReactElement => {
    const [subject, setSubject] = useState<SubjectValue>({ kind: mode.subjectKind, userId: '', name: '' });
    const [serial, setSerial] = useState(initial?.transponderSerial ?? (ownTransponders.length === 1 ? (ownTransponders[0] ?? '') : ''));
    const [doors, setDoors] = useState<Array<TransponderDoor>>(initial?.doors ?? []);
    const [reason, setReason] = useState<TransponderReason | ''>(initial?.reason ?? '');
    const [reasonDetail, setReasonDetail] = useState(initial?.reasonDetail ?? '');
    const { isLoading, submit } = useRequestSubmit('transponder_extension', mode.requestId, subject);

    const isCreate = mode.requestId === null;
    const detailLabel = reason === '' ? undefined : TRANSPONDER_REASON_DETAIL_LABELS[reason];
    const outsideReason = reason === '' ? [] : doors.filter((door) => !transponderAllowedDoors(reason).includes(door));

    const canSubmit =
        serial.trim() !== '' &&
        doors.length > 0 &&
        reason !== '' &&
        (detailLabel === undefined || reasonDetail.trim() !== '') &&
        (subject.kind !== 'user' || !isCreate || subject.userId !== '') &&
        (subject.kind !== 'other' || !isCreate || subject.name.trim() !== '');

    const toggleDoor = (door: TransponderDoor, checked: boolean): void => {
        setDoors((current) => (checked ? [...current, door] : current.filter((entry) => entry !== door)));
    };

    const onSubmit = async (): Promise<void> => {
        await submit({ transponderSerial: serial, doors, reason, reasonDetail: detailLabel === undefined ? null : reasonDetail });
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Welcher Transponder?</CardTitle>
                    <CardDescription>Die Nummer steht auf dem Transponder und auf der Quittung, z.B. „KDE 123456“.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {isCreate && <SubjectFields value={subject} onChange={setSubject} users={users} askName={true} />}
                    <div className="grid gap-1.5 sm:max-w-sm">
                        <Label htmlFor="serial">Transponder</Label>
                        {subject.kind === 'self' && ownTransponders.length > 0 ? (
                            <Select value={serial} onValueChange={setSerial}>
                                <SelectTrigger id="serial">
                                    <SelectValue placeholder="Transponder wählen" />
                                </SelectTrigger>
                                <SelectContent>
                                    {ownTransponders.map((entry) => (
                                        <SelectItem key={entry} value={entry}>
                                            {entry}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <Input id="serial" value={serial} onChange={(event) => setSerial(event.target.value)} />
                        )}
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Welche Türen und warum?</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-4">
                        {TRANSPONDER_DOORS.map((door) => (
                            <div key={door} className="flex items-center gap-2">
                                <Checkbox
                                    id={`door-${door}`}
                                    checked={doors.includes(door)}
                                    onCheckedChange={(state) => toggleDoor(door, state === true)}
                                />
                                <Label htmlFor={`door-${door}`}>{TRANSPONDER_DOOR_LABELS[door]}</Label>
                            </div>
                        ))}
                    </div>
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
                    {detailLabel !== undefined && (
                        <div className="grid gap-1.5">
                            <Label htmlFor="reason-detail">{detailLabel}</Label>
                            <Input id="reason-detail" value={reasonDetail} onChange={(event) => setReasonDetail(event.target.value)} />
                        </div>
                    )}
                    {outsideReason.length > 0 && (
                        <p className="rounded-lg bg-muted p-3 text-sm">
                            {outsideReason.map((door) => TRANSPONDER_DOOR_LABELS[door]).join(', ')} gehört nicht zu diesem Grund. Darüber
                            entscheidet die Schlüsselverwaltung.
                        </p>
                    )}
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

export default TransponderExtensionForm;
