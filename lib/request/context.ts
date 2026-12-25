import { isNull } from 'drizzle-orm';
import { db } from '@/db';
import { keysBaseTable } from '@/db/schema';
import { formatKeyNr } from '@/lib/key/constants';
import type { RequestTypeContext } from '@/lib/request/types/shared';

export interface KeyTypeOption {
    id: string;
    label: string;
}

// Key types for forms and summaries, sorted by number.
export const listKeyTypeOptions = async (): Promise<Array<KeyTypeOption>> => {
    const rows = await db
        .select({ id: keysBaseTable.id, keyNr: keysBaseTable.keyNr, keyDescription: keysBaseTable.keyDescription })
        .from(keysBaseTable)
        .where(isNull(keysBaseTable.deleteAt));
    return rows
        .sort((a, b) => a.keyNr - b.keyNr)
        .map((row) => ({ id: row.id, label: `Schließung ${formatKeyNr(row.keyNr)} – ${row.keyDescription}` }));
};

export const buildRequestTypeContext = (keyTypes: Array<KeyTypeOption>): RequestTypeContext => {
    const labels = new Map(keyTypes.map((keyType) => [keyType.id, keyType.label]));
    return { keyTypeLabel: (keyTypeId) => labels.get(keyTypeId) ?? 'Schließung (gelöscht)' };
};

export const getRequestTypeContext = async (): Promise<RequestTypeContext> => buildRequestTypeContext(await listKeyTypeOptions());
