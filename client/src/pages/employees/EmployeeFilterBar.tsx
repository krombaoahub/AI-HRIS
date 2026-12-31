import type { Department } from '@app/shared';
import { Field } from '@/components/Field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';

export interface FilterValues {
  search: string;
  departmentId: string;
  status: string;
}

export function EmployeeFilterBar({
  values,
  departments,
  showDepartment,
  showStatus,
  onChange,
}: {
  values: FilterValues;
  departments: Department[];
  showDepartment: boolean;
  showStatus: boolean;
  onChange: (values: FilterValues) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Search">
        {(props) => (
          <Input
            {...props}
            type="search"
            value={values.search}
            onChange={(e) => onChange({ ...values, search: e.target.value })}
          />
        )}
      </Field>
      {showDepartment && (
        <Field label="Department">
          {(props) => (
            <NativeSelect
              {...props}
              value={values.departmentId}
              onChange={(e) => onChange({ ...values, departmentId: e.target.value })}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      )}
      {showStatus && (
        <Field label="Status">
          {(props) => (
            <NativeSelect
              {...props}
              value={values.status}
              onChange={(e) => onChange({ ...values, status: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="all">All</option>
            </NativeSelect>
          )}
        </Field>
      )}
    </div>
  );
}
