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

## QA verification (2026-12-29)

Scope: branch `feature/employee-visibility`, commit `4d52b7a` on top of `d28810a` (confirmed with `git log --oneline -3`). Both `server/` and `client/`. Toolchain: Node v14.21.3, npm 6.14.18. No production code, package.json or lockfile was changed.

### Commands and exit codes

| Package | Command | Exit |
|---|---|---|
| server | `npm ci` | 0 |
| server | `npm ls vite` | 0 (vite 4.5.14, deduped) |
| server | `npm ls zod` | 0 (zod 3.23.8 only) |
| server | `npm run typecheck` | 0 |
| server | `npm test` | 0: 15 files, 222 tests passed |
| server | `npm run build` | 0 |
| client | `npm ci` | 0 |
| client | `npm ls vite` | 0 (vite 4.5.14, deduped) |
| client | `npm ls zod` | 0 (zod 3.23.8 only) |
| client | `npm run typecheck` | 0 |
| client | `npm test` | 0: 13 files, 93 tests passed |
| client | `npm run build` | 0 (`tsc --noEmit && vite build`, bundle written to `dist/`) |

Both lockfiles have `lockfileVersion` 1.

### Live check of the built server (ARCHITECTURE.md 7.5 steps 1-2)

- `npm run seed` equivalent (`node dist/server/src/seed.js`) with `DATA_FILE` in a new temporary directory: exit 0.
- Server started on a free loopback port; unsigned `GET /api/v1/auth/me` gave 401.
- Sign-in: employee account by email HTTP 200; hr account by username HTTP 200.
- `GET /api/v1/employees`: hr HTTP 200 (8 active people); employee HTTP 200 (6 people).
- Names seen by the employee (Elena Garcia, Engineering): Ada Santos, Ben Tan, Elena Garcia, Hana Reyes, Marco Cruz, Sofia Lim. This is their own department (Elena, Ben) plus every active manager, hr and admin (Ada, Hana, Marco, Sofia).
- Names seen by hr: all 8 active people, including Priya Shah and Sam Ortiz (Sales employees), who the employee does not see.
- Missing from the employee list: none. Extra in the employee list: none.
- By id: `GET /employees/:id` as employee for Priya Shah and Sam Ortiz gave HTTP 404 `EMPLOYEE_NOT_FOUND`; as hr 200. For Ben Tan and Sofia Lim (visible) the employee got 200 and hr got 200.
- The server was stopped by its own pid, and the temporary directory was deleted.
- Result: PASS.

### Result

All checks passed. No failures to report to backend or frontend.

### Follow-up

None required for this change. Client tests pass, which were not part of the previous server-only validation above.

## Update: only the own manager (2026-12-29)

### Summary of changes

An employee account now sees their own department, their own manager and every hr and admin, no longer every manager. This replaces the rule in the summary above. Managers, hr and admins still see every active employee.

- Rule 4 of `canSeeEmployee`: same non-null department, or `employee.id === viewer.managerId`, or `can(employee.role, 'company.view')`.
- The local `Viewer` interface gained `managerId`. The unused `canHaveReports` import was removed.

No client, shared or permission changes.

### Affected files

- `server/src/services/access.ts`
- `server/tests/redaction.test.ts`: "employee visibility" rewritten for the section 7.1 bullets, with exact id sets.
- `server/tests/employees.test.ts`: as employee, the Sales filter now returns nothing; comment corrected.

### Rationale

Contract change in commit 99eb48f.

### Validation

Node 14.21.3, npm 6.14.18, `npm ci` in `server/`.

- `npm run typecheck`: no errors.
- `npm run build`: succeeded.
- `npm test`: 228 tests in 15 files passed.
- Temporary break, old rule restored (`canHaveReports(employee.role)` in place of the last two conditions): 12 tests failed in `redaction.test.ts` and `employees.test.ts`, 216 passed.
- Temporary break, only the own-manager condition removed: 7 tests failed in `redaction.test.ts`, 221 passed.
- Restored: all 228 tests passed and typecheck was clean.

The "QA verification" section above describes commit `4d52b7a`, before this change. Its employee list (which includes Sofia Lim, a manager) no longer reflects the rule. The live check was not repeated here.
