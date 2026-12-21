'use client';

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';

interface Props {
    payrollId: string;
    personName: string;
    monthLabel: string;
    finalizedAtLabel: string;
    finalPayoutHours: string;
}

interface ReopenResult {
    success: boolean;
    message?: string;
    eventLogCount?: number;
    absenceCount?: number;
}

const countLabel = (count: number, singular: string, plural: string): string => `${count} ${count === 1 ? singular : plural}`;

const requestReopen = async (payrollId: string): Promise<ReopenResult> => {
    try {
        const res = await fetch('/api/hrp/admin/payroll/reopen', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payrollId }),
        });
        const data = (await res.json()) as ReopenResult;
        return res.ok ? data : { ...data, success: false };
    } catch {
        return { success: false, message: 'Die Anfrage ist fehlgeschlagen. Bitte versuche es erneut.' };
    }
};

// Confirms and deletes a finalized hourly payroll.
const ReopenPayrollDialog = ({ payrollId, personName, monthLabel, finalizedAtLabel, finalPayoutHours }: Props): ReactElement => {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isBusy, setIsBusy] = useState(false);

    const reopen = async (): Promise<void> => {
        setIsBusy(true);
        setError(null);
        const result = await requestReopen(payrollId);
        setIsBusy(false);

        if (!result.success) {
            setError(result.message ?? 'Es ist ein Fehler aufgetreten.');
            return;
        }
        toast.success(
            `Abrechnung ${monthLabel} wieder geöffnet: ${countLabel(result.eventLogCount ?? 0, 'Buchung', 'Buchungen')} und ` +
                `${countLabel(result.absenceCount ?? 0, 'Abwesenheit', 'Abwesenheiten')} sind wieder offen.`,
        );
        setIsOpen(false);
        router.refresh();
    };

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => {
                setIsOpen(open);
                if (!open) {
                    setError(null);
                }
            }}
        >
            <DialogTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="gap-2 bg-white border-amber-300 hover:bg-amber-100">
                    <RotateCcw className="h-4 w-4" />
                    Wieder öffnen
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Abrechnung wieder öffnen?</DialogTitle>
                    <DialogDescription>
                        Die Abrechnung {monthLabel} von {personName} wird gelöscht. Ihre Buchungen und Abwesenheiten gelten danach wieder
                        als nicht abgerechnet: Du kannst sie korrigieren und den Monat neu abrechnen.
                    </DialogDescription>
                </DialogHeader>

                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Abgeschlossen am</dt>
                    <dd>{finalizedAtLabel}</dd>
                    <dt className="text-muted-foreground">Auszahlung</dt>
                    <dd className="font-mono">{finalPayoutHours} h</dd>
                </dl>

                <p className="text-sm text-muted-foreground">
                    Die gelöschten Werte bleiben im Protokoll. Bis zur neuen Abrechnung kann auch {personName} die eigenen Buchungen wieder
                    ändern.
                </p>

                {error !== null && <p className="text-sm text-red-600">{error}</p>}

                <DialogFooter>
                    <DialogClose asChild>
                        <Button type="button" variant="outline" disabled={isBusy}>
                            Abbrechen
                        </Button>
                    </DialogClose>
                    <Button type="button" variant="destructive" onClick={reopen} disabled={isBusy}>
                        {isBusy ? 'Wird geöffnet …' : 'Abrechnung löschen'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default ReopenPayrollDialog;
