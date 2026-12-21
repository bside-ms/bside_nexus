import { AlertCircle } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import AccountAbsencesCells from '@/components/hrp/admin/AccountAbsencesCells';
import AccountAbsencesDetails from '@/components/hrp/admin/AccountAbsencesDetails';
import NavbarTop from '@/components/sidebar/NavbarTop';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import getUserSession from '@/lib/auth/getUserSession';
import {
    CONTRACT_TYPE_LABELS,
    formatDays,
    formatSignedHours,
    getAccountsHints,
    loadAccountsOverview,
    parseAccountsQuery,
    toAccountsSearchParams,
} from '@/lib/hrp/accountsOverview';
import { HRP_ADMIN_ROLE } from '@/lib/hrp/adminAccess';
import { toBerlinDateString } from '@/lib/hrp/hrpLogic';
import { formatGermanDate } from '@/lib/hrp/sickList';

const breadCrumbs = [
    { title: 'Zeiterfassung', url: '/hrp' },
    { title: 'Administration', url: '/hrp/admin' },
    { title: 'Stunden- und Urlaubskonten', active: true },
];

export const metadata: Metadata = {
    title: 'Stunden- und Urlaubskonten | B-Side Nexus',
    robots: 'noindex, nofollow',
};

const selectClassName = 'rounded border bg-background px-3 py-2 text-sm';
const labelClassName = 'text-xs font-medium text-muted-foreground';
const missing = <span className="text-muted-foreground">–</span>;

const Message = ({ title, text }: { title: string; text: string }): ReactElement => (
    <div>
        <NavbarTop items={breadCrumbs} sidebar={true} />
        <div className="p-8">
            <h1 className="text-2xl font-bold underline">{title}</h1>
            <p className="mt-4">{text}</p>
            <p className="mt-4">Bitte kontaktiere eine Administrator*in, wenn du dies für einen Fehler hältst.</p>
        </div>
    </div>
);

export default async function AccountsPage({
    searchParams,
}: {
    searchParams?: Promise<Record<string, string | Array<string> | undefined>>;
}): Promise<ReactElement> {
    const session = await getUserSession();
    if (session === null || !(session.roles?.includes(HRP_ADMIN_ROLE) ?? false)) {
        return (
            <Message
                title="Fehlende Berechtigungen"
                text="Du hast nicht die notwendigen Berechtigungen, um die Stunden- und Urlaubskonten zu sehen."
            />
        );
    }

    const params = (await searchParams) ?? {};
    const today = toBerlinDateString(new Date());
    const query = parseAccountsQuery((key) => {
        const value = params[key];
        return Array.isArray(value) ? value[0] : value;
    }, today);
    const overview = await loadAccountsOverview(session.id, query, today);

    if (overview.groups.length === 0) {
        return (
            <Message
                title="Keine verwalteten Verträge"
                text="Du verwaltest aktuell keine Gruppen mit Verträgen in der Arbeitszeiterfassung."
            />
        );
    }

    const year = Number(overview.day.slice(0, 4));
    const showGroup = query.groupId === null && overview.groups.length > 1;
    const selectedGroup = overview.groups.find((group) => group.id === query.groupId);
    const columnCount = showGroup ? 11 : 10;
    const withoutLeaveAccount = overview.entries.filter((entry) => !entry.vacation.hasLeaveAccount).length;

    return (
        <div>
            <NavbarTop items={breadCrumbs} sidebar={true} />
            <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-2xl">Stunden- und Urlaubskonten</CardTitle>
                        <CardDescription>
                            Gleitzeit- und Urlaubskonto je Mitarbeitende*r und Arbeitgeber am {formatGermanDate(overview.day)}
                            {selectedGroup === undefined ? '' : ` (${selectedGroup.name})`}.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form method="get" className="flex flex-wrap items-end gap-3">
                            <div className="flex min-w-0 flex-col gap-1">
                                <label className={labelClassName} htmlFor="accounts-as-of">
                                    Stichtag
                                </label>
                                <select id="accounts-as-of" name="asOf" defaultValue={String(query.asOf)} className={selectClassName}>
                                    <option value="today">Heute ({formatGermanDate(today)})</option>
                                    {overview.yearOptions.map((option) => (
                                        <option key={option} value={option}>
                                            Jahresende 31.12.{option}
                                            {`${option}-12-31` > today ? ' (vorläufig)' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            {overview.groups.length > 1 && (
                                <div className="flex min-w-0 flex-col gap-1">
                                    <label className={labelClassName} htmlFor="accounts-group">
                                        Arbeitgeber
                                    </label>
                                    <select
                                        id="accounts-group"
                                        name="group"
                                        defaultValue={query.groupId ?? 'all'}
                                        className={selectClassName}
                                    >
                                        <option value="all">Alle</option>
                                        {overview.groups.map((group) => (
                                            <option key={group.id} value={group.id}>
                                                {group.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <Button type="submit" variant="outline">
                                Anzeigen
                            </Button>
                            <Button asChild variant="outline">
                                <a href={`/api/hrp/admin/accounts?${toAccountsSearchParams(query)}`}>CSV herunterladen</a>
                            </Button>
                        </form>

                        <div className="space-y-2 text-sm text-muted-foreground">
                            <p>
                                Die Liste zeigt alle Verträge, die am Stichtag gelten. Ein Gleitzeitkonto gibt es nur bei Festanstellung.
                                Der GLZ-Saldo entspricht dem „GLZ-Saldo (total)“ in der Stundenübersicht nach der Kappung, das Soll zählt
                                bis gestern. Urlaub ist in Tagen angegeben, der Resturlaub aus dem Vorjahr verfällt am 1. April. Ein Klick
                                auf „Genommen“ oder „Geplant“ zeigt, an welchen Tagen {year} Urlaub und Krankheit eingetragen sind.
                            </p>
                            {overview.isProvisional && (
                                <p>
                                    Der {formatGermanDate(overview.day)} liegt in der Zukunft: Der GLZ-Saldo zeigt den heutigen Stand, und
                                    eingetragener Urlaub bis zum Jahresende zählt schon als genommen.
                                </p>
                            )}
                        </div>
                    </CardContent>
                </Card>

                {withoutLeaveAccount > 0 && (
                    <Alert className="border-amber-200 bg-amber-50">
                        <AlertCircle className="h-4 w-4 text-amber-600" />
                        <AlertTitle className="font-semibold text-amber-800">
                            {withoutLeaveAccount === 1
                                ? `Für 1 Vertrag fehlt das Jahreskonto ${year}`
                                : `Für ${withoutLeaveAccount} Verträge fehlt das Jahreskonto ${year}`}
                        </AlertTitle>
                        <AlertDescription className="text-amber-700">
                            Ohne Jahreskonto sind Urlaubsanspruch und Resturlaub unbekannt. Systemadministrator*innen legen es in der
                            Vertragsverwaltung an.
                        </AlertDescription>
                    </Alert>
                )}

                <Card>
                    <CardContent className="pt-6">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Name</TableHead>
                                    <TableHead>Vorname</TableHead>
                                    {showGroup && <TableHead>Arbeitgeber</TableHead>}
                                    <TableHead>Vertrag</TableHead>
                                    <TableHead className="text-right">GLZ-Saldo</TableHead>
                                    <TableHead className="text-right">Jahresanspruch</TableHead>
                                    <TableHead className="text-right">Resturlaub {year - 1}</TableHead>
                                    <TableHead className="text-right">Genommen</TableHead>
                                    <TableHead className="text-right">Geplant</TableHead>
                                    <TableHead className="text-right">Verfügbar</TableHead>
                                    <TableHead>Hinweis</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {overview.entries.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={columnCount} className="text-muted-foreground">
                                            Am Stichtag gilt kein Vertrag.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    overview.entries.map((entry) => {
                                        const { vacation } = entry;
                                        const hasAccount = vacation.hasLeaveAccount;
                                        return (
                                            <TableRow
                                                key={`${entry.userId}-${entry.groupName}`}
                                                className={hasAccount ? '' : 'bg-amber-50/60'}
                                            >
                                                <TableCell>{entry.lastName}</TableCell>
                                                <TableCell>{entry.firstName}</TableCell>
                                                {showGroup && <TableCell>{entry.groupName}</TableCell>}
                                                <TableCell>{CONTRACT_TYPE_LABELS[entry.contractType] ?? entry.contractType}</TableCell>
                                                <TableCell className="text-right whitespace-nowrap">
                                                    {entry.balance === null ? missing : `${formatSignedHours(entry.balance.hours)} h`}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    {hasAccount ? (
                                                        formatDays(vacation.annualEntitlement)
                                                    ) : (
                                                        <span className="font-medium text-amber-700">fehlt</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    {hasAccount ? formatDays(vacation.carryOver) : missing}
                                                </TableCell>
                                                <AccountAbsencesCells
                                                    taken={formatDays(vacation.taken.total)}
                                                    planned={formatDays(vacation.planned)}
                                                    title={`Urlaub und Krankheit ${year}: ${entry.firstName} ${entry.lastName}`.trim()}
                                                    description={`${entry.groupName}, Stichtag ${formatGermanDate(overview.day)}. Urlaub bis zum Stichtag zählt als genommen, danach als geplant.`}
                                                >
                                                    <AccountAbsencesDetails absences={entry.absences} year={year} />
                                                </AccountAbsencesCells>
                                                <TableCell className="text-right font-medium">
                                                    {hasAccount ? formatDays(vacation.available) : missing}
                                                </TableCell>
                                                <TableCell className={hasAccount ? 'text-muted-foreground' : 'text-amber-700'}>
                                                    {getAccountsHints(entry, year).join(', ')}
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
