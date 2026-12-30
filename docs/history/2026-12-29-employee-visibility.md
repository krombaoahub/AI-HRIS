# Employee visibility (server)

Date: 2026-12-29

## Summary

An employee account now sees only people in their own department, plus every manager, hr and admin. Managers, hr and admins see every active employee, as before.

- Added `canSeeEmployee(viewer, employee)` to `services/access.ts`, following the rule order of `docs/ARCHITECTURE.md` section 3 and using `can` and `canHaveReports`.
- `findVisibleEmployee` uses it, so a hidden person gives `EMPLOYEE_NOT_FOUND` by id, including on `GET /leave-balances`.
- `EmployeeService.list` applies it together with the status, department and search filters. The 403 for a non-active `status` without `employees.manage` is unchanged.

No client, shared or permission changes.

## Affected files

- `server/src/services/access.ts`
- `server/src/services/employeeService.ts`
- `server/tests/redaction.test.ts`: tests for the section 7.1 employee visibility bullets.
- `server/tests/employees.test.ts`: the search table now runs as hr with the original expectations, and also as employee. For the employee, `search=SAM@` is empty and the Sales filter returns only Sofia Lim.

## Rationale

The contract change in commit d28810a limits what an employee account may learn about people in other departments.

## Validation

Node 14.21.3, npm 6.14.18, `npm ci` in `server/`.

- `npm run typecheck`: no errors.
- `npm test`: 222 tests in 15 files passed.
- `npm run build`: succeeded.
- Temporary break (`canSeeEmployee` returning true for every active employee): 8 tests in `redaction.test.ts` and `employees.test.ts` failed (7 new ones and the search table). The four "still shows ... every active employee" cases passed, as expected, since they guard against over-restricting. Restored, and all tests passed again.
