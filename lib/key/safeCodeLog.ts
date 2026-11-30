import type { SafeCodeListEntry } from '@/lib/db/keySafeCodeActions';
import { formatSafeCodeNumber } from '@/lib/key/constants';

export const describeSafeCode = (entry: SafeCodeListEntry): string => {
    const details = [
        entry.profileName ?? 'ohne Profil',
        entry.comment === null ? null : `Notiz: ${entry.comment}`,
        entry.deactivatedOn === null ? null : 'deaktiviert',
    ]
        .filter((part): part is string => part !== null)
        .join(', ');
    return `Kennung ${formatSafeCodeNumber(entry.codeNumber)} (${details})`;
};
