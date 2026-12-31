import { WorkLocationInputSchema, type WorkLocation } from '@app/shared';
import { LocateFixed } from 'lucide-react';
import { createWorkLocation, updateWorkLocation } from '@/api/workLocations';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { useLocateCentre } from './useLocateCentre';

const NEW_RADIUS_METERS = 100;

/** An empty box is a missing value, not zero. */
const toNumber = (text: string) => (text.trim() === '' ? undefined : Number(text));

export function WorkLocationDialog({
  location,
  close,
  done,
  notFound,
}: DialogActions & { location: WorkLocation | null }) {
  const { values, errors, set, setValues, validate } = useForm({
    name: location?.name ?? '',
    latitude: location ? String(location.latitude) : '',
    longitude: location ? String(location.longitude) : '',
    radiusMeters: String(location?.radiusMeters ?? NEW_RADIUS_METERS),
  });
  const { pending, error, run } = useSubmit();
  const centre = useLocateCentre(({ latitude, longitude }) =>
    setValues((previous) => ({
      ...previous,
      latitude: String(latitude),
      longitude: String(longitude),
    })),
  );

  function submit() {
    centre.reset();
    const body = validate(WorkLocationInputSchema, {
      name: values.name,
      latitude: toNumber(values.latitude),
      longitude: toNumber(values.longitude),
      radiusMeters: toNumber(values.radiusMeters),
    });
    if (!body) return;
    void run(
      async () => {
        await (location ? updateWorkLocation(location.id, body) : createWorkLocation(body));
        await done(location ? 'Work location updated.' : 'Work location added.');
      },
      { onNotFound: notFound },
    );
  }

  const numberField = (label: string, field: 'latitude' | 'longitude' | 'radiusMeters') => (
    <Field label={label} error={errors[field]}>
      {(props) => (
        <Input
          {...props}
          type="number"
          step="any"
          value={values[field]}
          onChange={(e) => set(field, e.target.value)}
        />
      )}
    </Field>
  );

  return (
    <AppDialog
      title={location ? 'Edit work location' : 'Add work location'}
      description="A circle around a point, in which people can time in and time out."
      pending={pending}
      onClose={close}
    >
      <Form
        onSubmit={submit}
        submitLabel="Save"
        pending={pending || centre.locating}
        error={centre.error ?? error}
      >
        <Field label="Name" error={errors.name}>
          {(props) => (
            <Input {...props} value={values.name} onChange={(e) => set('name', e.target.value)} />
          )}
        </Field>
        <div className="grid justify-items-start gap-1.5">
          <Button
            type="button"
            variant="outline"
            disabled={pending || centre.locating}
            onClick={centre.locate}
          >
            <LocateFixed aria-hidden="true" />
            Use my current location
          </Button>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {centre.status}
          </p>
        </div>
        {numberField('Latitude', 'latitude')}
        {numberField('Longitude', 'longitude')}
        {numberField('Radius in meters', 'radiusMeters')}
      </Form>
    </AppDialog>
  );
}
