'use client';

import { useState } from 'react';
import { PlusCircle, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import sendKeyRequest from '@/components/key/sendKeyRequest';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { RuleFieldOptions } from '@/lib/request/ruleOptions';

export interface RuleRow {
    id: string;
    requestType: string;
    field: string;
    value: string;
    listLabel: string;
}

const RuleFieldEditor = ({
    fieldOptions,
    rules,
    lists,
}: {
    fieldOptions: RuleFieldOptions;
    rules: Array<RuleRow>;
    lists: Array<{ id: string; label: string }>;
}): ReactElement => {
    const router = useRouter();
    const [value, setValue] = useState('');
    const [listId, setListId] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const labelOf = (entry: string): string => fieldOptions.options.find((option) => option.value === entry)?.label ?? 'gelöscht';

    const send = async (method: 'POST' | 'DELETE', url: string, body: unknown, success: string): Promise<void> => {
        setIsLoading(true);
        const result = await sendKeyRequest(method, url, body, { success, error: 'Das hat nicht geklappt.' });
        setIsLoading(false);
        if (result !== null) {
            setValue('');
            router.refresh();
        }
    };

    return (
        <div className="space-y-2">
            <p className="font-medium">
                {fieldOptions.typeLabel}: nach {fieldOptions.fieldLabel}
            </p>
            {rules.length === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Regeln. Diese Anträge gehen direkt an die Bearbeitenden.</p>
            ) : (
                <ul className="divide-y rounded-lg border text-sm">
                    {rules.map((rule) => (
                        <li key={rule.id} className="flex items-center justify-between gap-2 p-2">
                            <span>
                                {labelOf(rule.value)} → <span className="font-medium">{rule.listLabel}</span>
                            </span>
                            <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Regel löschen"
                                disabled={isLoading}
                                onClick={() => send('DELETE', `/api/request/admin/rules/${rule.id}`, undefined, 'Die Regel ist gelöscht.')}
                            >
                                <Trash2 />
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <Select value={value} onValueChange={setValue}>
                    <SelectTrigger className="w-72">
                        <SelectValue placeholder={`${fieldOptions.fieldLabel} wählen`} />
                    </SelectTrigger>
                    <SelectContent>
                        {fieldOptions.options.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Select value={listId} onValueChange={setListId}>
                    <SelectTrigger className="w-56">
                        <SelectValue placeholder="Liste wählen" />
                    </SelectTrigger>
                    <SelectContent>
                        {lists.map((list) => (
                            <SelectItem key={list.id} value={list.id}>
                                {list.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Button
                    variant="outline"
                    disabled={isLoading || value === '' || listId === ''}
                    onClick={() =>
                        send(
                            'POST',
                            '/api/request/admin/rules',
                            { requestType: fieldOptions.requestType, field: fieldOptions.field, value, listId },
                            'Die Regel ist gespeichert.',
                        )
                    }
                >
                    <PlusCircle /> Regel
                </Button>
            </div>
        </div>
    );
};

interface ApprovalRulesCardProps {
    fieldOptions: Array<RuleFieldOptions>;
    rules: Array<RuleRow>;
    lists: Array<{ id: string; label: string }>;
}

const ApprovalRulesCard = ({ fieldOptions, rules, lists }: ApprovalRulesCardProps): ReactElement => (
    <div className="space-y-6">
        {fieldOptions.map((entry) => (
            <RuleFieldEditor
                key={`${entry.requestType}-${entry.field}`}
                fieldOptions={entry}
                rules={rules.filter((rule) => rule.requestType === entry.requestType && rule.field === entry.field)}
                lists={lists}
            />
        ))}
    </div>
);

export default ApprovalRulesCard;
