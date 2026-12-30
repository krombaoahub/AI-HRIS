import { DecideLeaveRequestSchema, type LeaveRequest } from '@app/shared';
import { decideLeaveRequest } from '@/api/leave';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Textarea } from '@/components/ui/textarea';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { formatDateRange, formatDays } from '@/lib/format';

export type Decision = 'approve' | 'reject';

export function DecisionDialog({
  decision,
  request,
  close,
  done,
  notFound,
  reload,
}: DialogActions & {
  decision: Decision;
  request: LeaveRequest;
  reload: () => Promise<void>;
}) {
  const { values, errors, set, validate } = useForm({ note: '' });
  const { pending, error, run } = useSubmit();
  const verb = decision === 'approve' ? 'Approve' : 'Reject';

  function submit() {
    const body = validate(DecideLeaveRequestSchema, { decision, note: values.note });
    if (!body) return;
    void run(
      async () => {
        await decideLeaveRequest(request.id, body);
        await done(decision === 'approve' ? 'Request approved.' : 'Request rejected.');
      },
      {
        onNotFound: notFound,
        // Somebody else may have decided it; refresh the list behind the dialog.
        onError: (failure) => {
          if (failure.status === 409) void reload();
        },
      },
    );
  }

  const summary = `${request.employeeName}: ${LEAVE_TYPE_LABELS[request.type]}, ${formatDateRange(
    request.startDate,
    request.endDate,
  )}, ${formatDays(request.days)}`;

  return (
    <AppDialog title={`${verb} request`} description={summary} pending={pending} onClose={close}>
      <Form onSubmit={submit} submitLabel={verb} pending={pending} error={error}>
        <Field label="Note" error={errors.note}>
          {(props) => (
            <Textarea {...props} value={values.note} onChange={(e) => set('note', e.target.value)} />
          )}
        </Field>
      </Form>
    </AppDialog>
  );
}
