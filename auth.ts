import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import { acceptInvitationsOnLogin } from '@/lib/invitation/lifecycle';

const authOptions = {
    ...authConfig,
    events: {
        ...authConfig.events,
        // Accept an open invitation right away instead of waiting for the background job.
        signIn: async ({ profile }): Promise<void> => {
            if (typeof profile?.sub === 'string') {
                await acceptInvitationsOnLogin(profile.sub);
            }
        },
    },
} satisfies typeof authConfig;

export const { handlers, signIn, signOut, auth } = NextAuth(authOptions);
