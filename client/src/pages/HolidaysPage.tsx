import { can, HolidayInputSchema, type Holiday } from '@app/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { createHoliday, deleteHoliday, listHolidays, updateHoliday } from '@/api/holidays';
import { useCurrentUser } from '@/auth/useAuth';
import { AppDialog } from '@/components/AppDialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { RowActions } from '@/components/RowActions';
import { TableScroll } from '@/components/TableScroll';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { YearSelect } from '@/components/YearSelect';
import { useDialogs, type DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useResource } from '@/hooks/useResource';
import { useSubmit } from '@/hooks/useSubmit';
import { formatDate } from '@/lib/format';

type Open = { kind: 'edit'; holiday: Holiday | null } | { kind: 'delete'; holiday: Holiday };

function HolidayDialog({
  holiday,
  close,
  done,
  notFound,
}: DialogActions & { holiday: Holiday | null }) {
  const { values, errors, set, validate } = useForm({
    date: holiday?.date ?? '',
    name: holiday?.name ?? '',
  });
  const { pending, error, run } = useSubmit();

  function submit() {
    const body = validate(HolidayInputSchema);
    if (!body) return;
    void run(
      async () => {
        await (holiday ? updateHoliday(holiday.id, body) : createHoliday(body));
        await done(holiday ? 'Holiday updated.' : 'Holiday added.');
      },
      { onNotFound: notFound },
    );
  }

  return (
    <AppDialog
      title={holiday ? 'Edit holiday' : 'Add holiday'}
      description="Holidays are not counted as leave days."
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        <Field label="Date" error={errors.date}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.date}
              onChange={(e) => set('date', e.target.value)}
            />
          )}
        </Field>
        <Field label="Name" error={errors.name}>
          {(props) => (
            <Input {...props} value={values.name} onChange={(e) => set('name', e.target.value)} />
          )}
        </Field>
      </Form>
    </AppDialog>
  );
}

export function HolidaysPage() {
  const { user, today } = useCurrentUser();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const holidays = useResource(() => listHolidays(year), String(year));
  const dialogs = useDialogs<Open>(holidays.reload);
  const { dialog } = dialogs;
  const manage = can(user.role, 'holidays.manage');

  return (
    <>
      <PageHeading title="Holidays">
        {manage && (
          <Button onClick={() => dialogs.open({ kind: 'edit', holiday: null })}>
            <Plus aria-hidden="true" />
            Add holiday
          </Button>
        )}
      </PageHeading>
      <Notices notice={dialogs.notice} />
      <YearSelect today={today} value={year} onChange={setYear} />
      <ResourceView resource={holidays}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState message="No holidays for this year." />
          ) : (
            <TableScroll label="Holiday list">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Name</th>
                  {manage && (
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {list.map((holiday) => (
                  <tr key={holiday.id}>
                    <td className="whitespace-nowrap">{formatDate(holiday.date)}</td>
                    <td className="[overflow-wrap:anywhere]">{holiday.name}</td>
                    {manage && (
                      <td>
                        <RowActions
                          name={holiday.name}
                          onEdit={() => dialogs.open({ kind: 'edit', holiday })}
                          onDelete={() => dialogs.open({ kind: 'delete', holiday })}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </TableScroll>
          )
        }
      </ResourceView>
      {dialog?.kind === 'edit' && (
        <HolidayDialog
          holiday={dialog.holiday}
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete holiday?"
          description={`${dialog.holiday.name} will be removed.`}
          confirmLabel="Delete"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await deleteHoliday(dialog.holiday.id);
            await dialogs.done('Holiday deleted.');
          }}
        />
      )}
    </>
  );
}
