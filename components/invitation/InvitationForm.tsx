'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { InvitationTypeOption } from '@/lib/db/invitationActions';
import { cn } from '@/lib/utils';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';
import { z } from '@/lib/zod';

const formSchema = z.object({
    typeId: z.string().min(1, 'Bitte wähle eine Einladungsart.'),
    firstName: z.string().trim().min(1, 'Bitte gib einen Vornamen an.').max(100),
    lastName: z.string().trim().max(100),
    email: z.string().trim().pipe(z.email('Bitte gib eine gültige Mail-Adresse an.')),
});

type FormValues = z.infer<typeof formSchema>;

interface InvitationFormProps {
    types: Array<InvitationTypeOption>;
    // Only changes the button outline slightly, the flow looks the same.
    reviewed: boolean;
}

const InvitationForm = ({ types, reviewed }: InvitationFormProps): ReactElement => {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);
    const defaultValues: FormValues = { typeId: types.length === 1 ? (types[0]?.id ?? '') : '', firstName: '', lastName: '', email: '' };
    const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues });
    const typeId = useWatch({ control: form.control, name: 'typeId' });
    const selectedType = types.find((type) => type.id === typeId);

    const onSubmit = async (values: FormValues): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest('POST', '/api/invitation', values, {
            success: 'Die Einladung wurde angelegt.',
            error: 'Die Einladung konnte nicht angelegt werden.',
        });
        setIsLoading(false);
        if (result !== null) {
            form.reset({ ...defaultValues, typeId: values.typeId });
            router.refresh();
        }
    };

    return (
        <Form {...form}>
            <form className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)}>
                <FormField
                    control={form.control}
                    name="typeId"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Einladungsart</FormLabel>
                            <Select value={field.value} onValueChange={field.onChange}>
                                <FormControl>
                                    <SelectTrigger className="w-full">
                                        <SelectValue placeholder="Bitte wählen" />
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    {types.map((type) => (
                                        <SelectItem key={type.id} value={type.id}>
                                            {type.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {isNotEmptyString(selectedType?.description) && <FormDescription>{selectedType.description}</FormDescription>}
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                        control={form.control}
                        name="firstName"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Vorname</FormLabel>
                                <FormControl>
                                    <Input autoComplete="off" {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="lastName"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Nachname</FormLabel>
                                <FormControl>
                                    <Input autoComplete="off" placeholder="optional" {...field} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>
                <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Mail-Adresse</FormLabel>
                            <FormControl>
                                <Input type="email" autoComplete="off" {...field} />
                            </FormControl>
                            <FormDescription>An diese Adresse gehen die Zugangsdaten.</FormDescription>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <Button
                    type="submit"
                    disabled={isLoading}
                    className={cn('justify-self-start', reviewed && 'ring-1 ring-current/20 ring-offset-1')}
                >
                    {isLoading ? <Loader2 className="mr-2 size-4 animate-spin" /> : <UserPlus className="mr-2 size-4" />}
                    Einladen
                </Button>
            </form>
        </Form>
    );
};

export default InvitationForm;
