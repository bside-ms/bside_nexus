import { Pencil } from 'lucide-react';
import Link from 'next/link';
import type { ReactElement } from 'react';
import ConfirmDeleteDialog from '@/components/key/ConfirmDeleteDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { InvitationTypeDetails } from '@/lib/db/invitationTypeActions';

interface InvitationTypeTableProps {
    types: Array<InvitationTypeDetails>;
}

const InvitationTypeTable = ({ types }: InvitationTypeTableProps): ReactElement => {
    if (types.length === 0) {
        return <p className="text-sm text-muted-foreground">Es gibt noch keine Einladungsarten.</p>;
    }

    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Wer darf einladen?</TableHead>
                    <TableHead>Standardgruppen</TableHead>
                    <TableHead>Antworten an</TableHead>
                    <TableHead className="w-24" />
                </TableRow>
            </TableHeader>
            <TableBody>
                {types.map((type) => (
                    <TableRow key={type.id}>
                        <TableCell className="align-top">
                            <div className="font-medium">{type.name}</div>
                            {type.description !== null && <div className="text-sm text-muted-foreground">{type.description}</div>}
                        </TableCell>
                        <TableCell className="align-top">
                            {type.inviterGroup === null ? (
                                <span className="text-muted-foreground">Nur System-Admins</span>
                            ) : (
                                type.inviterGroup.name
                            )}
                        </TableCell>
                        <TableCell className="align-top">
                            {type.defaultGroups.length === 0 ? (
                                <span className="text-muted-foreground">keine</span>
                            ) : (
                                <div className="flex flex-wrap gap-1">
                                    {type.defaultGroups.map((group) => (
                                        <Badge key={group.id} variant="secondary">
                                            {group.name}
                                        </Badge>
                                    ))}
                                </div>
                            )}
                        </TableCell>
                        <TableCell className="align-top">{type.replyTo ?? <span className="text-muted-foreground">–</span>}</TableCell>
                        <TableCell className="align-top">
                            <div className="flex justify-end gap-1">
                                <Button asChild variant="ghost" size="icon" aria-label="Bearbeiten" title="Bearbeiten">
                                    <Link href={`/portal/admin/invitations/types/${type.id}`}>
                                        <Pencil className="size-4" />
                                    </Link>
                                </Button>
                                <ConfirmDeleteDialog
                                    url={`/api/admin/invitation-types/${type.id}`}
                                    title="Einladungsart löschen?"
                                    description={`„${type.name}“ steht danach nicht mehr zur Auswahl. Bereits verschickte Einladungen bleiben unverändert.`}
                                    successMessage="Die Einladungsart wurde gelöscht."
                                    errorMessage="Die Einladungsart konnte nicht gelöscht werden."
                                    redirectTo="/portal/admin/invitations"
                                    compact={true}
                                />
                            </div>
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
};

export default InvitationTypeTable;
