import { NextResponse } from 'next/server';
import { setCategoryChannel } from '@/lib/db/requestConfigActions';
import { getChannelDisplayName } from '@/lib/mattermost/messaging';
import { REQUEST_CATEGORY_LABELS } from '@/lib/request/constants';
import { RequestActionError } from '@/lib/request/errors';
import { sendCategoryTestPost } from '@/lib/request/notifications';
import { handleRequestAdmin, writeRequestAdminLog } from '@/lib/request/routeHelpers';
import { categoryChannelSchema } from '@/lib/validation/requestSchemas';

// Saves the Mattermost channel of a category. Checks (read-only) that the bot can see it.
export async function POST(req: Request): Promise<NextResponse> {
    return handleRequestAdmin(
        req,
        categoryChannelSchema,
        'api/request/admin/channels',
        'Der Kanal konnte nicht gespeichert werden.',
        async (data, userId, ip) => {
            const label = REQUEST_CATEGORY_LABELS[data.category];
            let channelName: string | null = null;
            if (data.channelId !== null) {
                try {
                    channelName = await getChannelDisplayName(data.channelId);
                } catch {
                    throw new RequestActionError('Den Kanal findet der Bot nicht. Ist die ID richtig und der Bot Mitglied?');
                }
            }
            await setCategoryChannel(data.category, data.channelId, userId);
            await writeRequestAdminLog(userId, ip, 'request.channel.update', `Mattermost-Kanal für „${label}“: ${channelName ?? 'keiner'}`);
            if (data.sendTest && data.channelId !== null) {
                await sendCategoryTestPost(data.channelId, label);
            }
            return NextResponse.json({ success: true, channelName });
        },
    );
}
