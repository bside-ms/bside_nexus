'use client';

import { useState } from 'react';
import { Loader2, Pencil, PlusCircle, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import UserCombobox from '@/components/key/UserCombobox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { LinkableUser } from '@/lib/db/keyActions';
import type { ApproverList } from '@/lib/db/requestConfigActions';

const ListEditor = ({ list, users }: { list: ApproverList; users: Array<LinkableUser> }): ReactElement => {
    const router = useRouter();
    const [editing, setEditing] = useState(false);
    const [label, setLabel] = useState(list.label);
    const [description, setDescription] = useState(list.description ?? '');
    const [isLoading, setIsLoading] = useState(false);

    const send = async (method: 'POST' | 'PATCH' | 'DELETE', url: string, body: unknown, success: string): Promise<boolean> => {
        setIsLoading(true);
        const result = await sendKeyRequest(method, url, body, { success, error: 'Das hat nicht geklappt.' });
        setIsLoading(false);
        if (result !== null) {
            router.refresh();
        }
        return result !== null;
    };

    const memberIds = list.members.map((member) => member.id);

    return (
        <div className="space-y-3 rounded-lg border p-3">
            {editing ? (
                <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
                    <div className="grid gap-1.5">
                        <Label htmlFor={`list-${list.id}-label`}>Name</Label>
                        <Input id={`list-${list.id}-label`} value={label} onChange={(event) => setLabel(event.target.value)} />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor={`list-${list.id}-description`}>Beschreibung (optional)</Label>
                        <Input
                            id={`list-${list.id}-description`}
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                        />
                    </div>
                    <Button
                        disabled={isLoading || label.trim() === ''}
                        onClick={async () => {
                            if (await send('PATCH', `/api/request/admin/lists/${list.id}`, { label, description }, 'Gespeichert.')) {
                                setEditing(false);
                            }
                        }}
                    >
                        Speichern
                    </Button>
                </div>
            ) : (
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <p className="font-medium">{list.label}</p>
                        {list.description !== null && <p className="text-sm text-muted-foreground">{list.description}</p>}
                    </div>
                    <div className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label="Umbenennen" onClick={() => setEditing(true)}>
                            <Pencil />
                        </Button>
                        <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Löschen"
                            disabled={isLoading}
                            onClick={() => {
                                if (window.confirm(`Liste „${list.label}“ löschen? Ihre Regeln greifen dann nicht mehr.`)) {
                                    void send('DELETE', `/api/request/admin/lists/${list.id}`, undefined, 'Die Liste ist gelöscht.');
                                }
                            }}
                        >
                            <Trash2 />
                        </Button>
                    </div>
                </div>
            )}
            <div className="flex flex-wrap gap-1">
                {list.members.length === 0 && (
                    <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400">
                        Niemand eingetragen: Regeln dieser Liste greifen nicht
                    </Badge>
                )}
                {list.members.map((member) => (
                    <Badge key={member.id} variant="secondary" className="gap-1">
                        {member.displayName}
                        <button
                            type="button"
                            aria-label={`${member.displayName} austragen`}
                            disabled={isLoading}
                            onClick={() =>
                                send(
                                    'DELETE',
                                    `/api/request/admin/lists/${list.id}/members`,
                                    { userId: member.id },
                                    `${member.displayName} ist ausgetragen.`,
                                )
                            }
                        >
                            <X className="size-3" />
                        </button>
                    </Badge>
                ))}
            </div>
            <div className="max-w-sm">
                <UserCombobox
                    users={users.filter((user) => !memberIds.includes(user.id))}
                    value=""
                    noneLabel={null}
                    placeholder="Person eintragen"
                    onChange={(userId) => {
                        if (userId !== '') {
                            void send('POST', `/api/request/admin/lists/${list.id}/members`, { userId }, 'Eingetragen.');
                        }
                    }}
                />
            </div>
        </div>
    );
};

const ApproverListsCard = ({ lists, users }: { lists: Array<ApproverList>; users: Array<LinkableUser> }): ReactElement => {
    const router = useRouter();
    const [label, setLabel] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const onCreate = async (): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(
            'POST',
            '/api/request/admin/lists',
            { label, description: null },
            {
                success: 'Die Liste ist angelegt.',
                error: 'Die Liste konnte nicht angelegt werden.',
            },
        );
        setIsLoading(false);
        if (result !== null) {
            setLabel('');
            router.refresh();
        }
    };

    return (
        <div className="space-y-3">
            {lists.map((list) => (
                <ListEditor key={list.id} list={list} users={users} />
            ))}
            <div className="flex flex-wrap items-end gap-2">
                <div className="grid gap-1.5">
                    <Label htmlFor="new-list">Neue Liste</Label>
                    <Input
                        id="new-list"
                        placeholder="z.B. Werkstattleitung"
                        value={label}
                        onChange={(event) => setLabel(event.target.value)}
                    />
                </div>
                <Button variant="outline" onClick={onCreate} disabled={isLoading || label.trim() === ''}>
                    {isLoading ? <Loader2 className="animate-spin" /> : <PlusCircle />} Anlegen
                </Button>
            </div>
        </div>
    );
};

export default ApproverListsCard;
