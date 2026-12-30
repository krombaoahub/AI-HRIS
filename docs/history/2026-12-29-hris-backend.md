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
