import type { LucideIcon } from 'lucide-react';
import { ClipboardList, Clock, Key, Settings2, Users } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import NavTile from '@/components/common/NavTile';
import NavbarTop from '@/components/sidebar/NavbarTop';
import getUserSession from '@/lib/auth/getUserSession';
import isNotEmptyString from '@/lib/utils/isNotEmptyString';

const breadCrumbs = [
    {
        title: 'Dashboard',
        active: true,
    },
];

export const metadata: Metadata = {
    title: 'B-Side Intern',
    description: 'Der interne Bereich der B-Side',
    robots: 'noindex, nofollow',
};

interface QuickLink {
    title: string;
    description: string;
    url: string;
    icon: LucideIcon;
    role?: string;
}

const quickLinks: Array<QuickLink> = [
    { title: 'Gruppen', description: 'Deine Gruppen und ihre Mitglieder', url: '/portal/groups', icon: Users },
    {
        title: 'Arbeitszeiterfassung',
        description: 'Arbeitszeiten, Abwesenheiten und Urlaub',
        url: '/hrp',
        icon: Clock,
        role: 'arbeitszeiterfassung',
    },
    {
        title: 'Schlüsselverwaltung',
        description: 'Schlüssel ausgeben und zurücknehmen',
        url: '/key',
        icon: Key,
        role: 'schluesselverwaltung',
    },
    { title: 'Anträge', description: 'Schlüssel und Transponder beantragen', url: '/request', icon: ClipboardList },
    { title: 'Einstellungen', description: 'Dein Profil und dein Account', url: '/portal/settings', icon: Settings2 },
];

export default async function Page(): Promise<ReactElement> {
    // ToDo: Display latest news from Mattermost.
    // ToDo: Display upcoming events from Website.
    // ToDo: Display upcoming internal events from ???.

    const user = await getUserSession();
    const firstName = user?.name.split(' ')[0];
    const visibleQuickLinks = quickLinks.filter(({ role }) => role === undefined || (user?.roles.includes(role) ?? false));

    return (
        <div className="">
            <NavbarTop items={breadCrumbs} />
            <div className="flex max-w-5xl flex-col gap-6 p-4 md:p-6">
                <div className="flex flex-col gap-1">
                    <h1 className="text-2xl font-bold">{isNotEmptyString(firstName) ? `Hallo ${firstName}!` : 'Hallo!'}</h1>
                    <p className="text-muted-foreground">Willkommen im Internen Portal der B-Side!</p>
                </div>

                <div className="flex flex-col gap-3">
                    <h2 className="text-lg font-semibold">Schnellzugriff</h2>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {visibleQuickLinks.map(({ title, description, url, icon }) => (
                            <NavTile key={url} title={title} description={description} href={url} icon={icon} />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
