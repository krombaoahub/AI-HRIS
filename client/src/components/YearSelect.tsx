import { yearOptions } from '@/lib/format';
import { Field } from './Field';
import { NativeSelect } from './ui/native-select';

export function YearSelect({
  today,
  value,
  onChange,
}: {
  today: string;
  value: number;
  onChange: (year: number) => void;
}) {
  return (
    <div className="w-32">
      <Field label="Year">
        {(props) => (
          <NativeSelect {...props} value={value} onChange={(e) => onChange(Number(e.target.value))}>
            {yearOptions(today).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
    </div>
  );
}
