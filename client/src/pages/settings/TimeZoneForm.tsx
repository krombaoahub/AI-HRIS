import { UpdateSettingsSchema, type Settings } from '@app/shared';
import { useState } from 'react';
import { ApiRequestError } from '@/api/http';
import { updateSettings } from '@/api/settings';
import { useAuth } from '@/auth/useAuth';
import { Form } from '@/components/Form';
import { Alert } from '@/components/ui/alert';
import { useForm } from '@/hooks/useForm';
import type { Notice } from '@/hooks/useNotice';
import { useSubmit } from '@/hooks/useSubmit';
import { TimeZoneField } from './TimeZoneField';

/** The message of the server for the field, for a zone that only the browser knows. */
function zoneErrorOf(reason: unknown): string | undefined {
  if (!(reason instanceof ApiRequestError) || reason.code !== 'VALIDATION_ERROR') return undefined;
  return reason.details.find((detail) => detail.field === 'companyTimeZone')?.message;
}

export function TimeZoneForm({ initial, notice }: { initial: Settings; notice: Notice }) {
  const { refresh } = useAuth();
  const [settings, setSettings] = useState(initial);
  const { values, errors, set, setErrors, validate } = useForm({
    companyTimeZone: initial.companyTimeZone ?? '',
  });
  const { pending, error, run } = useSubmit();
  const { companyTimeZone, defaultTimeZone, effectiveTimeZone } = settings;

  function unchanged() {
    setErrors({});
    notice.showSuccess('No changes to save.');
  }

  function submit() {
    if (pending) return;
    notice.showSuccess('');
    // Checked first: a stored zone may be one that this browser cannot validate.
    if (values.companyTimeZone === (companyTimeZone ?? '')) return unchanged();
    const body = validate(UpdateSettingsSchema, {
      companyTimeZone: values.companyTimeZone.trim() || null,
    });
    if (!body) return;
    // Parsing corrects the letter case and drops spaces.
    if (body.companyTimeZone === companyTimeZone) return unchanged();
    void run(async () => {
      let saved: Settings;
      try {
        saved = await updateSettings(body);
      } catch (reason) {
        const message = zoneErrorOf(reason);
        if (message === undefined) throw reason;
        setErrors({ companyTimeZone: message });
        return;
      }
      setSettings(saved);
      set('companyTimeZone', saved.companyTimeZone ?? '');
      // The next page must already use the new zone and the new today.
      await refresh();
      notice.showSuccess('Settings saved.');
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        This decides today&apos;s date and how all attendance times are shown. Recorded times do not
        change.
      </p>
      {companyTimeZone !== null && companyTimeZone !== effectiveTimeZone && (
        <Alert>
          {`The server does not know the time zone ${companyTimeZone} and uses ${effectiveTimeZone} instead. Choose another one.`}
        </Alert>
      )}
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        <TimeZoneField
          value={values.companyTimeZone}
          storedZone={companyTimeZone}
          defaultTimeZone={defaultTimeZone}
          error={errors.companyTimeZone}
          onChange={(value) => set('companyTimeZone', value)}
        />
      </Form>
    </div>
  );
}
