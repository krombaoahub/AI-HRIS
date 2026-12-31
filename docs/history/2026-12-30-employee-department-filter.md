# No department filter for employees (2026-12-30)

- **Date:** 2026-12-30
- **Summary:** The Employees page no longer shows the "Department" filter to people with the role employee, and does not load the departments for them. Manager, HR and admin keep it.
- **Rationale:** Requested by the user. An employee sees only their own department, their manager, HR and admins.

## Affected files

- `client/src/pages/EmployeesPage.tsx`, `client/src/pages/employees/EmployeeFilterBar.tsx`
- `client/tests/employees.test.tsx`: one test extended, one added
- `docs/ARCHITECTURE.md`: section 6

## Validation

- `client/`: `tsc --noEmit` and `vitest run` pass
- ESLint not run: it is not installed in this checkout. Server unchanged and not tested
