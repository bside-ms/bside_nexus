import { HRP_EMPLOYER_GROUP_IDS, HRP_MIDIJOB_MIN_WEEKLY_HOURS, HRP_MINIJOB_LIMIT_EUR, HRP_MINIMUM_WAGE_EUR } from '@/lib/constants';
import { addDays, toIsoDate } from '@/lib/hrp/absenceDays';

// Café staff are assumed to work Tuesday to Sunday.
export const CAFE_WORKING_DAYS = [2, 3, 4, 5, 6, 7];

export const AVERAGE_HOURS_ABSENCE_TYPES = ['vacation', 'sick', 'sick_with', 'holiday', 'compensatory_day'];

const REFERENCE_MONTHS = 3;
const WEEKS_PER_MONTH = 13 / 3;

export interface ReferencePeriod {
    start: string;
    // Exclusive
    end: string;
    // A month before the absence has not ended yet
    provisional: boolean;
}

export interface CoveredRange {
    from: string;
    // Inclusive, null = open-ended
    to: string | null;
}

export interface AverageHours {
    period: ReferencePeriod;
    days: number;
    totalMinutes: number;
    hoursPerDay: number;
    // Set for staff employed less than 3 months
    minimum: 'midijob' | 'minijob' | null;
}

export const isCafeHourlyContract = (contract: { type: string; employerGroupId: string }): boolean =>
    contract.type === 'hourly' && contract.employerGroupId === HRP_EMPLOYER_GROUP_IDS.gastro;

export const usesAverageHours = (contract: { type: string; employerGroupId: string }, absenceType: string): boolean =>
    isCafeHourlyContract(contract) && AVERAGE_HOURS_ABSENCE_TYPES.includes(absenceType);

const shiftMonth = (month: string, offset: number): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year!, monthNumber! - 1 + offset, 1));
    return toIsoDate(date).slice(0, 7);
};

/**
 * Three months before the absence month, or before the current one.
 */
export const getReferencePeriod = (absenceMonth: string, today: string): ReferencePeriod => {
    const currentMonth = today.slice(0, 7);
    const provisional = absenceMonth > currentMonth;
    const endMonth = provisional ? currentMonth : absenceMonth;
    return {
        start: `${shiftMonth(endMonth, -REFERENCE_MONTHS)}-01`,
        end: `${endMonth}-01`,
        provisional,
    };
};

const isCafeDay = (day: string): boolean => {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    return CAFE_WORKING_DAYS.includes(weekday === 0 ? 7 : weekday);
};

export const coversPeriod = (period: ReferencePeriod, covered: Array<CoveredRange>): boolean => {
    for (let day = period.start; day < period.end; day = addDays(day, 1)) {
        if (!covered.some((range) => range.from <= day && (range.to === null || day <= range.to))) {
            return false;
        }
    }
    return true;
};

/**
 * Midijobs: 12 weekly hours, minijobs: their limit at minimum wage.
 */
export const getMinimumHoursPerDay = (weeklyHours: number | null): { minimum: 'midijob' | 'minijob'; hoursPerDay: number } => {
    if (weeklyHours !== null && weeklyHours >= HRP_MIDIJOB_MIN_WEEKLY_HOURS) {
        return { minimum: 'midijob', hoursPerDay: HRP_MIDIJOB_MIN_WEEKLY_HOURS / CAFE_WORKING_DAYS.length };
    }
    const weeklyMinijobHours = HRP_MINIJOB_LIMIT_EUR / HRP_MINIMUM_WAGE_EUR / WEEKS_PER_MONTH;
    return { minimum: 'minijob', hoursPerDay: weeklyMinijobHours / CAFE_WORKING_DAYS.length };
};

/**
 * Paid hours per Café day, or the minimum for new staff.
 */
export const buildAverageHours = (
    period: ReferencePeriod,
    minutesByDay: Map<string, number>,
    covered: Array<CoveredRange>,
    weeklyHours: number | null,
): AverageHours => {
    let totalMinutes = 0;
    for (const [day, minutes] of minutesByDay) {
        if (day >= period.start && day < period.end) {
            totalMinutes += minutes;
        }
    }
    let days = 0;
    for (let day = period.start; day < period.end; day = addDays(day, 1)) {
        days += isCafeDay(day) ? 1 : 0;
    }

    if (!coversPeriod(period, covered)) {
        return { period, days, totalMinutes, ...getMinimumHoursPerDay(weeklyHours) };
    }
    return { period, days, totalMinutes, hoursPerDay: totalMinutes / 60 / days, minimum: null };
};

export const formatAbsenceHours = (hours: number): string => hours.toFixed(2);

const MONTH_LABEL = new Intl.DateTimeFormat('de-DE', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// e.g. "Sept. 2026 – Nov. 2026"
export const formatReferencePeriod = (period: ReferencePeriod): string => {
    const first = new Date(`${period.start}T00:00:00Z`);
    const last = new Date(`${addDays(period.end, -1)}T00:00:00Z`);
    return `${MONTH_LABEL.format(first)} – ${MONTH_LABEL.format(last)}`;
};

// e.g. "Urlaub: Ø 2,37 h pro Tag aus Sept. 2026 – Nov. 2026"
export const formatAverageHoursNote = (label: string, hoursValue: string, average: AverageHours): string => {
    const hours = Number(hoursValue).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const provisional = average.period.provisional ? ' (vorläufig)' : '';
    if (average.minimum !== null) {
        const job = average.minimum === 'midijob' ? 'Midijob' : 'Minijob';
        return `${label}: ${hours} h pro Tag, Mindeststunden ${job}, weniger als 3 Monate beschäftigt${provisional}`;
    }
    return `${label}: Ø ${hours} h pro Tag aus ${formatReferencePeriod(average.period)}${provisional}`;
};
