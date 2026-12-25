'use client';

import type { ReactElement } from 'react';
import type { RequestFormMode } from '@/components/request/forms/FormParts';
import KeyRequestForm from '@/components/request/forms/KeyRequestForm';
import TransponderExtensionForm from '@/components/request/forms/TransponderExtensionForm';
import TransponderRequestForm from '@/components/request/forms/TransponderRequestForm';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { OwnProfileInfo } from '@/lib/db/requestActions';
import type { KeyTypeOption } from '@/lib/request/context';
import type { KeyRequestData } from '@/lib/request/types/keyRequest';
import type { RequestType } from '@/lib/request/types/shared';
import type { TransponderExtensionData, TransponderRequestData } from '@/lib/request/types/transponderRequest';

interface RequestTypeFormProps {
    type: RequestType;
    mode: RequestFormMode;
    users: Array<LinkableUser>;
    keyTypes: Array<KeyTypeOption>;
    // Parsed data of the request when editing
    initial: Record<string, unknown> | null;
    own: OwnProfileInfo;
}

// Picks the form of a request type. The data was checked against the type's schema on the server.
const RequestTypeForm = ({ type, mode, users, keyTypes, initial, own }: RequestTypeFormProps): ReactElement => {
    switch (type) {
        case 'key': {
            return (
                <KeyRequestForm
                    mode={mode}
                    users={users}
                    keyTypes={keyTypes}
                    initial={initial as KeyRequestData | null}
                    ownRecipient={own.recipient}
                />
            );
        }
        case 'transponder': {
            return (
                <TransponderRequestForm
                    mode={mode}
                    users={users}
                    initial={initial as TransponderRequestData | null}
                    ownRecipient={own.recipient}
                />
            );
        }
        default: {
            return (
                <TransponderExtensionForm
                    mode={mode}
                    users={users}
                    initial={initial as TransponderExtensionData | null}
                    ownTransponders={own.transponders}
                />
            );
        }
    }
};

export default RequestTypeForm;
