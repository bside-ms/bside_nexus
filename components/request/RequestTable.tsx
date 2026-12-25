import Link from 'next/link';
import type { ReactElement } from 'react';
import RequestStatusBadge from '@/components/request/RequestStatusBadge';
import { Badge } from '@/components/ui/badge';
import type { RequestListEntry } from '@/lib/db/requestActions';
import { formatRequestNumber } from '@/lib/request/constants';
import { getRequestTypeDefinition } from '@/lib/request/types';

interface RequestTableProps {
    requests: Array<RequestListEntry & { waitsForMe?: boolean }>;
    showRequester?: boolean;
    showAssignee?: boolean;
    emptyText: string;
}

const formatDate = (date: Date): string => date.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });

const RequestTable = ({ requests, showRequester = false, showAssignee = false, emptyText }: RequestTableProps): ReactElement => {
    if (requests.length === 0) {
        return <p className="text-muted-foreground">{emptyText}</p>;
    }
    return (
        <div className="overflow-hidden rounded-lg border">
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead className="bg-muted text-muted-foreground">
                        <tr>
                            <th className="p-3">Nr.</th>
                            <th className="p-3">Antrag</th>
                            <th className="p-3">Für</th>
                            {showRequester && <th className="hidden p-3 md:table-cell">Von</th>}
                            {showAssignee && <th className="hidden p-3 lg:table-cell">Bearbeitet von</th>}
                            <th className="p-3">Status</th>
                            <th className="hidden p-3 sm:table-cell">Geändert</th>
                        </tr>
                    </thead>
                    <tbody>
                        {requests.map((request) => (
                            <tr key={request.id} className="border-t hover:bg-muted/50">
                                <td className="p-3 font-medium tabular-nums whitespace-nowrap">
                                    <Link href={`/request/${request.id}`} className="hover:underline">
                                        {formatRequestNumber(request.requestNumber)}
                                    </Link>
                                </td>
                                <td className="p-3">
                                    <Link href={`/request/${request.id}`} className="font-medium hover:underline">
                                        {getRequestTypeDefinition(request.type).label}
                                    </Link>
                                    <div className="text-muted-foreground">{request.summary}</div>
                                </td>
                                <td className="p-3">{request.subjectName}</td>
                                {showRequester && <td className="hidden p-3 md:table-cell">{request.requesterName}</td>}
                                {showAssignee && <td className="hidden p-3 lg:table-cell">{request.assigneeName ?? '–'}</td>}
                                <td className="p-3">
                                    <div className="flex flex-wrap gap-1">
                                        <RequestStatusBadge status={request.status} />
                                        {request.waitsForMe === true && <Badge>Deine Entscheidung</Badge>}
                                    </div>
                                </td>
                                <td className="hidden p-3 whitespace-nowrap sm:table-cell">{formatDate(request.updatedAt)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default RequestTable;
