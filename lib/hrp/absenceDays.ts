const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

const parseIsoDate = (value: string): Date => new Date(`${value}T00:00:00Z`);

export const toIsoDate = (date: Date): string => date.toISOString().slice(0, 10);

export const addDays = (value: string, days: number): string => {
    const date = parseIsoDate(value);
    date.setUTCDate(date.getUTCDate() + days);
    return toIsoDate(date);
};

const isWorkday = (date: string, workingDays: Array<number> | null, holidays: Set<string>): boolean => {
    if (holidays.has(date)) {
        return false;
    }
    const weekday = parseIsoDate(date).getUTCDay();
    const days = workingDays !== null && workingDays.length > 0 ? workingDays : DEFAULT_WORKING_DAYS;
    return days.includes(weekday === 0 ? 7 : weekday);
};

/**
 * Whether only days off or public holidays lie between two absence days.
 */
export const isContinuation = (previous: string, next: string, workingDays: Array<number> | null, holidays: Set<string>): boolean => {
    for (let day = addDays(previous, 1); day < next; day = addDays(day, 1)) {
        if (isWorkday(day, workingDays, holidays)) {
            return false;
        }
    }
    return true;
};
