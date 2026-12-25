'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface MessageDialogProps {
    trigger: ReactNode;
    title: string;
    description?: string;
    label: string;
    confirmLabel: string;
    // An empty message is allowed if false
    required: boolean;
    destructive?: boolean;
    // Returns true if the dialog can close
    onConfirm: (message: string | null) => Promise<boolean>;
}

// Confirmation with a message, e.g. for a query to the requester or a rejection.
const MessageDialog = ({
    trigger,
    title,
    description,
    label,
    confirmLabel,
    required,
    destructive = false,
    onConfirm,
}: MessageDialogProps): ReactElement => {
    const [open, setOpen] = useState(false);
    const [message, setMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const confirm = async (): Promise<void> => {
        setIsLoading(true);
        const done = await onConfirm(message.trim() === '' ? null : message.trim());
        setIsLoading(false);
        if (done) {
            setMessage('');
            setOpen(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>{trigger}</DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    {description !== undefined && <DialogDescription>{description}</DialogDescription>}
                </DialogHeader>
                <div className="grid gap-1.5">
                    <Label htmlFor="dialog-message">
                        {label}
                        {required ? '' : ' (optional)'}
                    </Label>
                    <Textarea id="dialog-message" rows={5} value={message} onChange={(event) => setMessage(event.target.value)} />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => setOpen(false)}>
                        Abbrechen
                    </Button>
                    <Button
                        variant={destructive ? 'destructive' : 'default'}
                        onClick={confirm}
                        disabled={isLoading || (required && message.trim() === '')}
                    >
                        {isLoading && <Loader2 className="animate-spin" />}
                        {confirmLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default MessageDialog;
