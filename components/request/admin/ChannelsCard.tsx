'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { RequestCategory } from '@/lib/request/constants';

interface ChannelRow {
    category: RequestCategory;
    label: string;
    channelId: string;
    channelName: string | null;
}

const ChannelEditor = ({ row }: { row: ChannelRow }): ReactElement => {
    const router = useRouter();
    const [channelId, setChannelId] = useState(row.channelId);
    const [isLoading, setIsLoading] = useState(false);

    const save = async (sendTest: boolean): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            '/api/request/admin/channels',
            { category: row.category, channelId, sendTest },
            {
                success: sendTest ? 'Gespeichert, die Testnachricht ist unterwegs.' : 'Gespeichert.',
                error: 'Der Kanal konnte nicht gespeichert werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            router.refresh();
        }
    };

    return (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <div className="grid gap-1.5">
                <Label htmlFor={`channel-${row.category}`}>
                    {row.label}
                    {row.channelName === null ? '' : ` · ${row.channelName}`}
                </Label>
                <Input
                    id={`channel-${row.category}`}
                    placeholder="Kanal-ID aus Mattermost (Kanalinfo)"
                    value={channelId}
                    onChange={(event) => setChannelId(event.target.value)}
                />
            </div>
            <Button variant="outline" disabled={isLoading} onClick={() => save(false)}>
                {isLoading && <Loader2 className="animate-spin" />} Speichern
            </Button>
            <Button variant="outline" disabled={isLoading || channelId.trim() === ''} onClick={() => save(true)}>
                Speichern und testen
            </Button>
        </div>
    );
};

const ChannelsCard = ({ rows }: { rows: Array<ChannelRow> }): ReactElement => (
    <div className="space-y-4">
        {rows.map((row) => (
            <ChannelEditor key={row.category} row={row} />
        ))}
    </div>
);

export default ChannelsCard;
