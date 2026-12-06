import { INVITATION_VALIDITY_DAYS } from '@/lib/invitation/constants';
import type { MailTemplateValues } from '@/lib/invitation/mailTemplate';
import { getSampleTemplateValues } from '@/lib/invitation/mailTemplate';
import { addDays, format } from 'date-fns';

// Public address of Nexus, used as {{loginUrl}}.
export const getNexusLoginUrl = (): string => (process.env.AUTH_URL ?? '').replace(/\/+$/, '');

export const formatInvitationDate = (date: Date): string => format(date, 'dd.MM.yyyy');

// Sample values for the editor preview and the test mail, with the real login URL and expiry date.
export const getServerSampleValues = (invitedBy: string): MailTemplateValues =>
    getSampleTemplateValues({
        loginUrl: getNexusLoginUrl(),
        invitedBy,
        expiresOn: formatInvitationDate(addDays(new Date(), INVITATION_VALIDITY_DAYS)),
    });
