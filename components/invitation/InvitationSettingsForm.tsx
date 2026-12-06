'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import GroupSelect from '@/components/invitation/GroupSelect';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import type { InvitationGroupOption } from '@/lib/db/invitationTypeActions';

interface InvitationSettingsFormProps {
    groups: Array<InvitationGroupOption>;
    reviewGroupId: string | null;
}

const InvitationSettingsForm = ({ groups, reviewGroupId }: InvitationSettingsFormProps): ReactElement => {
    const router = useRouter();
    const [value, setValue] = useState<Array<string>>(reviewGroupId === null ? [] : [reviewGroupId]);
    const [isLoading, setIsLoading] = useState(false);
    const selected = value[0] ?? null;

    const onSave = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            '/api/admin/invitation-settings',
            { reviewGroupId: selected },
            { success: 'Die Einstellungen wurden gespeichert.', error: 'Die Einstellungen konnten nicht gespeichert werden.' },
        );
        setIsLoading(false);
        if (result !== null) {
            router.refresh();
        }
    };

    return (
        <div className="flex max-w-xl flex-col gap-3">
            <div className="space-y-2">
                <Label htmlFor="review-group">Einladen nur mit Prüfung</Label>
                <GroupSelect id="review-group" groups={groups} value={value} onChange={setValue} emptyLabel="Keine Prüfgruppe" />
                <p className="text-sm text-muted-foreground">
                    Einladungen von Mitgliedern dieser Gruppe gehen erst nach einer Freigabe durch System-Admins raus. System-Admins sind
                    ausgenommen.
                </p>
            </div>
            <div>
                <Button onClick={onSave} disabled={isLoading || selected === reviewGroupId}>
                    {isLoading && <Loader2 className="mr-2 size-4 animate-spin" />}
                    Speichern
                </Button>
            </div>
        </div>
    );
};

export default InvitationSettingsForm;
