import type { Scope } from '@app/shared';
import { Field } from '@/components/Field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { FieldErrors } from '@/hooks/useForm';
import { RECORD_SCOPE_LABELS } from '@/labels';

export function HistoryFilters({
  from,
  to,
  scope,
  scopes,
  errors,
  onFrom,
  onTo,
  onScope,
}: {
  from: string;
  to: string;
  scope: Scope;
  scopes: Scope[];
  errors: FieldErrors;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  onScope: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <Field label="From" error={errors.from}>
        {(props) => (
          <Input {...props} type="date" value={from} onChange={(e) => onFrom(e.target.value)} />
        )}
      </Field>
      <Field label="To" error={errors.to}>
        {(props) => (
          <Input {...props} type="date" value={to} onChange={(e) => onTo(e.target.value)} />
        )}
      </Field>
      {scopes.length > 1 && (
        <Field label="View">
          {(props) => (
            <NativeSelect {...props} value={scope} onChange={(e) => onScope(e.target.value)}>
              {scopes.map((option) => (
                <option key={option} value={option}>
                  {RECORD_SCOPE_LABELS[option]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      )}
    </div>
  );
}
