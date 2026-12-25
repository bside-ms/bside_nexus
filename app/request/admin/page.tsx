import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import ApprovalRulesCard from '@/components/request/admin/ApprovalRulesCard';
import ApproverListsCard from '@/components/request/admin/ApproverListsCard';
import ChannelsCard from '@/components/request/admin/ChannelsCard';
import RequestPageShell from '@/components/request/RequestPageShell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { listLinkableUsers } from '@/lib/db/keyActions';
import { getCategoryChannelIds, listApprovalRules, listApproverLists } from '@/lib/db/requestConfigActions';
import { getChannelDisplayName } from '@/lib/mattermost/messaging';
import { REQUEST_CATEGORIES, REQUEST_CATEGORY_LABELS } from '@/lib/request/constants';
import { requireRequestViewer } from '@/lib/request/pageAccess';
import { listRuleFieldOptions } from '@/lib/request/ruleOptions';

const channelName = async (channelId: string | undefined): Promise<string | null> => {
    if (channelId === undefined) {
        return null;
    }
    try {
        return await getChannelDisplayName(channelId);
    } catch {
        return 'nicht gefunden';
    }
};

export default async function RequestAdminPage(): Promise<ReactElement> {
    const viewer = await requireRequestViewer();
    if (!viewer.isSystemAdmin) {
        notFound();
    }
    const [lists, rules, channelIds, users, fieldOptions] = await Promise.all([
        listApproverLists(),
        listApprovalRules(),
        getCategoryChannelIds(),
        listLinkableUsers(),
        listRuleFieldOptions(),
    ]);
    const channelRows = await Promise.all(
        REQUEST_CATEGORIES.map(async (category) => ({
            category,
            label: REQUEST_CATEGORY_LABELS[category],
            channelId: channelIds[category] ?? '',
            channelName: await channelName(channelIds[category]),
        })),
    );

    return (
        <RequestPageShell breadcrumbs={[{ title: 'Einstellungen' }]} title="Einstellungen der Anträge" description="Nur für System-Admins.">
            <Card>
                <CardHeader>
                    <CardTitle>Genehmiger-Listen</CardTitle>
                    <CardDescription>
                        Alle Eingetragenen bekommen eine Nachricht, die erste Entscheidung gilt. Wer hier ausgetragen wird, kann offene
                        Anträge nicht mehr entscheiden.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <ApproverListsCard lists={lists} users={users} />
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Regeln</CardTitle>
                    <CardDescription>
                        Welche Angabe in einem Antrag eine Genehmigung braucht. Greift beim Einreichen und wenn Bearbeitende die Angaben
                        ändern.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <ApprovalRulesCard
                        fieldOptions={fieldOptions}
                        rules={rules.map((rule) => ({
                            id: rule.id,
                            requestType: rule.requestType,
                            field: rule.field,
                            value: rule.value,
                            listLabel: rule.listLabel,
                        }))}
                        lists={lists.map((list) => ({ id: list.id, label: list.label }))}
                    />
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Mattermost-Kanäle</CardTitle>
                    <CardDescription>
                        Private Kanäle der Bearbeitenden. Der Bot muss Mitglied sein. Im Testsystem landen alle Nachrichten im Test-Kanal.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <ChannelsCard rows={channelRows} />
                </CardContent>
            </Card>
        </RequestPageShell>
    );
}
