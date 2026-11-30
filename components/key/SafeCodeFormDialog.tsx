'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Pencil, PlusCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import ProfileCombobox from '@/components/key/ProfileCombobox';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import type { SafeCodeListEntry, SafeCodeProfileOption } from '@/lib/db/keySafeCodeActions';
import { formatSafeCodeNumber } from '@/lib/key/constants';
import { z } from '@/lib/zod';

const formSchema = z
    .object({
        codeNumber: z
            .string()
            .trim()
            .regex(/^\d{2}$/, 'Bitte gib die zwei Ziffern an, z. B. 07.'),
        userProfileId: z.string(),
        comment: z.string().trim().max(500),
    })
    .refine((value) => value.userProfileId !== '' || value.comment !== '', {
        message: 'Bitte wähle ein Profil oder gib eine Notiz an.',
        path: ['userProfileId'],
    });

type FormValues = z.infer<typeof formSchema>;

const toFormValues = (safeCode: SafeCodeListEntry | undefined): FormValues => ({
    codeNumber: safeCode === undefined ? '' : formatSafeCodeNumber(safeCode.codeNumber),
    userProfileId: safeCode?.userProfileId ?? '',
    comment: safeCode?.comment ?? '',
});

interface SafeCodeFormDialogProps {
    profiles: Array<SafeCodeProfileOption>;
    // Without a safe code the dialog creates a new entry.
    safeCode?: SafeCodeListEntry;
}

const SafeCodeFormDialog = ({ profiles, safeCode }: SafeCodeFormDialogProps): ReactElement => {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const isEdit = safeCode !== undefined;

    const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toFormValues(safeCode) });

    const onOpenChange = (next: boolean): void => {
        if (next) {
            form.reset(toFormValues(safeCode));
        }
        setOpen(next);
    };

    const onSubmit = async (values: FormValues): Promise<void> => {
        setIsLoading(true);
        const body = {
            codeNumber: Number(values.codeNumber),
            userProfileId: values.userProfileId === '' ? null : values.userProfileId,
            comment: values.comment === '' ? null : values.comment,
        };
        const result = await sendKeyRequest<{ id: string }>(
            isEdit ? 'PATCH' : 'POST',
            isEdit ? `/api/key/safe-codes/${safeCode.id}` : '/api/key/safe-codes',
            body,
            {
                success: isEdit ? 'Der Tresorcode wurde gespeichert.' : 'Der Tresorcode wurde eingetragen.',
                error: isEdit ? 'Der Tresorcode konnte nicht gespeichert werden.' : 'Der Tresorcode konnte nicht eingetragen werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            setOpen(false);
            router.refresh();
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogTrigger asChild>
                {isEdit ? (
                    <Button variant="ghost" size="icon" aria-label="Bearbeiten" title="Bearbeiten">
                        <Pencil className="size-4" />
                    </Button>
                ) : (
                    <Button>
                        <PlusCircle className="mr-2 size-4" />
                        Tresorcode eintragen
                    </Button>
                )}
            </DialogTrigger>
            <DialogContent className="sm:max-w-[480px]">
                <DialogHeader>
                    <DialogTitle>{isEdit ? 'Tresorcode bearbeiten' : 'Tresorcode eintragen'}</DialogTitle>
                    <DialogDescription>
                        Eingetragen wird nur die Kennung, also die ersten zwei Ziffern. Der Rest des Codes gehört nicht hierher.
                    </DialogDescription>
                </DialogHeader>
                <Form {...form}>
                    <form className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)}>
                        <FormField
                            control={form.control}
                            name="codeNumber"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Kennung</FormLabel>
                                    <FormControl>
                                        <Input
                                            inputMode="numeric"
                                            autoComplete="off"
                                            maxLength={2}
                                            placeholder="07"
                                            className="max-w-24 tabular-nums"
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="userProfileId"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Profil</FormLabel>
                                    <FormControl>
                                        <ProfileCombobox profiles={profiles} value={field.value} onChange={field.onChange} />
                                    </FormControl>
                                    <FormDescription>
                                        Person aus der Schlüsselverwaltung. Ohne Profil ist eine Notiz nötig, z. B. für einen Mastercode.
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="comment"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Notiz</FormLabel>
                                    <FormControl>
                                        <Input autoComplete="off" {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <Button type="submit" disabled={isLoading}>
                            {isLoading ? <Loader2 className="size-4 animate-spin" /> : isEdit ? 'Speichern' : 'Eintragen'}
                        </Button>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
};

export default SafeCodeFormDialog;
