import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import type { RequestStatus } from '@/lib/request/constants';
import { REQUEST_STATUS_LABELS } from '@/lib/request/constants';

const CLASSES: Record<RequestStatus, string> = {
    submitted: 'border-sky-500 text-sky-700 dark:text-sky-400',
    in_progress: 'border-indigo-500 text-indigo-700 dark:text-indigo-400',
    returned: 'border-amber-500 text-amber-700 dark:text-amber-400',
    awaiting_approval: 'border-violet-500 text-violet-700 dark:text-violet-400',
    done: 'border-emerald-500 text-emerald-700 dark:text-emerald-400',
    rejected: 'border-red-500 text-red-700 dark:text-red-400',
    withdrawn: 'text-muted-foreground',
};

const RequestStatusBadge = ({ status }: { status: RequestStatus }): ReactElement => (
    <Badge variant="outline" className={CLASSES[status]}>
        {REQUEST_STATUS_LABELS[status]}
    </Badge>
);

export default RequestStatusBadge;
