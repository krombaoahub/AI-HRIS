import { Field } from '@/components/Field';
import { NativeSelect } from '@/components/ui/native-select';
import type { DependentFields, EmployeeValues } from './employeeForm';

/** The positions of the chosen department. */
export function PositionField({
  values,
  fields,
  error,
  onChange,
}: {
  values: EmployeeValues;
  fields: DependentFields;
  error?: string;
  onChange: (position: string) => void;
}) {
  const noPositions = fields.department !== undefined && fields.department.positions.length === 0;
  return (
    <Field
      label="Position"
      error={error}
      hint={
        noPositions
          ? 'This department has no positions yet. Add them on the Departments page.'
          : undefined
      }
    >
      {(props) =>
        values.departmentId ? (
          <NativeSelect {...props} value={fields.position} onChange={(e) => onChange(e.target.value)}>
            <option value="">Choose a position</option>
            {fields.positionOptions.map((position) => (
              <option key={position} value={position}>
                {position}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <NativeSelect {...props} value={fields.position} disabled>
            <option value={fields.position}>{fields.position || 'Choose a department first'}</option>
          </NativeSelect>
        )
      }
    </Field>
  );
}
