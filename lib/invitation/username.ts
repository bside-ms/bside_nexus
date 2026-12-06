import { keycloakUsernameExists } from '@/lib/keycloak/userActions';

const PREFIX_LENGTH = 5;
const FALLBACK_PREFIX = 'nutzer';

// Letters that NFD does not split into a base letter and an accent.
const TRANSLITERATIONS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', æ: 'ae', ø: 'oe', œ: 'oe', ł: 'l', đ: 'd' };

export const getUsernamePrefix = (firstName: string, lastName: string | null): string => {
    const letters = `${firstName}${lastName ?? ''}`
        .normalize('NFC')
        .toLowerCase()
        .replaceAll(/[äöüßæøœłđ]/g, (char) => TRANSLITERATIONS[char] ?? '')
        .normalize('NFD')
        .replaceAll(/[^a-z]/g, '');
    return letters === '' ? FALLBACK_PREFIX : letters.slice(0, PREFIX_LENGTH);
};

/**
 * First free username: prefix + two-digit number.
 */
export const findFreeUsername = async (firstName: string, lastName: string | null): Promise<string> => {
    const prefix = getUsernamePrefix(firstName, lastName);
    for (let number = 1; number < 1000; number++) {
        const candidate = `${prefix}${String(number).padStart(2, '0')}`;
        if (!(await keycloakUsernameExists(candidate))) {
            return candidate;
        }
    }
    throw new Error(`No free username for prefix ${prefix}`);
};
