'use client';

import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import type { ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { SafeCodeProfileOption } from '@/lib/db/keySafeCodeActions';
import { cn } from '@/lib/utils';

interface ProfileComboboxProps {
    id?: string;
    profiles: Array<SafeCodeProfileOption>;
    value: string;
    onChange: (profileId: string) => void;
}

const NO_PROFILE_LABEL = 'Kein Profil';

// Searchable select for the optional link to a key profile. Empty value = no profile.
const ProfileCombobox = ({ id, profiles, value, onChange }: ProfileComboboxProps): ReactElement => {
    const [open, setOpen] = useState(false);
    const selected = profiles.find((profile) => profile.id === value);

    const select = (profileId: string): void => {
        onChange(profileId);
        setOpen(false);
    };

    return (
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
                    <span className={cn('truncate', selected === undefined && 'text-muted-foreground')}>
                        {selected?.label ?? NO_PROFILE_LABEL}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command>
                    <CommandInput placeholder="Name oder Profil-Nr. suchen…" />
                    <CommandList>
                        <CommandEmpty>Kein Profil gefunden.</CommandEmpty>
                        <CommandGroup>
                            <CommandItem value="__none__ kein profil" onSelect={() => select('')}>
                                <Check className={cn('mr-2 size-4', value === '' ? 'opacity-100' : 'opacity-0')} />
                                {NO_PROFILE_LABEL}
                            </CommandItem>
                            {profiles.map((profile) => (
                                <CommandItem key={profile.id} value={`${profile.label} ${profile.id}`} onSelect={() => select(profile.id)}>
                                    <Check className={cn('mr-2 size-4', value === profile.id ? 'opacity-100' : 'opacity-0')} />
                                    {profile.label}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};

export default ProfileCombobox;
