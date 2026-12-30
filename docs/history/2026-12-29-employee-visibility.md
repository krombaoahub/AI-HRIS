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

## QA re-verification with the narrowed rule (2026-12-29, supersedes the earlier QA result)

This section replaces the earlier "QA verification" result above for the old rule. The old rule (every manager, hr and admin visible to an employee, plus own department) no longer applies. Current rule for an employee: own department, their own manager, and every hr and admin. Managers of other departments who are not their own are hidden. Checkout: `feature/employee-visibility`, HEAD `d023c13` "Test that pictures of hidden people are hidden too" (includes profile pictures and ESLint). Toolchain: Node v14.21.3, npm 6.14.18. No production code, package.json or lockfile changed.

### Commands and exit codes

| Package | Command | Exit |
|---|---|---|
| server | `npm run lint` | 0 |
| server | `npm run typecheck` | 0 |
| server | `npm run build` | 0 |
| server | `npm test` | 0: 17 files, 290 tests passed |
| client | `npm run lint` | 0 |
| client | `npm run typecheck` | 0 |
| client | `npm run build` | 0 |
| client | `npm test` (run 1) | 1: 3 failed, 121 passed (124), 3 files failed (see below) |
| client | `npm test` (run 2, immediately after) | 0: 16 files, 124 tests passed |

Client run 1 failures, all `waitFor` timeouts in tests that passed on run 2:
- `tests/avatar.test.tsx:70:38`: `Unable to find role="button" and name "Elena Garcia"` (test "appears in the directory and the details without changing button names").
- `tests/calendar.test.tsx:77:18`: `Unable to find role="table"` (test "offers the scopes of employee").
- `tests/departments.test.tsx:15:25`: `Unable to find an element with the text: No departments yet.` (test "adds a department").

Assessment: the failures did not reproduce in the immediate rerun (124/124) and no test or production code was changed. They look like load-related flakiness in async UI waits, consistent with the earlier avatar timeout. Not fixed; the tests are not modified. Follow-up: if these recur, the waits need a longer timeout or a faster setup, which is a test-side change for the frontend or QA owner.

### Live check of the built server

Seeded with a new temporary `DATA_FILE`, server on a free loopback port. Signed in as Elena Garcia (employee, Engineering, own manager Marco Cruz), Priya Shah (employee, Sales, own manager Marco Cruz, who is in another department), and hr. Sign-in: Elena by email 200, Priya by username 200, hr by username 200. Unsigned `/auth/me` 401.

- `GET /api/v1/employees`: hr 200 (8 people); Elena 200 (5 people); Priya 200 (6 people).
- Elena sees: Ada Santos, Ben Tan, Elena Garcia, Hana Reyes, Marco Cruz. Missing from her list: none. Extra: none.
- Priya sees: Ada Santos, Hana Reyes, Marco Cruz, Priya Shah, Sam Ortiz, Sofia Lim. Missing: none. Extra: none. Priya sees Marco Cruz (her own manager, other department), as required.
- hr sees all 8: Ada Santos, Ben Tan, Elena Garcia, Hana Reyes, Marco Cruz, Priya Shah, Sam Ortiz, Sofia Lim.
- Elena and Sofia Lim: Sofia Lim is hidden from Elena. By id, Elena gets 404 `EMPLOYEE_NOT_FOUND` for `/employees/:id`, for `/employees/:id/avatar?v=<uuid>`, and for `/leave-balances?employeeId=`. The same 404 applies to Priya Shah, Sam Ortiz and Sofia Lim, and to Priya's own colleagues from Elena's view.
- Visible people by id (`/employees/:id` 200 for every visible person): Elena's visible set (Ada, Ben, Hana, Marco) and Priya's visible set (Ada, Hana, Marco, Sam, Sofia) both return 200. Avatar returns 404 `AVATAR_NOT_FOUND` for visible people (no avatars in the seed data, so the expected not-hidden response). `/leave-balances` returns 403 `FORBIDDEN` for visible people other than self, which is the documented colleague/manager behaviour. None returned `EMPLOYEE_NOT_FOUND` for a visible person.
- Verdict: PASS. Server stopped by its own pid (verified), temporary directory removed.

### Commit

Only this file is committed. Commit hash and message are in the git log for this checkout (recorded in the handback).
