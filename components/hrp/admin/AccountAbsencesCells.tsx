'use client';

import { useCallback, useRef, useState } from 'react';
import type { MouseEvent, ReactElement, ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TableCell } from '@/components/ui/table';

interface AccountAbsencesCellsProps {
    taken: string;
    planned: string;
    title: string;
    description: string;
    children: ReactNode;
}

const buttonClassName =
    'cursor-pointer rounded-xs underline decoration-dotted underline-offset-4 hover:text-zinc-500 focus-visible:ring-2 focus-visible:ring-zinc-950 focus-visible:outline-hidden';

// "Genommen" and "Geplant" cells, both open the absences of the row.
const AccountAbsencesCells = ({ taken, planned, title, description, children }: AccountAbsencesCellsProps): ReactElement => {
    const [open, setOpen] = useState(false);
    const opener = useRef<HTMLButtonElement | null>(null);

    const show = useCallback((event: MouseEvent<HTMLButtonElement>): void => {
        opener.current = event.currentTarget;
        setOpen(true);
    }, []);

    // Without a DialogTrigger, focus goes back to the clicked cell.
    const returnFocus = useCallback((event: Event): void => {
        event.preventDefault();
        opener.current?.focus();
    }, []);

    const renderButton = (value: string, label: string): ReactElement => (
        <button type="button" className={buttonClassName} onClick={show} aria-haspopup="dialog" title={label}>
            {value}
            <span className="sr-only"> – {label}</span>
        </button>
    );

    return (
        <>
            <TableCell className="text-right">{renderButton(taken, 'Urlaubs- und Krankheitstage anzeigen')}</TableCell>
            <TableCell className="text-right">{renderButton(planned, 'Urlaubs- und Krankheitstage anzeigen')}</TableCell>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl" onCloseAutoFocus={returnFocus}>
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        <DialogDescription>{description}</DialogDescription>
                    </DialogHeader>
                    {children}
                </DialogContent>
            </Dialog>
        </>
    );
};

export default AccountAbsencesCells;
