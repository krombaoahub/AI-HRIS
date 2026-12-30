import type { Scope } from '@app/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { CALENDAR_SCOPE_LABELS } from '@/labels';
import { formatMonth } from '@/lib/format';
import { shiftMonth } from '@/lib/month';

export type Layout = 'month' | 'list';

export function CalendarToolbar({
  month,
  scope,
  scopes,
  layout,
  onMonth,
  onToday,
  onScope,
  onLayout,
}: {
  month: string;
  scope: Scope;
  scopes: Scope[];
  layout: Layout;
  onMonth: (month: string) => void;
  onToday: () => void;
  onScope: (scope: string) => void;
  onLayout: (layout: Layout) => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onMonth(shiftMonth(month, -1))}>
          <ChevronLeft aria-hidden="true" />
          Previous month
        </Button>
        <Button variant="outline" size="sm" onClick={onToday}>
          Today
        </Button>
        <Button variant="outline" size="sm" onClick={() => onMonth(shiftMonth(month, 1))}>
          Next month
          <ChevronRight aria-hidden="true" />
        </Button>
        <div aria-live="polite">
          <h2 className="px-1 text-lg font-semibold">{formatMonth(month)}</h2>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="View">
          {(props) => (
            <NativeSelect {...props} value={scope} onChange={(e) => onScope(e.target.value)}>
              {scopes.map((option) => (
                <option key={option} value={option}>
                  {CALENDAR_SCOPE_LABELS[option]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <div className="flex gap-1">
          {(['month', 'list'] as const).map((option) => (
            <Button
              key={option}
              variant={layout === option ? 'default' : 'outline'}
              aria-pressed={layout === option}
              onClick={() => onLayout(option)}
            >
              {option === 'month' ? 'Month' : 'List'}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
