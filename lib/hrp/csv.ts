// Numbers like -456,00 are no formulas for Excel.
const NUMBER_PATTERN = /^-?\d+(,\d+)?$/;

const escapeCsv = (value: string): string => {
    // Excel would run cells starting with these characters as formulas.
    const safe = /^[\t\r+=@-]/.test(value) && !NUMBER_PATTERN.test(value) ? `'${value}` : value;
    return /[\n\r";]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const CSV_BOM = '\uFEFF';

/**
 * Semicolons, CRLF and a BOM, so German Excel opens the file directly.
 */
export const buildCsv = (header: Array<string>, lines: Array<Array<string>>): string =>
    `${CSV_BOM}${[header, ...lines].map((cells) => cells.map(escapeCsv).join(';')).join('\r\n')}\r\n`;
