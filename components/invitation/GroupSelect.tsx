'use client';

import { useState } from 'react';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { InvitationGroupOption } from '@/lib/db/invitationTypeActions';
import { cn } from '@/lib/utils';

interface GroupSelectProps {
    id?: string;
    groups: Array<InvitationGroupOption>;
    // Single select: one id or empty. Multi select: any number of ids.
    value: Array<string>;
    onChange: (groupIds: Array<string>) => void;
    multiple?: boolean;
    // Label of the empty choice in single select mode.
    emptyLabel?: string;
    placeholder?: string;
}

const GroupSelect = ({
    id,
    groups,
    value,
    onChange,
    multiple = false,
    emptyLabel = 'Keine Gruppe',
    placeholder = 'Gruppe wählen',
}: GroupSelectProps): ReactElement => {
    const [open, setOpen] = useState(false);
    const selected = value.map((groupId) => groups.find((group) => group.id === groupId) ?? { id: groupId, label: groupId, path: '' });

    const toggle = (groupId: string): void => {
        if (multiple) {
            onChange(value.includes(groupId) ? value.filter((entry) => entry !== groupId) : [...value, groupId]);
            return;
        }
        onChange(groupId === '' ? [] : [groupId]);
        setOpen(false);
    };

    const triggerLabel = multiple ? placeholder : (selected[0]?.label ?? emptyLabel);

    return (
        <div className="space-y-2">
            <Popover open={open} onOpenChange={setOpen} modal={true}>
                <PopoverTrigger asChild>
                    <Button
                        id={id}
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={open}
                        className="w-full justify-between font-normal"
                    >
                        <span className={cn('truncate', (multiple || selected.length === 0) && 'text-muted-foreground')}>
                            {triggerLabel}
                        </span>
                        <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command>
                        <CommandInput placeholder="Gruppe suchen…" />
                        <CommandList>
                            <CommandEmpty>Keine Gruppe gefunden.</CommandEmpty>
                            <CommandGroup>
                                {!multiple && (
                                    <CommandItem value="__none__" onSelect={() => toggle('')}>
                                        <Check className={cn('mr-2 size-4', value.length === 0 ? 'opacity-100' : 'opacity-0')} />
                                        {emptyLabel}
                                    </CommandItem>
                                )}
                                {groups.map((group) => (
                                    <CommandItem
                                        key={group.id}
                                        value={`${group.label} ${group.path} ${group.id}`}
                                        onSelect={() => toggle(group.id)}
                                    >
                                        <Check className={cn('mr-2 size-4', value.includes(group.id) ? 'opacity-100' : 'opacity-0')} />
                                        <span className="truncate">{group.label}</span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
            {multiple && selected.length > 0 && (
                <div className="flex flex-wrap gap-1">
                    {selected.map((group) => (
                        <Badge key={group.id} variant="secondary" className="gap-1">
                            {group.label}
                            <button
                                type="button"
                                aria-label={`${group.label} entfernen`}
                                className="rounded-sm opacity-70 hover:opacity-100"
                                onClick={() => toggle(group.id)}
                            >
                                <X className="size-3" />
                            </button>
                        </Badge>
                    ))}
                </div>
            )}
        </div>
    );
};

export default GroupSelect;
