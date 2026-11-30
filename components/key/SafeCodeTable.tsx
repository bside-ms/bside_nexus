'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import Link from 'next/link';
import type { ReactElement } from 'react';
import ConfirmDeleteDialog from '@/components/key/ConfirmDeleteDialog';
import SafeCodeFormDialog from '@/components/key/SafeCodeFormDialog';
import SafeCodeStatusButton from '@/components/key/SafeCodeStatusButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { SafeCodeListEntry, SafeCodeProfileOption } from '@/lib/db/keySafeCodeActions';
import { formatProtocolDate, formatSafeCodeNumber, SAFE_CODE_NUMBER_MAX } from '@/lib/key/constants';

interface SafeCodeTableProps {
    safeCodes: Array<SafeCodeListEntry>;
    // Only filled for system admins.
    profiles: Array<SafeCodeProfileOption>;
    canEdit: boolean;
}

type StatusFilter = 'all' | 'active' | 'inactive';

const FILTERS: Array<{ value: StatusFilter; label: string }> = [
    { value: 'all', label: 'Alle' },
    { value: 'active', label: 'Aktiv' },
    { value: 'inactive', label: 'Deaktiviert' },
];

const matches = (safeCode: SafeCodeListEntry, query: string): boolean =>
    [formatSafeCodeNumber(safeCode.codeNumber), safeCode.profileName, safeCode.comment, safeCode.profileNumber?.toString()]
        .filter((value): value is string => value !== null && value !== undefined)
        .some((value) => value.toLowerCase().includes(query));

const SafeCodeTable = ({ safeCodes, profiles, canEdit }: SafeCodeTableProps): ReactElement => {
    const [query, setQuery] = useState('');

    const [status, setStatus] = useState<StatusFilter>('all');

    const visible = useMemo(() => {
        const normalized = query.trim().toLowerCase();
        return safeCodes.filter(
            (safeCode) =>
                (status === 'all' || (safeCode.deactivatedOn === null) === (status === 'active')) &&
                (normalized === '' || matches(safeCode, normalized)),
        );
    }, [safeCodes, query, status]);

    const inactiveCount = safeCodes.filter((safeCode) => safeCode.deactivatedOn !== null).length;
    const columnCount = canEdit ? 6 : 5;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:max-w-xs">
                    <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                    <Input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Kennung, Name oder Notiz …"
                        className="pl-8"
                        aria-label="Tresorcodes durchsuchen"
                    />
                </div>
                <div className="flex gap-1">
                    {FILTERS.map((filter) => (
                        <Button
                            key={filter.value}
                            size="sm"
                            variant={status === filter.value ? 'default' : 'outline'}
                            onClick={() => setStatus(filter.value)}
                        >
                            {filter.label}
                        </Button>
                    ))}
                </div>
            </div>
            <div className="overflow-hidden rounded-lg border">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-muted text-muted-foreground">
                            <tr>
                                <th className="p-3">Kennung</th>
                                <th className="p-3">Profil</th>
                                <th className="p-3">Status</th>
                                <th className="p-3">Notiz</th>
                                <th className="hidden p-3 sm:table-cell">Eingetragen</th>
                                {canEdit && <th className="p-3 text-right">Aktionen</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map((safeCode) => (
                                <tr key={safeCode.id} className="border-t hover:bg-muted/50">
                                    <td className="p-3 font-medium tabular-nums">{formatSafeCodeNumber(safeCode.codeNumber)}</td>
                                    <td className="p-3">
                                        {safeCode.userProfileId === null || safeCode.profileName === null ? (
                                            <span className="text-muted-foreground">ohne Profil</span>
                                        ) : (
                                            <Link href={`/key/profiles/${safeCode.userProfileId}`} className="font-medium hover:underline">
                                                {safeCode.profileName}
                                            </Link>
                                        )}
                                    </td>
                                    <td className="p-3">
                                        {safeCode.deactivatedOn === null ? (
                                            <Badge variant="outline">Aktiv</Badge>
                                        ) : (
                                            <Badge variant="secondary" title={`seit ${formatProtocolDate(safeCode.deactivatedOn)}`}>
                                                Deaktiviert
                                            </Badge>
                                        )}
                                    </td>
                                    <td className="p-3 break-words">{safeCode.comment ?? ''}</td>
                                    <td className="hidden p-3 text-muted-foreground tabular-nums sm:table-cell">
                                        {formatProtocolDate(safeCode.createdOn)}
                                    </td>
                                    {canEdit && (
                                        <td className="p-1.5">
                                            <div className="flex justify-end gap-1">
                                                <SafeCodeFormDialog profiles={profiles} safeCode={safeCode} />
                                                <SafeCodeStatusButton safeCodeId={safeCode.id} isActive={safeCode.deactivatedOn === null} />
                                                <ConfirmDeleteDialog
                                                    url={`/api/key/safe-codes/${safeCode.id}`}
                                                    title={`Kennung ${formatSafeCodeNumber(safeCode.codeNumber)} freigeben`}
                                                    description={`Der Eintrag${
                                                        safeCode.profileName === null ? '' : ` von ${safeCode.profileName}`
                                                    } wird entfernt, die Kennung ist danach wieder frei. Zum vorübergehenden Sperren reicht Deaktivieren. Den Code am Tresor musst du selbst löschen.`}
                                                    successMessage="Die Kennung wurde freigegeben."
                                                    errorMessage="Der Tresorcode konnte nicht freigegeben werden."
                                                    redirectTo="/key/safe-codes"
                                                    actionLabel="Freigeben"
                                                    compact={true}
                                                />
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {visible.length === 0 && (
                                <tr>
                                    <td colSpan={columnCount} className="p-6 text-center text-muted-foreground">
                                        {safeCodes.length === 0
                                            ? 'Es sind noch keine Tresorcodes eingetragen.'
                                            : 'Kein Eintrag passt zur Suche.'}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
            <p className="text-sm text-muted-foreground">
                {safeCodes.length} von {SAFE_CODE_NUMBER_MAX + 1} Kennungen vergeben
                {inactiveCount > 0 && `, davon ${inactiveCount} deaktiviert`}
            </p>
        </div>
    );
};

export default SafeCodeTable;
