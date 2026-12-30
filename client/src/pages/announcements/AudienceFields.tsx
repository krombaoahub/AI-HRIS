import { RoleSchema, type Department } from '@app/shared';
import { CheckboxGroup } from '@/components/CheckboxGroup';
import { Field } from '@/components/Field';
import { NativeSelect } from '@/components/ui/native-select';
import { ROLE_LABELS } from '@/labels';
import type { AnnouncementValues } from './AnnouncementDialog';

export function AudienceFields({
  values,
  departments,
  error,
  set,
}: {
  values: AnnouncementValues;
  departments: Department[];
  error?: string;
  set: <K extends keyof AnnouncementValues>(field: K, value: AnnouncementValues[K]) => void;
}) {
  return (
    <>
      <Field label="Audience" error={error}>
        {(props) => (
          <NativeSelect
            {...props}
            value={values.audienceType}
            onChange={(e) => {
              const type = e.target.value;
              set('audienceType', type === 'departments' || type === 'roles' ? type : 'everyone');
            }}
          >
            <option value="everyone">Everyone</option>
            <option value="departments">Departments</option>
            <option value="roles">Roles</option>
          </NativeSelect>
        )}
      </Field>
      {values.audienceType === 'departments' && (
        <CheckboxGroup
          legend="Departments"
          options={departments.map((item) => ({ value: item.id, label: item.name }))}
          selected={values.departmentIds}
          onChange={(ids) => set('departmentIds', ids)}
        />
      )}
      {values.audienceType === 'roles' && (
        <CheckboxGroup
          legend="Roles"
          options={RoleSchema.options.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
          selected={values.roles}
          onChange={(roles) =>
            set(
              'roles',
              RoleSchema.options.filter((role) => roles.includes(role)),
            )
          }
        />
      )}
    </>
  );
}
