import { Field } from '@/components/Field';
import { SubtitleSelect } from '@/components/SubtitleSelect';
import { Input } from '@/components/ui/input';
import type { DependentFields } from './employeeForm';

/** Read-only, a required choice or a free choice, as `managerRule` says. */
export function ManagerField({
  fields,
  storedName,
  error,
  onChange,
}: {
  fields: DependentFields;
  storedName: string | null;
  error?: string;
  onChange: (managerId: string) => void;
}) {
  const { rule, managers, managerId, peopleLoaded } = fields;
  const fixed = peopleLoaded && rule.kind === 'fixed';
  const options = peopleLoaded
    ? [
        { value: '', label: rule.kind === 'choice' ? 'Choose a manager' : 'None' },
        ...managers.map(({ id, name, subtitle }) => ({ value: id, label: name, subtitle })),
      ]
    : [{ value: managerId, label: storedName ?? 'Loading...' }];

  return (
    <Field
      label="Manager"
      error={error}
      hint={fixed ? 'Set automatically: the only manager of this department.' : undefined}
    >
      {(props) =>
        fixed ? (
          <Input {...props} readOnly className="bg-muted" value={managers[0]?.name ?? ''} />
        ) : (
          <SubtitleSelect
            {...props}
            disabled={!peopleLoaded}
            value={managerId}
            onChange={onChange}
            options={options}
          />
        )
      }
    </Field>
  );
}
