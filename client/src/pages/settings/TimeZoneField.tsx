import { isValidTimeZone } from '@app/shared';
import { Field } from '@/components/Field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useRerenderEvery } from '@/hooks/useRerenderEvery';
import { formatDateTime } from '@/lib/format';
import { groupTimeZones, supportedTimeZones } from '@/lib/timeZones';

const CLOCK_MS = 30_000;

/** The zone and the time there by the browser's clock, or nothing for a name it does not know. */
function currentTimeIn(zone: string): string | null {
  return isValidTimeZone(zone)
    ? `${zone}: ${formatDateTime(new Date().toISOString(), zone)}`
    : null;
}

/** A list of the browser's zones, or a text field where it cannot list them. `''` is the default. */
export function TimeZoneField({
  value,
  storedZone,
  defaultTimeZone,
  error,
  onChange,
}: {
  value: string;
  storedZone: string | null;
  defaultTimeZone: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  useRerenderEvery(CLOCK_MS);
  const supported = supportedTimeZones();
  const clock = currentTimeIn(value.trim() || defaultTimeZone);
  const hint = (clock !== null || supported === null) && (
    <>
      {clock !== null && <span className="block">{clock}</span>}
      {supported === null && (
        <span className="block">
          Enter a name such as Asia/Manila, or leave it empty for the server default (
          {defaultTimeZone}).
        </span>
      )}
    </>
  );

  return (
    <Field label="Time zone" error={error} hint={hint || undefined}>
      {(props) =>
        supported === null ? (
          <Input
            {...props}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <NativeSelect {...props} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">Server default ({defaultTimeZone})</option>
            <option value="UTC">UTC</option>
            {/* A stored zone that the list lacks, such as an alias, is offered too. */}
            {groupTimeZones(storedZone === null ? supported : [...supported, storedZone]).map(
              ({ region, zones }) => (
                <optgroup key={region} label={region}>
                  {zones.map((zone) => (
                    <option key={zone.value} value={zone.value}>
                      {zone.label}
                    </option>
                  ))}
                </optgroup>
              ),
            )}
          </NativeSelect>
        )
      }
    </Field>
  );
}
