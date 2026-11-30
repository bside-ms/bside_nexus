import { migrate } from 'drizzle-orm/node-postgres/migrator';
import 'dotenv/config';
import { db } from '@/db/index';

// Applies the pending migrations from drizzle/ in one transaction. Runs in the image, where drizzle-kit is pruned.
async function main(): Promise<void> {
    try {
        await migrate(db, { migrationsFolder: './drizzle' });
        // eslint-disable-next-line no-console
        console.log('Migrations applied.');
    } finally {
        await db.$client.end();
    }
}

main().catch((error: unknown) => {
    // eslint-disable-next-line no-console
    console.error('Migration failed:', error);
    process.exit(1);
});
