# Department positions and automatic manager: frontend (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** The department dialog manages a list of positions and the table shows them. The employee dialog asks for the department before the position, offers only that department's positions, and fills in, requires or leaves free the manager as `managerRule` says.
- **Rationale:** Client side of the contract in `2026-12-29-department-positions.md` (`docs/ARCHITECTURE.md`, sections 3, 6 and 7.3).

## Affected files

- `client/src/pages/DepartmentsPage.tsx`: "Positions" column; the dialog moved out
- `client/src/pages/departments/`: `DepartmentDialog.tsx`, `PositionsEditor.tsx`, `departmentForm.ts` (new)
- `client/src/pages/employees/`: `EmployeeDialog.tsx`, `EmployeeFields.tsx`, `employeeForm.ts`; `PositionField.tsx`, `ManagerField.tsx` (new)
- `client/src/pages/EmployeesPage.tsx`: passes the reload of the departments to the dialog
- `client/src/components/Field.tsx`: optional hint, linked by `aria-describedby` with the error
- `client/src/components/SubtitleSelect.tsx`: optional disabled state
- `client/tests/`: `employees.test.tsx`, `departments.test.tsx`, `helpers/fixtures.ts`

## Decisions

- What "Position" and "Manager" show is derived from the form values in `dependentFields`, and what is shown is what is sent. A position or manager that is no longer offered after a reload therefore shows as not chosen instead of being sent again.
- With the rule `free`, the stored manager stays in the list even when not among the candidates, as before.
- While the departments are not loaded, the stored department stays selected under its stored name.

## Changes to existing tests

They follow the new behaviour: "Position" is a select, "Department" is required, "Manager" is disabled until the people have loaded, and a free choice of manager needs a department without managers.

## Validation

On Node 14.21.3 and npm 6.14.18, in `client/`: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (151 tests in 16 files) and `npm run build` pass; `npm ls` shows only Vite 4.5.14 and Zod 3.23.8.

Not done: the manual browser check of section 7.3 (360 px, dark mode, keyboard), and any run against the new server.

## Follow-up after integration

- The automatic manager is shown on `bg-muted`, so that the read-only field does not look editable
- Checked in Chrome with the real server and temporary demo data: adding by Enter and by "Save", duplicates, a position in use, the dependent fields for all three departments, creating an employee, and 375 px wide in dark mode
