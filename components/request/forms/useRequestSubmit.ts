'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import type { SubjectValue } from '@/components/request/forms/FormParts';
import type { RequestType } from '@/lib/request/types/shared';

interface SubmitResult {
    isLoading: boolean;
    submit: (data: Record<string, unknown>) => Promise<void>;
}

// Creates the request, or saves the data of an existing one, then opens it.
const useRequestSubmit = (type: RequestType, requestId: string | null, subject: SubjectValue): SubmitResult => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);

    const submit = async (data: Record<string, unknown>): Promise<void> => {
        setIsLoading(true);
        if (requestId === null) {
            const created = await sendKeyRequest<{ id: string }>(
                'POST',
                '/api/request',
                {
                    type,
                    subjectKind: subject.kind,
                    subjectUserId: subject.kind === 'user' ? subject.userId : null,
                    subjectName: subject.kind === 'other' ? subject.name : null,
                    data,
                },
                { success: 'Der Antrag ist eingereicht.', error: 'Der Antrag konnte nicht gespeichert werden.' },
            );
            setIsLoading(false);
            if (created !== null) {
                router.push(`/request/${created.id}`);
                router.refresh();
            }
            return;
        }
        const result = await sendKeyRequest(
            'PATCH',
            `/api/request/${requestId}`,
            { data },
            {
                success: 'Die Änderungen sind gespeichert.',
                error: 'Die Änderungen konnten nicht gespeichert werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            router.push(`/request/${requestId}`);
            router.refresh();
        }
    };

    return { isLoading, submit };
};

export default useRequestSubmit;
