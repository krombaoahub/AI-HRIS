import {
  AnnouncementInputSchema,
  can,
  RoleSchema,
  type Announcement,
  type Audience,
  type Department,
} from '@app/shared';
import { createAnnouncement, updateAnnouncement } from '@/api/announcements';
import { useCurrentUser } from '@/auth/useAuth';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { AudienceFields } from './AudienceFields';

function initialValues(announcement: Announcement | null) {
  const audience = announcement?.audience;
  return {
    title: announcement?.title ?? '',
    body: announcement?.body ?? '',
    audienceType: audience?.type ?? 'everyone',
    departmentIds: audience?.type === 'departments' ? audience.departmentIds : [],
    roles: audience?.type === 'roles' ? [...audience.roles] : [],
    startDate: announcement?.startDate ?? '',
    endDate: announcement?.endDate ?? '',
  };
}

export type AnnouncementValues = ReturnType<typeof initialValues>;

function audienceOf({ audienceType, departmentIds, roles }: AnnouncementValues) {
  if (audienceType === 'departments') return { type: audienceType, departmentIds };
  if (audienceType === 'roles') {
    return { type: audienceType, roles: RoleSchema.options.filter((role) => roles.includes(role)) };
  }
  return { type: 'everyone' };
}

export function AnnouncementDialog({
  announcement,
  departments,
  close,
  done,
  notFound,
}: DialogActions & { announcement: Announcement | null; departments: Department[] }) {
  const { user } = useCurrentUser();
  const { values, errors, set, validate } = useForm(initialValues(announcement));
  const { pending, error, run } = useSubmit();
  const anyAudience = can(user.role, 'announcements.manageAll');
  const ownName = departments.find((item) => item.id === user.departmentId)?.name;

  function submit() {
    const audience: Audience | ReturnType<typeof audienceOf> = anyAudience
      ? audienceOf(values)
      : { type: 'departments', departmentIds: user.departmentId ? [user.departmentId] : [] };
    const body = validate(AnnouncementInputSchema, {
      title: values.title,
      body: values.body,
      audience,
      startDate: values.startDate || null,
      endDate: values.endDate || null,
    });
    if (!body) return;
    void run(
      async () => {
        await (announcement
          ? updateAnnouncement(announcement.id, body)
          : createAnnouncement(body));
        await done(announcement ? 'Announcement updated.' : 'Announcement added.');
      },
      { onNotFound: notFound },
    );
  }

  return (
    <AppDialog
      title={announcement ? 'Edit announcement' : 'Add announcement'}
      description="Announcements with dates also appear on the calendar."
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        <Field label="Title" error={errors.title}>
          {(props) => (
            <Input {...props} value={values.title} onChange={(e) => set('title', e.target.value)} />
          )}
        </Field>
        <Field label="Message" error={errors.body}>
          {(props) => (
            <Textarea {...props} value={values.body} onChange={(e) => set('body', e.target.value)} />
          )}
        </Field>
        {anyAudience ? (
          <AudienceFields
            values={values}
            departments={departments}
            error={errors.audience}
            set={set}
          />
        ) : (
          <p className="text-sm">
            <span className="font-medium">Audience:</span> {ownName ?? 'Your department'}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" error={errors.startDate}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={values.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
            )}
          </Field>
          <Field label="End date" error={errors.endDate}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={values.endDate}
                onChange={(e) => set('endDate', e.target.value)}
              />
            )}
          </Field>
        </div>
      </Form>
    </AppDialog>
  );
}
