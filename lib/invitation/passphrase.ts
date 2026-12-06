import { PASSPHRASE_WORDS } from '@/lib/invitation/passphraseWords';
import { randomInt } from 'node:crypto';

const WORD_COUNT = 3;

/**
 * Temporary passwords.
 */
export const generatePassphrase = (): string => {
    const indexes = new Set<number>();
    while (indexes.size < WORD_COUNT) {
        indexes.add(randomInt(PASSPHRASE_WORDS.length));
    }

    const words = [...indexes].map((index) => PASSPHRASE_WORDS[index] ?? '');
    const digitPosition = randomInt(WORD_COUNT);

    return words.map((word, position) => (position === digitPosition ? `${word}${randomInt(10)}` : word)).join('-');
};
