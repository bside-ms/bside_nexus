'use client';

import { useState } from 'react';
import { Ban, Loader2, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';

interface SafeCodeStatusButtonProps {
    safeCodeId: string;
    isActive: boolean;
}

// Deactivating is reversible, so there is no confirm dialog.
const SafeCodeStatusButton = ({ safeCodeId, isActive }: SafeCodeStatusButtonProps): ReactElement => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);
    const label = isActive ? 'Deaktivieren' : 'Reaktivieren';

    const onClick = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            `/api/key/safe-codes/${safeCodeId}/status`,
            { active: !isActive },
            {
                success: isActive ? 'Der Tresorcode wurde deaktiviert.' : 'Der Tresorcode wurde reaktiviert.',
                error: 'Der Status des Tresorcodes konnte nicht geändert werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            router.refresh();
        }
    };

    const Icon = isActive ? Ban : RotateCcw;

    return (
        <Button variant="ghost" size="icon" aria-label={label} title={label} disabled={isLoading} onClick={onClick}>
            {isLoading ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}
        </Button>
    );
};

export default SafeCodeStatusButton;
