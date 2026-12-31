# Clearer dates in the attendance entry dialogs (2026-12-30)

- **Date:** 2026-12-30
- **Summary:** In "Correct entry" and "Add entry", "Date out" is filled in from the times, with the next day for a night shift. A time that is refused now says which rule it breaks, at the field.
- **Rationale:** Requested by the user, who had entered a date one day too late and got one message for three different rules. The rules themselves are unchanged, and the server still checks all of them.

## Affected files

- `client/src/lib/attendanceForm.ts`, `client/src/pages/attendance/EntryDialog.tsx`
- `client/tests/attendance.test.tsx`: 3 new tests
- `docs/ARCHITECTURE.md`: section 6

## Validation

- `client/`: `tsc --noEmit` and `vitest run` pass, 155 tests
- ESLint not run: it is not installed in this checkout. Server unchanged and not tested
