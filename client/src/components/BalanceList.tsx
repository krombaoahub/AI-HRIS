import type { LeaveBalanceSummary } from '@app/shared';
import { LEAVE_TYPE_LABELS } from '@/labels';

export function BalanceList({ summary }: { summary: LeaveBalanceSummary }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {summary.balances.map((balance) => (
        <li key={balance.type} className="rounded-lg border bg-background p-3">
          <p className="text-sm font-medium">{LEAVE_TYPE_LABELS[balance.type]}</p>
          <p className="text-2xl font-bold">{balance.available}</p>
          <p className="text-xs text-muted-foreground">
            available. Used {balance.used}, pending {balance.pending}, entitled {balance.entitled},
            adjusted {balance.adjusted}
          </p>
        </li>
      ))}
    </ul>
  );
}
