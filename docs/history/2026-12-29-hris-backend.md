# HRIS backend

**Date:** 2026-12-29

## Summary

Built the HRIS API in `server/` against `docs/ARCHITECTURE.md` and `shared/src/`: authentication and sessions, profile, employees, departments, leave and balances, attendance, calendar, holidays, announcements, dashboard, audit log, JSON file persistence, first-admin bootstrap and demo seed.

## Affected files

All new. `shared/`, `client/` and the architecture document were not changed.

- `server/package.json`, `package-lock.json`, `.npmrc`, `.gitignore`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `scripts/link-shared.cjs`
- `server/src/`: `index.ts`, `seed.ts`, `app.ts`, `config.ts`, `routes/`, `controllers/`, `services/`, `repositories/`, `middleware/`, `utils/`
- `server/tests/`: 15 test files and `helpers/world.ts`

## Rationale and decisions

- Layers are routes, controllers, services, repositories. Viewer rules live in `services/access.ts`.
- Every change re-checks the session, account state and permission inside `mutate`, so parallel requests cannot bypass a rule.
- Responses are mapped field by field from stored records, so hashes cannot leak into them.
- Password attempts are counted before scrypt runs, so parallel guesses cannot exceed the limit.
- Login and password change compare the stored hash again inside `mutate`, so a concurrent reset or deactivation wins.
- `PATCH /profile` writes `employee.updated` when the phone changes (the contract does not say).
- `crypto.randomUUID` is typed in the pinned `@types/node`, so `uuid` was not added.

## Validation

Run on Node 14.21.3 and npm 6.14.18.

- `npm ci`: succeeded, no unsupported-engine warnings
- `npm ls vite zod`: Vite 4.5.14 only, Zod 3.23.8 only
- `npm run typecheck`: passed
- `npm test`: 161 tests in 15 files passed
- `npm run build`: passed
- `npm run dev`: compiled and answered on port 4101
- Smoke test of the built server on port 4101 with a temporary data file: seed and refusal of a second seed, login as four roles, calendar redaction between employee and hr, role checks, time-in kept across a restart, 415 without a content type, invalid data file rejected and left untouched, no secrets in the log or responses

## Known limitations

- `npm audit` reports advisories in the pinned versions, including one high severity advisory for the production dependency `zod@3.23.8` (GHSA-mrhx-c7xc-m3w5).
- The login throttle is per IP plus email. Behind the Vite proxy every client has the same IP, so anyone can block sign-in for a known email for 15 minutes.

## Update: login by email or username

**Date:** 2026-12-29

### Summary of changes

- `POST /auth/login` takes `identifier` and matches it against email and username.
- Two login counters, per IP plus identifier and per IP plus account. A full account counter fails like a wrong password, with scrypt run against the dummy hash.
- Employees have a unique `username`, returned only in `FullEmployee`. New error `USERNAME_TAKEN`.
- Data file version 2. `open` upgrades version 1 files in memory and never writes.
- New `BOOTSTRAP_ADMIN_USERNAME` (default `admin`). The seed stores usernames and prints them with the emails.

### Affected files

- `server/src/`: `repositories/dataStore.ts`, `repositories/jsonFileDataStore.ts`, `repositories/upgrade.ts` (new), `services/authService.ts`, `services/employeeService.ts`, `services/mappers.ts`, `services/bootstrapService.ts`, `services/seedData.ts`, `utils/loginThrottle.ts`, `config.ts`, `index.ts`, `seed.ts`
- `server/tests/`: `auth`, `authorization`, `employees`, `jsonFileDataStore`, `redaction`, `schemas`, `seed` test files and `helpers/world.ts`

### Rationale and decisions

- The contract is `docs/ARCHITECTURE.md` and `shared/src/` from `feature/username-login`.
- `USERNAME_MIN_LENGTH` is 2 (changed in `shared/` by commit `9e0d2bc`), so the demo HR account is `hr`, as in the architecture document, and the upgrade keeps two-character names such as `al`.

### Validation

Node 14.21.3.

- `npm ci`, `npm run typecheck`, `npm run build`: passed
- `npm test`: 210 tests in 15 files passed; after the minimum became 2, typecheck and build passed again and 211 tests in 15 files passed (the smoke test was not repeated)
- Smoke test on port 4102 with temporary data files: fresh seed and login by email, username and mixed case; a version 1 file written by the server at `8e45ac1`, unchanged by the start, login by both names, version 2 after the first login and after a restart
