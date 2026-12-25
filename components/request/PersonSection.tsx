'use client';

import { useState } from 'react';
import { KeyRound, Link2, Loader2, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import UserCombobox from '@/components/key/UserCombobox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export interface ProfileOption {
    id: string;
    label: string;
}

export interface ProfileDifference {
    label: string;
    request: string;
    profile: string;
}

interface PersonSectionProps {
    requestId: string;
    isOpen: boolean;
    // Key and transponder requests end with an issuance
    canIssue: boolean;
    linkedProfile: ProfileOption | null;
    differences: Array<ProfileDifference>;
    suggestions: Array<ProfileOption & { reasons: Array<string> }>;
    profiles: Array<ProfileOption>;
}

// The handlers check who the person is: link an existing key profile or create one from the request data.
const PersonSection = ({
    requestId,
    isOpen,
    canIssue,
    linkedProfile,
    differences,
    suggestions,
    profiles,
}: PersonSectionProps): ReactElement => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);
    const [changing, setChanging] = useState(linkedProfile === null);
    const [picked, setPicked] = useState('');

    const send = async (body: unknown, success: string): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest('POST', `/api/request/${requestId}/person`, body, {
            success,
            error: 'Das Profil konnte nicht zugeordnet werden.',
        });
        setIsLoading(false);
        if (result !== null) {
            setChanging(false);
            setPicked('');
            router.refresh();
        }
    };

    return (
        <div className="space-y-4 text-sm">
            {linkedProfile !== null && (
                <div className="space-y-3">
                    <p>
                        Zugeordnet:{' '}
                        <Link href={`/key/profiles/${linkedProfile.id}`} className="font-medium hover:underline">
                            {linkedProfile.label}
                        </Link>
                    </p>
                    {differences.length > 0 && (
                        <div className="rounded-lg border border-amber-500 p-3">
                            <p className="font-medium">Abweichungen zwischen Antrag und Profil</p>
                            <ul className="mt-1 list-disc pl-5">
                                {differences.map((difference) => (
                                    <li key={difference.label}>
                                        {difference.label}: Antrag „{difference.request || '–'}“, Profil „{difference.profile || '–'}“
                                    </li>
                                ))}
                            </ul>
                            <p className="mt-1 text-muted-foreground">Bei Bedarf im Profil anpassen, bevor die Quittung gedruckt wird.</p>
                        </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {canIssue && isOpen && (
                            <Button asChild>
                                <Link href={`/key/profiles/${linkedProfile.id}/issue?request=${requestId}`}>
                                    <KeyRound /> Ausgabe erfassen
                                </Link>
                            </Button>
                        )}
                        {!changing && (
                            <Button variant="outline" onClick={() => setChanging(true)}>
                                Anderes Profil zuordnen
                            </Button>
                        )}
                    </div>
                </div>
            )}

            {changing && (
                <div className="space-y-3">
                    {suggestions.length > 0 && (
                        <div className="space-y-2">
                            <p className="font-medium">Passende Profile</p>
                            {suggestions.map((suggestion) => (
                                <div
                                    key={suggestion.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"
                                >
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Link href={`/key/profiles/${suggestion.id}`} className="hover:underline">
                                            {suggestion.label}
                                        </Link>
                                        {suggestion.reasons.map((reason) => (
                                            <Badge key={reason} variant="secondary">
                                                {reason}
                                            </Badge>
                                        ))}
                                    </div>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={isLoading}
                                        onClick={() => send({ mode: 'link', profileId: suggestion.id }, 'Das Profil ist zugeordnet.')}
                                    >
                                        <Link2 /> Zuordnen
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="min-w-64 flex-1">
                            <UserCombobox
                                users={profiles}
                                value={picked}
                                onChange={setPicked}
                                noneLabel={null}
                                placeholder="Anderes Profil suchen"
                                searchPlaceholder="Name oder Nummer suchen…"
                            />
                        </div>
                        <Button
                            variant="outline"
                            disabled={picked === '' || isLoading}
                            onClick={() => send({ mode: 'link', profileId: picked }, 'Das Profil ist zugeordnet.')}
                        >
                            <Link2 /> Zuordnen
                        </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                        <Button variant="outline" disabled={isLoading} onClick={() => send({ mode: 'create' }, 'Das Profil ist angelegt.')}>
                            {isLoading ? <Loader2 className="animate-spin" /> : <UserPlus />} Neues Profil aus den Antragsdaten anlegen
                        </Button>
                        <span className="text-muted-foreground">Nur wenn es die Person noch nicht gibt.</span>
                    </div>
                </div>
            )}
        </div>
    );
};

export default PersonSection;
