import { eq } from 'drizzle-orm';
import { db } from '@/db';
import type { User } from '@/db/schema';
import { usersTable } from '@/db/schema';
import { getGroupMembers } from '@/lib/db/groupActions';

export const getAllUsers = async (): Promise<Array<User>> => {
    const users = await db.select().from(usersTable).where(eq(usersTable.enabled, true));
    return users ?? [];
};

export const getPossibleGroupMembers = async (groupId: string): Promise<Array<User>> => {
    const allUsers = await db.select().from(usersTable).where(eq(usersTable.enabled, true));

    const members = await getGroupMembers(groupId);
    const memberIds = members.map((member) => member.id);

    return allUsers.filter((user) => !memberIds.includes(user.id));
};

// Mirror entry for an account Nexus has just created. populate keeps it up to date later.
export const upsertUserMirror = async (entry: {
    id: string;
    username: string;
    displayName: string;
    email: string;
    enabled: boolean;
}): Promise<void> => {
    const { id: _, ...values } = entry;
    await db.insert(usersTable).values(entry).onConflictDoUpdate({ target: usersTable.id, set: values });
};

export const getUserById = async (userId: string): Promise<User | null> => {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    return user ?? null;
};

export const setUserMirrorEnabled = async (userId: string, enabled: boolean): Promise<void> => {
    await db.update(usersTable).set({ enabled }).where(eq(usersTable.id, userId));
};
