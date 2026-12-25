'use client';

import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { RequestVisibility } from '@/lib/request/constants';

interface RequestMessageFormProps {
    requestId: string;
    // Which kinds of messages the viewer may write
    visibilities: Array<RequestVisibility>;
}

const VISIBILITY_LABELS: Record<RequestVisibility, string> = {
    public: 'An die antragstellende Person',
    internal: 'Interner Kommentar (Bearbeitende und Genehmigende)',
};

const RequestMessageForm = ({ requestId, visibilities }: RequestMessageFormProps): ReactElement | null => {
    const router = useRouter();
    // Handlers start with an internal comment, so nothing goes to the requester by accident.
    const [visibility, setVisibility] = useState<RequestVisibility>(visibilities.includes('internal') ? 'internal' : 'public');
    const [body, setBody] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    if (visibilities.length === 0) {
        return null;
    }

    const onSend = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            `/api/request/${requestId}/messages`,
            { visibility, body },
            {
                error: 'Die Nachricht konnte nicht gespeichert werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            setBody('');
            router.refresh();
        }
    };

    return (
        <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="message">Nachricht</Label>
                {visibilities.length > 1 && (
                    <Select value={visibility} onValueChange={(value) => setVisibility(value as RequestVisibility)}>
                        <SelectTrigger className="w-auto">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {visibilities.map((entry) => (
                                <SelectItem key={entry} value={entry}>
                                    {VISIBILITY_LABELS[entry]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            <Textarea id="message" rows={3} value={body} onChange={(event) => setBody(event.target.value)} />
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{VISIBILITY_LABELS[visibility]}</p>
                <Button onClick={onSend} disabled={isLoading || body.trim() === ''}>
                    {isLoading ? <Loader2 className="animate-spin" /> : <Send />} Senden
                </Button>
            </div>
        </div>
    );
};

export default RequestMessageForm;
