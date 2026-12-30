# Position and department in the Manager list (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** In the "Add employee" and "Edit employee" dialogs, each person in the "Manager" list has a second line with position and department.
- **Rationale:** Requested by the user. A native select shows one line of text per option, so the field uses a new component, `SubtitleSelect`, with the keyboard behaviour of a native select. No package was added.

## Affected files

- New: `client/src/components/SubtitleSelect.tsx`
- `client/src/pages/employees/EmployeeFields.tsx`: the "Manager" field
- `client/src/components/AppDialog.tsx`: Escape closes an open list before the dialog
- `client/tests/employees.test.tsx`: two tests
- `docs/ARCHITECTURE.md`: sections 6 and 7.3

## Validation

- `client/`: `tsc --noEmit`, `eslint` and `vite build` pass; `vitest run` passes, 16 files, 129 tests
- Headless Chrome with temporary demo data, light and dark at 1280 px and light at 360 px: mouse, keyboard and Escape. The first screenshot showed the list cut off by the dialog, so it now opens upward when there is too little room below
- ESLint was run from another worktree's packages, because it is not installed in this checkout
- Server tests not run: no server or shared code changed
