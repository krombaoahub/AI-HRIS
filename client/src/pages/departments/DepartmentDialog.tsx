import { DepartmentInputSchema, type Department } from '@app/shared';
import { createDepartment, updateDepartment } from '@/api/departments';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Input } from '@/components/ui/input';
import type { DialogActions } from '@/hooks/useDialogs';
import { fieldErrorsOf, useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { addPosition, isUnchanged } from './departmentForm';
import { PositionsEditor } from './PositionsEditor';

/** Adds a department, or edits `department`. */
export function DepartmentDialog({
  department,
  close,
  done,
  notFound,
}: DialogActions & { department: Department | null }) {
  const { values, errors, set, setErrors } = useForm({
    name: department?.name ?? '',
    positions: department?.positions ?? [],
    draft: '',
  });
  const { pending, error, run } = useSubmit();

  /** Moves the typed position into the list and returns it, or shows why not and returns null. */
  function takeDraft(): string[] | null {
    const added = addPosition(values.positions, values.draft);
    if ('error' in added) {
      setErrors((previous) => ({ ...previous, positions: added.error }));
      return null;
    }
    set('positions', added.positions);
    set('draft', '');
    setErrors((previous) => ({ ...previous, positions: undefined }));
    return added.positions;
  }

  function submit() {
    // Text left in the input counts as added; blank text is ignored.
    const added = values.draft.trim() ? takeDraft() : values.positions;
    const result = DepartmentInputSchema.safeParse({
      name: values.name,
      positions: added ?? values.positions,
    });
    const found = result.success ? {} : fieldErrorsOf(result.error);
    // `takeDraft` has already stored why the text was refused.
    setErrors((previous) => (added ? found : { ...found, positions: previous.positions }));
    if (!added || !result.success) return;
    const body = result.data;
    if (department && isUnchanged(body, department)) {
      close();
      return;
    }
    void run(
      async () => {
        await (department ? updateDepartment(department.id, body) : createDepartment(body));
        await done(department ? 'Department updated.' : 'Department added.');
      },
      { onNotFound: notFound },
    );
  }

  return (
    <AppDialog
      title={department ? 'Edit department' : 'Add department'}
      description="Department names must be unique."
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        <Field label="Name" error={errors.name}>
          {(props) => (
            <Input {...props} value={values.name} onChange={(e) => set('name', e.target.value)} />
          )}
        </Field>
        <PositionsEditor
          positions={values.positions}
          draft={values.draft}
          error={errors.positions}
          disabled={pending}
          onDraftChange={(draft) => set('draft', draft)}
          onAdd={takeDraft}
          onRemove={(position) => {
            const rest = values.positions.filter((item) => item !== position);
            set('positions', rest);
          }}
        />
      </Form>
    </AppDialog>
  );
}
