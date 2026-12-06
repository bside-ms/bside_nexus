'use client';

import { useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import GroupSelect from '@/components/invitation/GroupSelect';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { InvitationGroupOption, InvitationTypeDetails } from '@/lib/db/invitationTypeActions';
import type { MailTemplateValues } from '@/lib/invitation/mailTemplate';
import { MAIL_PLACEHOLDERS, renderMailTemplate, validateMailTemplate } from '@/lib/invitation/mailTemplate';
import type { MailDelivery } from '@/lib/mail/mailer';
import { MAIL_BODY_MAX, MAIL_SUBJECT_MAX } from '@/lib/validation/invitationSchemas';
import { z } from '@/lib/zod';

const DEFAULT_SUBJECT = 'Willkommen bei der B-Side';

const DEFAULT_BODY = `Hallo {{vorname}},

{{eingeladenVon}} hat dich zum internen Bereich der B-Side eingeladen.

Deine Zugangsdaten:
Benutzername: {{benutzername}}
Einmalpasswort: {{passwort}}

Melde dich bis zum {{ablaufdatum}} unter {{loginUrl}} an. Beim ersten Login legst du ein eigenes Passwort fest. Danach verfällt die Einladung.

Deinen Benutzernamen kannst du im internen Portal unter Einstellungen ändern.

Viele Grüße
B-Side`;

const formSchema = z
    .object({
        name: z.string().trim().min(1, 'Bitte gib einen Namen an.').max(100),
        description: z.string().trim().max(500),
        inviterGroupId: z.string(),
        defaultGroupIds: z.array(z.string()).max(20),
        sortOrder: z
            .string()
            .trim()
            .regex(/^\d{1,3}$/, 'Bitte gib eine Zahl von 0 bis 999 an.'),
        replyTo: z
            .string()
            .trim()
            .refine((value) => value === '' || z.email().safeParse(value).success, 'Bitte gib eine gültige Mail-Adresse an.'),
        mailSubject: z.string().trim().min(1, 'Bitte gib einen Betreff an.').max(MAIL_SUBJECT_MAX),
        mailBody: z.string().trim().min(1, 'Bitte gib einen Text an.').max(MAIL_BODY_MAX),
    })
    .superRefine((value, ctx) => {
        const errors = validateMailTemplate(value.mailSubject, value.mailBody);
        for (const message of errors.subject) {
            ctx.addIssue({ code: 'custom', message, path: ['mailSubject'] });
        }
        for (const message of errors.body) {
            ctx.addIssue({ code: 'custom', message, path: ['mailBody'] });
        }
    });

type FormValues = z.infer<typeof formSchema>;

const toFormValues = (type: InvitationTypeDetails | null): FormValues => ({
    name: type?.name ?? '',
    description: type?.description ?? '',
    inviterGroupId: type?.inviterGroup?.id ?? '',
    defaultGroupIds: type?.defaultGroups.map((group) => group.id) ?? [],
    sortOrder: String(type?.sortOrder ?? 0),
    replyTo: type?.replyTo ?? '',
    mailSubject: type?.mailSubject ?? DEFAULT_SUBJECT,
    mailBody: type?.mailBody ?? DEFAULT_BODY,
});

const deliveryText = (delivery: MailDelivery): string => {
    if (delivery.status === 'skipped') {
        return `Nicht gesendet: ${delivery.reason}`;
    }
    return delivery.status === 'sent' ? 'Die Testmail wurde gesendet.' : `Die Testmail wurde an ${delivery.recipient} umgeleitet.`;
};

interface InvitationTypeEditorProps {
    // null = create a new type
    type: InvitationTypeDetails | null;
    groups: Array<InvitationGroupOption>;
    sampleValues: MailTemplateValues;
    ownEmail: string;
}

const InvitationTypeEditor = ({ type, groups, sampleValues, ownEmail }: InvitationTypeEditorProps): ReactElement => {
    const router = useRouter();
    const [isSaving, setIsSaving] = useState(false);
    const [isSendingTest, setIsSendingTest] = useState(false);
    const bodyRef = useRef<HTMLTextAreaElement | null>(null);

    const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toFormValues(type), mode: 'onChange' });
    const [subject, body] = useWatch({ control: form.control, name: ['mailSubject', 'mailBody'] });
    const templateErrors = validateMailTemplate(subject, body);
    const hasTemplateErrors = templateErrors.subject.length > 0 || templateErrors.body.length > 0;

    const insertPlaceholder = (key: string): void => {
        const token = `{{${key}}}`;
        const element = bodyRef.current;
        const current = form.getValues('mailBody');
        const start = element?.selectionStart ?? current.length;
        const end = element?.selectionEnd ?? current.length;
        form.setValue('mailBody', `${current.slice(0, start)}${token}${current.slice(end)}`, { shouldDirty: true, shouldValidate: true });
        requestAnimationFrame(() => {
            element?.focus();
            element?.setSelectionRange(start + token.length, start + token.length);
        });
    };

    const onSendTest = async (): Promise<void> => {
        const valid = await form.trigger(['mailSubject', 'mailBody', 'replyTo']);
        if (!valid) {
            toast.error('Bitte korrigiere zuerst die Mailvorlage.');
            return;
        }
        setIsSendingTest(true);
        const values = form.getValues();
        const result = await sendKeyRequest<{ delivery: MailDelivery }>(
            'POST',
            '/api/admin/invitation-types/test-mail',
            { mailSubject: values.mailSubject, mailBody: values.mailBody, replyTo: values.replyTo },
            { error: 'Die Testmail konnte nicht gesendet werden.' },
        );
        setIsSendingTest(false);
        if (result !== null) {
            toast.success(deliveryText(result.delivery));
        }
    };

    const onSubmit = async (values: FormValues): Promise<void> => {
        setIsSaving(true);
        const payload = {
            name: values.name,
            description: values.description,
            inviterGroupId: values.inviterGroupId,
            defaultGroupIds: values.defaultGroupIds,
            sortOrder: Number(values.sortOrder),
            replyTo: values.replyTo,
            mailSubject: values.mailSubject,
            mailBody: values.mailBody,
        };
        const result = await sendKeyRequest<{ id: string }>(
            type === null ? 'POST' : 'PATCH',
            type === null ? '/api/admin/invitation-types' : `/api/admin/invitation-types/${type.id}`,
            payload,
            {
                success: type === null ? 'Die Einladungsart wurde angelegt.' : 'Die Einladungsart wurde gespeichert.',
                error:
                    type === null
                        ? 'Die Einladungsart konnte nicht angelegt werden.'
                        : 'Die Einladungsart konnte nicht gespeichert werden.',
            },
        );
        setIsSaving(false);
        if (result !== null) {
            router.push('/portal/admin/invitations');
            router.refresh();
        }
    };

    return (
        <Form {...form}>
            <form className="grid gap-6 lg:grid-cols-2" onSubmit={form.handleSubmit(onSubmit)}>
                <div className="flex flex-col gap-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Einladungsart</CardTitle>
                            <CardDescription>Erscheint im Einladungsformular zur Auswahl.</CardDescription>
                        </CardHeader>
                        <CardContent className="grid gap-4">
                            <FormField
                                control={form.control}
                                name="name"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Name</FormLabel>
                                        <FormControl>
                                            <Input autoComplete="off" placeholder="z. B. Kollektivmitglied" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={form.control}
                                name="description"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Beschreibung</FormLabel>
                                        <FormControl>
                                            <Input autoComplete="off" {...field} />
                                        </FormControl>
                                        <FormDescription>Optional, erscheint im Formular unter der Auswahl.</FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={form.control}
                                name="inviterGroupId"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Wer darf einladen?</FormLabel>
                                        <FormControl>
                                            <GroupSelect
                                                groups={groups}
                                                value={field.value === '' ? [] : [field.value]}
                                                onChange={(ids) => field.onChange(ids[0] ?? '')}
                                                emptyLabel="Nur System-Admins"
                                            />
                                        </FormControl>
                                        <FormDescription>
                                            Mitglieder dieser Berechtigungsgruppe können die Einladungsart nutzen. System-Admins können
                                            immer alle nutzen.
                                        </FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={form.control}
                                name="defaultGroupIds"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Standardgruppen</FormLabel>
                                        <FormControl>
                                            <GroupSelect
                                                groups={groups}
                                                value={field.value}
                                                onChange={field.onChange}
                                                multiple={true}
                                                placeholder="Gruppen hinzufügen"
                                            />
                                        </FormControl>
                                        <FormDescription>Das neue Konto wird Mitglied dieser Gruppen.</FormDescription>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
                                <FormField
                                    control={form.control}
                                    name="replyTo"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Antworten an</FormLabel>
                                            <FormControl>
                                                <Input type="email" autoComplete="off" placeholder="optional" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="sortOrder"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Reihenfolge</FormLabel>
                                            <FormControl>
                                                <Input inputMode="numeric" autoComplete="off" className="tabular-nums" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Willkommensmail</CardTitle>
                            <CardDescription>Reiner Text. Platzhalter werden beim Versand ersetzt.</CardDescription>
                        </CardHeader>
                        <CardContent className="grid gap-4">
                            <FormField
                                control={form.control}
                                name="mailSubject"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Betreff</FormLabel>
                                        <FormControl>
                                            <Input autoComplete="off" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={form.control}
                                name="mailBody"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Text</FormLabel>
                                        <FormControl>
                                            <Textarea
                                                {...field}
                                                ref={(element) => {
                                                    field.ref(element);
                                                    bodyRef.current = element;
                                                }}
                                                rows={16}
                                                className="font-mono text-sm"
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <div className="space-y-2">
                                <p className="text-sm font-medium">Platzhalter einfügen</p>
                                <div className="flex flex-wrap gap-1">
                                    {MAIL_PLACEHOLDERS.map((placeholder) => (
                                        <Button
                                            key={placeholder.key}
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            title={placeholder.label}
                                            className="font-mono text-xs"
                                            onClick={() => insertPlaceholder(placeholder.key)}
                                        >
                                            {`{{${placeholder.key}}}`}
                                        </Button>
                                    ))}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Pflicht im Text: {'{{benutzername}}'} und {'{{passwort}}'}. Das Passwort darf nicht in den Betreff.
                                </p>
                            </div>
                        </CardContent>
                    </Card>

                    <div className="flex flex-wrap gap-2">
                        <Button type="submit" disabled={isSaving}>
                            {isSaving ? <Loader2 className="size-4 animate-spin" /> : type === null ? 'Anlegen' : 'Speichern'}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => router.push('/portal/admin/invitations')}>
                            Abbrechen
                        </Button>
                    </div>
                </div>

                <div>
                    <Card className="lg:sticky lg:top-4">
                        <CardHeader>
                            <CardTitle>Vorschau</CardTitle>
                            <CardDescription>Mit Beispielwerten. Das Passwort ist nur ein Beispiel.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-1">
                                <p className="text-xs text-muted-foreground">Betreff</p>
                                <p className="font-medium">{renderMailTemplate(subject, sampleValues)}</p>
                            </div>
                            <pre className="max-h-[60vh] overflow-auto rounded-md border bg-muted/40 p-3 font-sans text-sm whitespace-pre-wrap">
                                {renderMailTemplate(body, sampleValues)}
                            </pre>
                            {hasTemplateErrors && (
                                <ul className="space-y-1 text-sm text-red-600">
                                    {[...templateErrors.subject.map((error) => `Betreff: ${error}`), ...templateErrors.body].map(
                                        (error) => (
                                            <li key={error}>{error}</li>
                                        ),
                                    )}
                                </ul>
                            )}
                            <Button type="button" variant="outline" onClick={onSendTest} disabled={isSendingTest || hasTemplateErrors}>
                                {isSendingTest ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Mail className="mr-2 size-4" />}
                                Testmail an {ownEmail}
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </form>
        </Form>
    );
};

export default InvitationTypeEditor;
