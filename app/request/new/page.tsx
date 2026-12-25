import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactElement } from 'react';
import RequestPageShell from '@/components/request/RequestPageShell';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { REQUEST_CATEGORIES, REQUEST_CATEGORY_LABELS } from '@/lib/request/constants';
import { requireRequestViewer } from '@/lib/request/pageAccess';
import { listRequestTypes } from '@/lib/request/types';

export default async function NewRequestPage(): Promise<ReactElement> {
    await requireRequestViewer();

    return (
        <RequestPageShell breadcrumbs={[{ title: 'Neuer Antrag' }]} title="Neuer Antrag" description="Was möchtest du beantragen?">
            {REQUEST_CATEGORIES.map((category) => (
                <section key={category} className="space-y-3">
                    <h2 className="text-lg font-semibold">{REQUEST_CATEGORY_LABELS[category]}</h2>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {listRequestTypes(category).map((definition) => (
                            <Link key={definition.type} href={`/request/new/${definition.type}`} className="group">
                                <Card className="h-full transition-colors group-hover:bg-muted/50">
                                    <CardHeader>
                                        <CardTitle className="flex items-center justify-between gap-2">
                                            {definition.label}
                                            <ChevronRight className="size-4 text-muted-foreground" />
                                        </CardTitle>
                                        <CardDescription>{definition.description}</CardDescription>
                                    </CardHeader>
                                </Card>
                            </Link>
                        ))}
                    </div>
                </section>
            ))}
        </RequestPageShell>
    );
}
