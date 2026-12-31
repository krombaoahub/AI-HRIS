const intl: typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] } = Intl;

/** null when the browser cannot list its zones. Read on each call, so that tests can stub it. */
export function supportedTimeZones(): string[] | null {
  return intl.supportedValuesOf ? intl.supportedValuesOf('timeZone') : null;
}

export interface TimeZoneGroup {
  region: string;
  zones: { value: string; label: string }[];
}

const OTHER = 'Other';

/** "America/Argentina/Buenos_Aires" is "Buenos Aires (Argentina)" in the region "America". */
function describeZone(name: string): { region: string; label: string } {
  const parts = name.split('/');
  if (parts.length === 1) return { region: OTHER, label: name.replace(/_/g, ' ') };
  const city = parts[parts.length - 1];
  const middle = parts.slice(1, -1).join('/');
  const label = middle ? `${city} (${middle})` : city;
  return { region: parts[0], label: label.replace(/_/g, ' ') };
}

/**
 * The zones by region, both sorted by name, with "Other" last. A label begins with the city,
 * because typing in a native select jumps to the option that starts with the typed letters.
 * "UTC" is left out: it is offered on its own, whether or not the browser lists it.
 */
export function groupTimeZones(names: string[]): TimeZoneGroup[] {
  const regions = new Map<string, TimeZoneGroup['zones']>();
  new Set(names).forEach((value) => {
    if (value === 'UTC') return;
    const { region, label } = describeZone(value);
    const zones = regions.get(region) ?? [];
    zones.push({ value, label });
    regions.set(region, zones);
  });
  return Array.from(regions, ([region, zones]) => ({
    region,
    zones: zones.sort((a, b) => a.label.localeCompare(b.label)),
  })).sort(
    (a, b) =>
      Number(a.region === OTHER) - Number(b.region === OTHER) || a.region.localeCompare(b.region),
  );
}
