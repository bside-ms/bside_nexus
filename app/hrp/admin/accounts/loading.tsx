import { Loader2 } from 'lucide-react';
import type { ReactElement } from 'react';

// The balances take a few seconds, because every month since January is recalculated.
const AccountsLoading = (): ReactElement => (
    <div className="flex items-center justify-center gap-3 p-12 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
        <span>Stunden- und Urlaubskonten werden berechnet …</span>
    </div>
);

export default AccountsLoading;
