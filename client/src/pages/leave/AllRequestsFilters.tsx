import { LeaveStatusSchema, type LeaveStatus } from '@app/shared';
import { Field } from '@/components/Field';
import { NativeSelect } from '@/components/ui/native-select';
import { YearSelect } from '@/components/YearSelect';
import { LEAVE_STATUS_LABELS } from '@/labels';

export function AllRequestsFilters({
  today,
  year,
  status,
  onYearChange,
  onStatusChange,
}: {
  today: string;
  year: number;
  /** "" means every status. */
  status: LeaveStatus | '';
  onYearChange: (year: number) => void;
  onStatusChange: (status: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <YearSelect today={today} value={year} onChange={onYearChange} />
      <div className="w-40">
        <Field label="Status">
          {(props) => (
            <NativeSelect {...props} value={status} onChange={(e) => onStatusChange(e.target.value)}>
              <option value="">All</option>
              {LeaveStatusSchema.options.map((option) => (
                <option key={option} value={option}>
                  {LEAVE_STATUS_LABELS[option]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
    </div>
  );
}
