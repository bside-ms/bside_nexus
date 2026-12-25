import type { RequestCategory } from '@/lib/request/constants';
import { keyRequestType } from '@/lib/request/types/keyRequest';
import type { RequestType, RequestTypeDefinition } from '@/lib/request/types/shared';
import { REQUEST_TYPES } from '@/lib/request/types/shared';
import { transponderExtensionType, transponderRequestType } from '@/lib/request/types/transponderRequest';

export const REQUEST_TYPE_DEFINITIONS: Record<RequestType, RequestTypeDefinition> = {
    key: keyRequestType,
    transponder: transponderRequestType,
    transponder_extension: transponderExtensionType,
};

export const getRequestTypeDefinition = (type: RequestType): RequestTypeDefinition => REQUEST_TYPE_DEFINITIONS[type];

export const listRequestTypes = (category?: RequestCategory): Array<RequestTypeDefinition> =>
    REQUEST_TYPES.map((type) => REQUEST_TYPE_DEFINITIONS[type]).filter(
        (definition) => category === undefined || definition.category === category,
    );
