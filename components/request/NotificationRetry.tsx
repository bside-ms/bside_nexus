'use client';

import { useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

// Shown to handlers when Mattermost messages of the request could not be sent.
const NotificationRetry = ({ requestId, count }: { requestId: string; count: number }): ReactElement => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);

    const onRetry = async (): Promise<void> => {
        setIsLoading(true);
        await sendKeyRequest('POST', `/api/request/${requestId}/notifications`, undefined, {
            success: 'Die Nachrichten wurden erneut gesendet.',
            error: 'Die Nachrichten konnten nicht gesendet werden.',
        });
        setIsLoading(false);
        router.refresh();
    };

    return (
        <Alert className="border-amber-500">
            <AlertTitle>
                {count === 1 ? '1 Mattermost-Nachricht wurde' : `${count} Mattermost-Nachrichten wurden`} nicht gesendet
            </AlertTitle>
            <AlertDescription className="flex flex-wrap items-center gap-2">
                <span>Zum Beispiel weil Mattermost nicht erreichbar war.</span>
                <Button size="sm" variant="outline" onClick={onRetry} disabled={isLoading}>
                    {isLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />} Erneut senden
                </Button>
            </AlertDescription>
        </Alert>
    );
};

export default NotificationRetry;
