import type { ReactElement } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { AccountAbsencePeriod, AccountAbsences } from '@/lib/hrp/accountAbsences';
import { formatDays } from '@/lib/hrp/accountsOverview';
import { formatGermanDate, formatHours, SICK_LIST_CERTIFICATE_LABELS } from '@/lib/hrp/sickList';

interface AccountAbsencesDetailsProps {
    absences: AccountAbsences;
    year: number;
}

const formatEntered = (period: AccountAbsencePeriod): string =>
    period.enteredFrom === period.enteredTo
        ? formatGermanDate(period.enteredFrom)
        : `${formatGermanDate(period.enteredFrom)} – ${formatGermanDate(period.enteredTo)}`;

const formatBilled = (period: AccountAbsencePeriod): string =>
    period.billedDays === 0 ? 'nein' : period.billedDays === period.days ? 'ja' : `${period.billedDays} von ${period.days} Tagen`;

const getHints = (period: AccountAbsencePeriod): string => {
    const hints: Array<string> = [];
    if (period.kind === 'sick' && period.planned) {
        hints.push('nach dem Stichtag');
    }
    if (period.holidays > 0) {
        hints.push(period.holidays === 1 ? 'davon 1 Feiertag' : `davon ${period.holidays} Feiertage`);
    }
    if (period.multiBookedDays > 0) {
        hints.push(period.multiBookedDays === 1 ? '1 Tag doppelt eingetragen' : `${period.multiBookedDays} Tage doppelt eingetragen`);
    }
    return hints.join(', ');
};

const sumDays = (periods: Array<AccountAbsencePeriod>): number => periods.reduce((sum, period) => sum + period.days, 0);

const sumHours = (periods: Array<AccountAbsencePeriod>): number =>
    Math.round(periods.reduce((sum, period) => sum + period.hours, 0) * 100) / 100;

const formatDayCount = (days: number): string => `${formatDays(days)} ${days === 1 ? 'Tag' : 'Tage'}`;

interface PeriodTableProps {
    periods: Array<AccountAbsencePeriod>;
    showBilled: boolean;
}

const PeriodTable = ({ periods, showBilled }: PeriodTableProps): ReactElement => {
    const isVacation = periods[0]?.kind === 'vacation';
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Von</TableHead>
                    <TableHead>Bis</TableHead>
                    <TableHead className="text-right">Tage</TableHead>
                    <TableHead className="text-right">Stunden</TableHead>
                    <TableHead>{isVacation ? 'Status' : 'Attest'}</TableHead>
                    <TableHead>Eingetragen am</TableHead>
                    {showBilled && <TableHead>Abgerechnet</TableHead>}
                    <TableHead>Hinweis</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {periods.map((period) => (
                    <TableRow key={period.from} className={period.planned ? 'text-muted-foreground' : ''}>
                        <TableCell className="px-2 py-2 whitespace-nowrap">{formatGermanDate(period.from)}</TableCell>
                        <TableCell className="px-2 py-2 whitespace-nowrap">{formatGermanDate(period.to)}</TableCell>
                        <TableCell className="px-2 py-2 text-right">{formatDays(period.days)}</TableCell>
                        <TableCell className="px-2 py-2 text-right whitespace-nowrap">{formatHours(period.hours)}</TableCell>
                        <TableCell className="px-2 py-2">
                            {period.certificate === null
                                ? period.planned
                                    ? 'geplant'
                                    : 'genommen'
                                : SICK_LIST_CERTIFICATE_LABELS[period.certificate]}
                        </TableCell>
                        <TableCell className="px-2 py-2 whitespace-nowrap">{formatEntered(period)}</TableCell>
                        {showBilled && <TableCell className="px-2 py-2">{formatBilled(period)}</TableCell>}
                        <TableCell className="px-2 py-2 text-amber-700">{getHints(period)}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
};

// Body of the absences dialog in the accounts overview.
const AccountAbsencesDetails = ({ absences, year }: AccountAbsencesDetailsProps): ReactElement => {
    const { vacation, sick } = absences;
    // Only hourly payrolls mark absences as billed.
    const showBilled = [...vacation, ...sick].some((period) => period.billedDays > 0);
    const vacationTaken = vacation.filter((period) => !period.planned);
    const vacationPlanned = vacation.filter((period) => period.planned);
    const sickUntilReferenceDay = sick.filter((period) => !period.planned);

    return (
        <div className="space-y-6 text-sm">
            <section className="space-y-2">
                <h3 className="font-semibold">Urlaub {year}</h3>
                {vacation.length === 0 ? (
                    <p className="text-muted-foreground">Kein Urlaub eingetragen.</p>
                ) : (
                    <>
                        <PeriodTable periods={vacation} showBilled={showBilled} />
                        <p className="text-muted-foreground">
                            Genommen {formatDayCount(sumDays(vacationTaken))} ({formatHours(sumHours(vacationTaken))} h), geplant{' '}
                            {formatDayCount(sumDays(vacationPlanned))} ({formatHours(sumHours(vacationPlanned))} h).
                        </p>
                    </>
                )}
            </section>

            <section className="space-y-2">
                <h3 className="font-semibold">Krankheit {year}</h3>
                {sick.length === 0 ? (
                    <p className="text-muted-foreground">Keine Krankheit eingetragen.</p>
                ) : (
                    <>
                        <PeriodTable periods={sick} showBilled={showBilled} />
                        <p className="text-muted-foreground">
                            Bis zum Stichtag {formatDayCount(sumDays(sickUntilReferenceDay))} (
                            {formatHours(sumHours(sickUntilReferenceDay))} h).
                        </p>
                    </>
                )}
            </section>

            <p className="text-xs text-muted-foreground">
                Aufeinanderfolgende Tage sind zu einem Zeitraum zusammengefasst, freie Tage und Feiertage dazwischen unterbrechen ihn nicht.
                Stunden sind die gutgeschriebenen Stunden laut Vertrag. „Eingetragen am“ ist das Datum, an dem der Eintrag angelegt wurde.
            </p>
        </div>
    );
};

export default AccountAbsencesDetails;
