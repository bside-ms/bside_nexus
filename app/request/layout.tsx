import '@/app/globals.css';

import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import EnvironmentWarning from '@/components/common/EnvironmentWarning';
import { AppSidebar } from '@/components/sidebar/AppSidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import isUserLoggedIn from '@/lib/auth/isUserLoggedIn';

export const metadata: Metadata = {
    title: 'Anträge | B-Side Nexus',
    robots: 'noindex, nofollow',
};

const RequestLayout = async ({ children }: Readonly<{ children: ReactNode }>): Promise<ReactElement> => {
    if (!(await isUserLoggedIn())) {
        return (
            <p>
                <a href="/auth/signin">Login</a>
            </p>
        );
    }

    return (
        <SidebarProvider>
            <AppSidebar />
            <SidebarInset>
                <EnvironmentWarning />
                <main>{children}</main>
            </SidebarInset>
        </SidebarProvider>
    );
};

export default RequestLayout;
