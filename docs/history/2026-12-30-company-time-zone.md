# Company time zone set by the admin: contract (2026-12-30)

- **Date:** 2026-12-30
- **Summary:** An admin can choose the company time zone on a new Settings page. Without a choice the server default applies: `COMPANY_TIMEZONE`, or else the server's own zone. Contract and shared code only; `server/` and `client/` follow.
- **Rationale:** Requested by the user: the time zone is set by the admin, and by default it is the server's.

## Affected files

- `shared/src/settings.ts` (new), `shared/src/index.ts`: `SettingsSchema`, `UpdateSettingsSchema`, `TimeZoneSchema`, `TIME_ZONE_MAX_LENGTH`
- `shared/src/permissions.ts`: `settings.manage`, admin only
- `shared/src/audit.ts`: `settings.updated`
- `shared/src/auth.ts`: comment only
- `docs/ARCHITECTURE.md`: sections 1 to 7 and 10; new 5.9 and "Company time zone" in section 3

## Decisions

- The admin's choice wins over `COMPANY_TIMEZONE`, which now only changes the default.
- The data file becomes version 5. Recorded times and existing work dates never change with the zone.
- A stored zone the server does not know falls back to the default with a warning. Refusing the file would lock out the admin who has to correct it.
- Names are stored as chosen, with only the letter case corrected; offsets such as `+08:00` are refused.
- Browsers that cannot list time zones get a text field instead of a short built-in list.

## Validation

- Not compiled or tested: the architect has no shell. `client/` does not type-check until `AUDIT_ACTION_LABELS` has the new action.
