# Department positions and automatic manager: server (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** The server implements the contract of commit a5ec9e4. Departments have positions, an employee's position must be one of them, and the manager of a person with role `employee` follows the department. The data file is now version 4.
- **Rationale:** Requested by the user; the rules are in `docs/ARCHITECTURE.md`, sections 3 and 5, and in `2026-12-29-department-positions.md`.

## Affected files

- `server/src/repositories/dataStore.ts`: version 4, `positions` on department records, version 3 schema for older files
- `server/src/repositories/upgrade.ts`: upgrade from version 3
- `server/src/services/departmentService.ts`: positions, `POSITION_IN_USE`, unchanged PUT, audit summaries
- `server/src/services/employeeService.ts`: position rules, automatic manager, followers and their audit entries, reactivation
- `server/src/services/seedData.ts`: positions; Priya reports to Sofia
- `server/src/utils/reporting.ts` (new): the loop check and the pointing to a department's only manager, shared by the service and the upgrade
- `server/tests/`: new `managers.test.ts`; additions to the employees, organization, schemas, redaction, seed and data store tests; fixtures in `helpers/world.ts`

## Changes to existing tests

They follow contract changes, not behaviour the server was bent around:

- Department requests send `positions`; an employee needs a `departmentId` and, where fixed, the department's manager.
- Upgraded files are version 4 with positions; an empty version 4 database is now valid, so the unknown version tested is 5.
- Marco no longer sees Priya's sick leave in the seeded data; Sofia does.

## Decision

- On PATCH with a fixed manager, a `managerId` other than that manager is refused even when it equals the stored one. The table "The person being changed" asks for this; the sentence "a field sent with its stored value counts as not changed" could be read otherwise.

## Validation

In `server/`, after `npm ci`: `npm run lint`, `npm run typecheck`, `npm test` (333 tests in 18 files) and `npm run build` pass with the shell's default Node 22.24.0. With Node 14.21.3 and npm 6.14.18, `npm ci`, `npm ls vite zod`, lint, typecheck and the 333 tests pass too; `npm run build` fails there only because its nested `npm run` picks up npm 10 from this machine's PATH, and its three steps pass when run directly with Node 14. The smoke test of section 7.5 was not run.
