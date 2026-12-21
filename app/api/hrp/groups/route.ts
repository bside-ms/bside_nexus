import { NextResponse } from 'next/server';
import getUserSession from '@/lib/auth/getUserSession';
import { HRP_EMPLOYER_GROUP_IDS } from '@/lib/constants';
import { getGroupsWithMembers } from '@/lib/db/groupActions';
import { formatProfileName, getProfileNames } from '@/lib/db/personNameActions';

const TARGET_GROUP_IDS = Object.values(HRP_EMPLOYER_GROUP_IDS);

export async function GET(): Promise<NextResponse> {
    const session = await getUserSession();
    const isAllowedRole = session?.roles?.includes('arbeitszeiterfassung-admin') ?? false;
    if (!session || !isAllowedRole) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    try {
        const groupsWithMembers = await getGroupsWithMembers(TARGET_GROUP_IDS);
        const profileNames = await getProfileNames([...new Set(groupsWithMembers.flatMap(({ members }) => members.map(({ id }) => id)))]);

        // In HRP the profile name replaces the display name from Keycloak.
        const data = groupsWithMembers.map(({ group, members }) => ({
            group,
            members: members
                .map((member) => {
                    const profileName = profileNames.get(member.id);
                    return profileName === undefined ? member : { ...member, displayName: formatProfileName(profileName) };
                })
                .sort((a, b) => (a.displayName ?? a.username).localeCompare(b.displayName ?? b.username, 'de')),
        }));

        return NextResponse.json({ success: true, data });
    } catch {
        return NextResponse.json({ success: false, message: 'Gruppen konnten nicht geladen werden' }, { status: 500 });
    }
}
