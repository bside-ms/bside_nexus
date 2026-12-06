// Background job for invitations: acceptance, expiry and with --reminder the daily reminder to system admins.

import 'dotenv/config';
import { runInvitationJobs } from '@/lib/invitation/lifecycle';

async function main(): Promise<void> {
    const reminder = process.argv.includes('--reminder');
    const result = await runInvitationJobs({ reminder });

    // eslint-disable-next-line no-console
    console.log(
        `Invitations: ${result.accepted} accepted, ${result.expired} expired, ${result.errors} errors${
            result.reminded === null ? '.' : `, ${result.reminded} waiting for a system admin.`
        }`,
    );
    process.exitCode = result.errors > 0 ? 1 : 0;
}

main()
    .catch((error: unknown) => {
        // eslint-disable-next-line no-console
        console.error('Invitation job failed:', error);
        process.exitCode = 1;
    })
    // The DB pool would keep the process alive.
    .finally(() => process.exit());
