'use client';

import type { ReactElement } from 'react';
import UserCombobox from '@/components/key/UserCombobox';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { RequestSubjectKind } from '@/lib/request/constants';
import { REQUEST_SUBJECT_KIND_LABELS, REQUEST_SUBJECT_KINDS } from '@/lib/request/constants';
import type { RequestRecipient } from '@/lib/request/types/shared';
import { RECIPIENT_FIELD_LABELS, RECIPIENT_REQUIRED_FIELDS } from '@/lib/request/types/shared';

export interface SubjectValue {
    kind: RequestSubjectKind;
    userId: string;
    // Only for types without contact data
    name: string;
}

export type RecipientValue = Record<keyof RequestRecipient, string>;

export const toRecipientValue = (recipient: RequestRecipient | null | undefined): RecipientValue => ({
    firstName: recipient?.firstName ?? '',
    lastName: recipient?.lastName ?? '',
    addressStreet: recipient?.addressStreet ?? '',
    addressHouseNumber: recipient?.addressHouseNumber ?? '',
    addressZipCode: recipient?.addressZipCode ?? '',
    addressCity: recipient?.addressCity ?? '',
    emailAddress: recipient?.emailAddress ?? '',
    phoneNumber: recipient?.phoneNumber ?? '',
});

export const isRecipientValueComplete = (value: RecipientValue): boolean =>
    RECIPIENT_REQUIRED_FIELDS.every((field) => value[field].trim() !== '');

interface SubjectFieldsProps {
    value: SubjectValue;
    onChange: (value: SubjectValue) => void;
    users: Array<LinkableUser>;
    askName: boolean;
}

export const SubjectFields = ({ value, onChange, users, askName }: SubjectFieldsProps): ReactElement => (
    <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
            <Label htmlFor="subject-kind">Für wen?</Label>
            <Select value={value.kind} onValueChange={(kind) => onChange({ ...value, kind: kind as RequestSubjectKind })}>
                <SelectTrigger id="subject-kind">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {REQUEST_SUBJECT_KINDS.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                            {REQUEST_SUBJECT_KIND_LABELS[kind]}
                            {kind === 'user' ? ' (mit Account)' : ''}
                            {kind === 'other' ? ' (ohne Account)' : ''}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
        {value.kind === 'user' && (
            <div className="grid gap-1.5">
                <Label htmlFor="subject-user">Account</Label>
                <UserCombobox
                    id="subject-user"
                    users={users}
                    value={value.userId}
                    onChange={(userId) => onChange({ ...value, userId })}
                    noneLabel={null}
                    placeholder="Account wählen"
                />
            </div>
        )}
        {value.kind === 'other' && askName && (
            <div className="grid gap-1.5">
                <Label htmlFor="subject-name">Name der Person</Label>
                <Input id="subject-name" value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} />
            </div>
        )}
    </div>
);

interface RecipientFieldsProps {
    value: RecipientValue;
    onChange: (value: RecipientValue) => void;
}

const FIELD_LAYOUT: Array<{ field: keyof RequestRecipient; className: string; type?: string }> = [
    { field: 'firstName', className: 'sm:col-span-3' },
    { field: 'lastName', className: 'sm:col-span-3' },
    { field: 'addressStreet', className: 'sm:col-span-4' },
    { field: 'addressHouseNumber', className: 'sm:col-span-2' },
    { field: 'addressZipCode', className: 'sm:col-span-2' },
    { field: 'addressCity', className: 'sm:col-span-4' },
    { field: 'emailAddress', className: 'sm:col-span-3', type: 'email' },
    { field: 'phoneNumber', className: 'sm:col-span-3', type: 'tel' },
];

export const RecipientFields = ({ value, onChange }: RecipientFieldsProps): ReactElement => (
    <div className="grid gap-3 sm:grid-cols-6">
        {FIELD_LAYOUT.map(({ field, className, type }) => (
            <div key={field} className={`grid gap-1.5 ${className}`}>
                <Label htmlFor={`recipient-${field}`}>
                    {RECIPIENT_FIELD_LABELS[field]}
                    {(RECIPIENT_REQUIRED_FIELDS as ReadonlyArray<string>).includes(field) ? '' : ' (optional)'}
                </Label>
                <Input
                    id={`recipient-${field}`}
                    type={type ?? 'text'}
                    value={value[field]}
                    onChange={(event) => onChange({ ...value, [field]: event.target.value })}
                />
            </div>
        ))}
    </div>
);

// The notes from the paper form. The receipt is still signed on paper at the handover.
export const TermsField = ({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }): ReactElement => (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
        <p className="font-medium">Hinweise</p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
                Die Empfänger*in übernimmt die Haftung für den Gebrauch der Schlüssel bzw. Transponder und trägt die Folgen eines Verlusts
                oder einer Beschädigung.
            </li>
            <li>Beschädigung, Verlust und geänderte Adresse oder Kontaktdaten sind der B-Side GmbH sofort mitzuteilen.</li>
            <li>Jede Weitergabe ist untersagt.</li>
            <li>Bei der Übergabe unterschreibt die Empfänger*in eine Quittung.</li>
        </ul>
        <div className="flex items-start gap-2 pt-1">
            <Checkbox id="terms" checked={checked} onCheckedChange={(state) => onChange(state === true)} />
            <Label htmlFor="terms" className="leading-snug">
                Ich habe die Hinweise gelesen und gebe sie an die Empfänger*in weiter, falls ich für jemand anderen beantrage.
            </Label>
        </div>
    </div>
);

export interface RequestFormMode {
    // Create a new request, or change the data of an existing one
    requestId: string | null;
    // In edit mode the subject is fixed
    subjectKind: RequestSubjectKind;
    // The requester must not see contact data of another account
    showRecipient: boolean;
}
