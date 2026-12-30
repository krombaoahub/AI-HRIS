# Department positions and automatic manager: contract (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** A department has a list of positions, and an employee's position must be one of them. The manager of a person with role `employee` follows the department. Contract and shared code only; `server/` and `client/` follow.
- **Rationale:** Requested by the user: add positions in the department dialog, choose the department before the position in the employee dialog, and fill in the manager from the department. The user chose the role `manager` as the source, without exceptions for single people.

## Affected files

- `shared/src/departments.ts`: `positions` in `DepartmentSchema` and `DepartmentInputSchema`; `PositionSchema`, `PositionsSchema`, `MAX_DEPARTMENT_POSITIONS`
- `shared/src/employees.ts`: `departmentId` required in create and not nullable in update; `managerRule`, `ManagerRule`, `ManagerCandidate`
- `shared/src/errors.ts`: `DEPARTMENT_REQUIRED`, `INVALID_POSITION`, `POSITION_IN_USE`; new texts for `INVALID_MANAGER` and `HAS_DIRECT_REPORTS`
- `docs/ARCHITECTURE.md`: sections 3, 4, 5.2, 5.3, 5.8, 6, 7 and 10

## Decisions

- A conflicting `managerId` is refused, not overridden.
- `HAS_DIRECT_REPORTS` is checked after employees have moved to the remaining manager. Otherwise a department's manager could be replaced only after moving each person by hand.
- The data file becomes version 4. The upgrade also corrects existing managers, without audit entries.

## Validation

- Not compiled or tested: the architect has no shell. `server/` and `client/` do not type-check until they are adapted to the new fields.
