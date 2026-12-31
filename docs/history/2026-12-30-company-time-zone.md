# Company time zone set by the admin: contract (2026-12-30)

- **Date:** 2026-12-30
- **Summary:** An admin can choose the company time zone on a new Settings page. Without a choice the server default applies: `COMPANY_TIMEZONE`, or else the server's own zone. Contract and shared code only; `server/` and `client/` follow.
- **Rationale:** Requested by the user: the time zone is set by the admin, and by default it is the server's.

## Affected files

- `shared/src/settings.ts` (new), `shared/src/index.ts`: `SettingsSchema`, `UpdateSettingsSchema`, `TimeZoneSchema`, `TIME_ZONE_MAX_LENGTH`
- `shared/src/permissions.ts`: `settings.manage`, admin only
- `shared/src/audit.ts`: `settings.updated`
- `shared/src/auth.ts`: comment only
- `docs/ARCHITECTURE.md`: sections 1 to 7 and 10; new 5.9 and "Company time zone" in section 3

## Decisions

- The admin's choice wins over `COMPANY_TIMEZONE`, which now only changes the default.
- The data file becomes version 5. Recorded times and existing work dates never change with the zone.
- A stored zone the server does not know falls back to the default with a warning. Refusing the file would lock out the admin who has to correct it.
- Names are stored as chosen, with only the letter case corrected; offsets such as `+08:00` are refused.
- Browsers that cannot list time zones get a text field instead of a short built-in list.

## Validation

- Not compiled or tested: the architect has no shell. `client/` does not type-check until `AUDIT_ACTION_LABELS` has the new action.

## QA verification of bbedec5 (2026-12-30)

- **Scope:** merged commit bbedec5. Server in `agent-a5c808a53062f2d39/server`, client in `agent-a25969bc280488653/client`. Read-only except for this record. No production code changed, no tests added, no commits. Main repo and `server/dist` untouched. Node v22.24.0 (default).
- **Contract checked:** `docs/ARCHITECTURE.md` section 3 "Company time zone", 5.8, 5.9, section 6 "Settings", section 7 test list, and the persistence upgrade table (versions 1 to 5).

### Commands and results

| Worktree | Command | Result |
|---|---|---|
| server | `npm run lint` | pass, exit 0 |
| server | `npm run typecheck` (`tsc --noEmit`) | pass, exit 0 |
| server | `npx tsc -p tsconfig.build.json --noEmit` | pass, exit 0 |
| server | `npm test` (run twice) | pass, 19 files, 389 tests, both runs |
| client | `npm run lint` | pass, exit 0 |
| client | `npm run typecheck` | pass, exit 0 |
| client | `npm run build` (`tsc --noEmit && vite build`) | pass, exit 0, 1969 modules, `dist/assets/index-87897c8c.js` 432.72 kB |
| client | `npm test` (run twice) | pass, 17 files, 174 tests, both runs |

No failing checks. No flakiness seen in two runs of each suite, with both suites running at the same time.

### Findings

- **Low, `shared/src/settings.ts:11-14` (`withUsualLetterCase`):** a lowercase alias is stored as typed. On Node 22, `asia/kolkata` resolves to `Asia/Calcutta`, so `resolved.toLowerCase() === name.toLowerCase()` is false and the name stays `asia/kolkata`. The same happens with `america/argentina/buenos_aires`, which resolves to `America/Buenos_Aires`. Section 5.9 says "the letter case is corrected". The contract is not explicit for aliases, so this may be intended. No test covers a lowercase alias.
- **Low, `server/src/services/dashboardService.ts:33-34`:** `now` and `today(this.ctx, db)` read the clock separately. Both use the same zone, but around midnight `dashboard.today` and `attendance.date` could come from different instants. This is a timing edge, not a zone mix.
- **Info, `server/src/index.ts:28-33`:** the start-up warning for an unknown stored zone has no test. `index.ts` runs `main()` on import, so a test would need a production refactor, which was out of scope.
- **Info, `server/tests/avatarStore.test.ts:58,128`:** uses the real clock (`Date.now()`). It passed twice. Not in the contract test list.

### Checked and matching the contract

- Zone precedence: stored valid choice, then `COMPANY_TIMEZONE`, then the system zone. Computed per request from `store.read()` or from the draft. No cached copy found.
- Unknown stored zone falls back to the default in `companyTimeZone()`, and `TimeZoneSchema` refuses it for new input.
- Non-admin access: `settings.manage` is granted to admin only, and both routes use `requirePermission`.
- PUT with the stored value returns 200 with no mutate and no audit entry. A choice equal to the default is stored and audited.
- Audit summaries match 5.8 exactly, with the actor as target.
- Version 4 to 5 upgrade adds `settings: { companyTimeZone: null }` and keeps everything else. `open` does not write, and a v4 file that already has `settings` is rejected by the strict schema.
- Attendance `workDate` is set only on time-in create or correct, from the company zone. Correcting only the time out leaves it.
- Client: `refresh()` after a PUT reloads `CurrentUser`, and a failed reload keeps the saved value. The client takes all times and dates from `companyTimeZone` and `today`, with no browser-zone fallback.

### Follow-up

- Decide whether a lowercase alias should be case-corrected. If yes, a test and a fix to `withUsualLetterCase` are needed (backend).
- Optional: read the clock once in `dashboardService.get`.

### Not checked

- Real browsers (only jsdom). Browser zone lists differ from Node's.
- Node versions other than 22 (`engines` says >=14.18).
- DST edges beyond the existing `schemas.test.ts` cases, and a live server on the user's data.
