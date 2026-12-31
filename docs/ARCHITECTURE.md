# System Architecture & API Specification

> **Source of Truth:** Updated by `@architect` before implementation.
> **Rules:** `@backend` and `@frontend` must match these exact endpoints, Zod schemas, and JSON shapes.
> If this document and `shared/` disagree on a schema, `shared/` wins.

**Feature:** a Human Resource Information System (HRIS) with four roles (admin, HR, manager, employee): sign-in, employee directory, own profile picture, departments, leave with approvals and balances, a role-aware calendar, announcements, holidays, time in / time out limited to work locations, dashboard, audit log, company time zone setting.

**Out of scope:** maps and address search, work locations per person or department, proof of where somebody is (section 3, "Work locations"), payroll, recruitment, file uploads other than your own profile picture (so no documents, and no changing another person's picture), email, self-service password recovery, leave carry-over and proration, CORS, and serving the client from Express.

---

## 1. Tech Stack & Conventions

- **Frontend:** React + TypeScript (Vite) in `client/`
- **Backend:** Node.js + Express + TypeScript in `server/`
- **Shared types, schemas and rules:** `shared/src/`, imported as `@app/shared` by both packages (section 9). Nothing is duplicated.
- **Validation:** Zod for `req.body`, `req.query` and `req.params`
- **Base API prefix:** `/api/v1`
- **TypeScript:** `strict: true`. Do not use `any`, `@ts-ignore` or `@ts-nocheck`.

### Platform constraints

The machine has **Node 14.21.3 and npm 6.14.18**, and neither will be upgraded.

- npm 6 has no workspaces, does not install peer dependencies and ignores `overrides`. Peers are listed explicitly in section 8.
- Node 14 has no global `fetch`, `Response`, `Headers` or `structuredClone`, and no `Array.prototype.at` or `String.prototype.replaceAll`. Browser code may use `fetch`; server code and tests may not rely on it.
- No packages that compile native code.

### Dates and times

- A **date** is a `YYYY-MM-DD` string with no zone. Compare with `<` and `>`. Never pass one through a local-time `Date`.
- A **timestamp** is ISO 8601 UTC with milliseconds.
- **Today** always means `dateInTimeZone(now, companyTimeZone)`. The company zone is the admin's setting, or else the server default (section 3, "Company time zone"). It can change while the server runs. The client gets it from `CurrentUser`.
- Use the helpers in `shared/src/dates.ts` on both sides. The client never uses the browser's own zone.

### Standard error response

Every non-2xx API response has exactly these four keys, all required, and `status` equals the HTTP status:

```json
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "name: Name is required; email: Must be a valid email address",
  "details": [
    { "field": "name", "message": "Name is required" },
    { "field": "email", "message": "Must be a valid email address" }
  ]
}
```

Every code other than `VALIDATION_ERROR` has an empty `details` array and the fixed message from `ERROR_MESSAGES`. `ERROR_STATUS` in `shared/src/errors.ts` lists every code with its status. General codes:

| Code | Status | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod rejects the body, query or params |
| `INVALID_JSON` | 400 | body is not parseable, or is a top-level primitive |
| `BAD_REQUEST` | 400 | any other 4xx raised by Express, such as the malformed URL `/api/v1/employees/%ZZ` |
| `UNAUTHENTICATED` | 401 | no session cookie, or its session is unknown, expired or belongs to a deactivated employee |
| `FORBIDDEN` | 403 | signed in, but the role or relationship does not allow it |
| `SELF_ACTION_FORBIDDEN` | 403 | an action nobody may take on their own record |
| `PASSWORD_CHANGE_REQUIRED` | 403 | the temporary password has not been replaced yet |
| `ROUTE_NOT_FOUND` | 404 | no matching route, any method, inside or outside `/api/v1`, signed in or not |
| `PAYLOAD_TOO_LARGE` | 413 | body over 100 kB |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | POST, PUT or PATCH without `Content-Type: application/json`, or with an unsupported charset or encoding |
| `TOO_MANY_ATTEMPTS` | 429 | password throttling; has a `Retry-After` header in seconds |
| `INTERNAL_ERROR` | 500 | anything unexpected |

**Validation detail.** `details` has one `{ field, message }` entry per Zod issue, in Zod's order, built by `toErrorDetails`. `field` is the dotted path; problems with the object as a whole use `body`, `query` or `params`. `message` is the same entries joined by `formatValidationMessage`. Clients read `details` and never parse `message`. One input can produce several entries, so tests check that the relevant entry is present, not the whole array.

500 responses never include the original message or stack. The server logs them with `console.error`.

### Security conventions

| Topic | Rule |
|---|---|
| Passwords | `crypto.scrypt` (async), N=32768, r=8, p=1, 16-byte random salt, 64-byte key, `maxmem` 64 MB. Stored as `scrypt$N$r$p$<salt base64>$<key base64>`. Verify with the parameters in the stored string and `crypto.timingSafeEqual` |
| Sessions | 32 random bytes as hex in the cookie; only the SHA-256 hex of the token is stored. Fixed lifetime, never extended. Expired sessions are purged at each login |
| Cookie | `hris_session`; `HttpOnly`, `SameSite=Strict`, `Path=/api`, `Max-Age` = lifetime, `Secure` when `COOKIE_SECURE=true`. Cleared with the same attributes |
| Current rights | every request reads the employee fresh from the store, so role changes and deactivation apply at once. Nothing about rights is stored in the session |
| CSRF | `SameSite=Strict`, plus POST, PUT and PATCH **always** need `Content-Type: application/json`, even when the body is `{}`. A cross-origin page cannot send that, or a DELETE, without a preflight, and there are no CORS headers to allow one. This also covers other ports on `localhost`, which `SameSite` does not. No CSRF token is needed |
| Login throttle | in memory, 5 failures within 15 minutes, counted from the first failure; details below. The same limit applies to `change-password`, per employee. Cap the map at 10,000 keys, dropping expired and then oldest ones |
| Login failure | unknown email, unknown username, wrong password and deactivated account give the same `INVALID_CREDENTIALS`. Without a usable account, still run scrypt against a dummy hash |
| Secrets | hashes, tokens and passwords never appear in responses, logs or the audit log. Only the theme choice (`hris-theme`) is kept in `localStorage` |
| Position of a person | used for one check while timing in or out, then dropped. Never stored, logged, put in an error or the audit log, or returned, neither the coordinates nor the distance |
| Work locations | names, coordinates and radii only for `locations.manage`. Everyone else learns only whether a position is needed (`locationRequired`) and whether theirs was accepted |

**Login by email or username.** `identifier` is trimmed and lower-cased by `LoginSchema`, then compared with both `email` and `username`. Usernames never contain "@" and emails always do, so at most one employee matches. Each attempt uses two counters, both per IP:

| Counter | Key | When it is full |
|---|---|---|
| Identifier | the normalised identifier, whether or not it matches an account | 429 with `Retry-After`, without checking the password |
| Account | the id of the matching active employee; shared by email and username | the attempt fails with `INVALID_CREDENTIALS` even if the password is right; run scrypt against the dummy hash instead of the real one |

Check the identifier counter first; an attempt it refuses does not touch the account counter. An account therefore gets at most 5 real password checks however the two names are mixed. A full account counter must not answer 429: five failures by email followed by a 429 on the first try by username would show that both names exist and belong together. As with every counter, an attempt counts as a failure from the start, so that parallel guesses cannot pass. Success clears the account counter and the identifier counters of the account's email and username.

---

## 2. Folder & Layer Structure

```
hris/
  docs/ARCHITECTURE.md
  docs/history/                one file per engineer
  shared/src/                  no package.json, tsconfig.json or node_modules in shared/
    index.ts                   re-exports everything below
    errors.ts  common.ts  dates.ts  permissions.ts  auth.ts  avatar.ts  employees.ts  departments.ts
    leave.ts  attendance.ts  holidays.ts  announcements.ts  calendar.ts  dashboard.ts  audit.ts
    settings.ts
    workLocations.ts
  server/
    package.json  package-lock.json  .npmrc  .gitignore
    tsconfig.json  tsconfig.build.json  vitest.config.ts
    scripts/link-shared.cjs    makes @app/shared resolvable for the built code (section 9.3)
    src/
      index.ts                 entry: config, store, bootstrap admin, listen
      seed.ts                  entry: demo data
      app.ts                   createApp(deps)
      config.ts                environment parsing
      routes/  controllers/  services/     one file per resource
      services/access.ts       viewer rules: who sees what (section 3)
      services/context.ts      service context, companyTimeZone() and today() (section 3)
      repositories/dataStore.ts            DataStore interface, Database types and schema
      repositories/memoryDataStore.ts  repositories/jsonFileDataStore.ts
      repositories/avatarStore.ts          AvatarStore interface, in-memory and file versions
      middleware/              requireAuth, requirePermission, requireJson, requestLogger, errorHandler
      utils/                   appError, asyncHandler, parseRequest, password, sessionToken, cookies
    tests/                     *.test.ts, plus helpers in tests/helpers/
    data/hris.json             created at runtime, git-ignored
    data/hris.json.avatars/    profile pictures, likewise
  client/
    package.json  package-lock.json  .npmrc  .gitignore
    index.html  tsconfig.json  vite.config.ts
    components.json  tailwind.config.cjs  postcss.config.cjs
    src/
      main.tsx  App.tsx  styles.css  labels.ts
      lib/utils.ts             cn()
      lib/avatarImage.ts       crops and resizes a chosen picture; the only file that uses a canvas
      lib/timeZones.ts         time zone list of the browser and its groups
      lib/geolocation.ts       asks the browser for the position; the only file that uses navigator.geolocation
      api/http.ts              request wrapper, ApiRequestError
      api/*.ts                 one file per resource, one function per endpoint
      auth/                    AuthProvider, useAuth, route guards
      hooks/                   useResource and feature hooks
      components/              layout and shared parts; components/ui/ for shadcn
      pages/                   one file per route
    tests/setup.ts  tests/*.test.ts(x)
```

**Ownership.** Backend changes only `server/`, frontend only `client/`. **Neither edits `shared/` or this document during parallel work**; report contract problems to the Tech Lead instead. Both deliver a working test runner and their own tests; QA adds or extends test files. History files: `docs/history/2026-12-29-hris-backend.md`, `docs/history/2026-12-29-hris-frontend.md` and `docs/history/2026-12-29-hris-qa.md`, each written only by its owner.

- `.npmrc` in both packages: `save-exact=true`
- `server/.gitignore`: `node_modules`, `dist`, `data`. `client/.gitignore`: `node_modules`, `dist`

### Backend layers

| Layer | Responsibility | Must not |
|---|---|---|
| `routes/` | map method and path to middleware and a controller | contain logic |
| `controllers/` | validate with `parseRequest`, call the service, set status, headers and cookies, wrap in `{ data }` | touch the store |
| `services/` | authorization on records, business rules, redaction, DTO mapping, audit entries | know about Express |
| `repositories/` | storage and atomic writes | know about HTTP or roles |

```ts
// utils/appError.ts: status from ERROR_STATUS[code], message from ERROR_MESSAGES[code] by default
class AppError extends Error {
  constructor(readonly code: ErrorCode, message?: string, readonly details?: ErrorDetail[])
}

// utils/parseRequest.ts: on failure throws VALIDATION_ERROR built with the shared helpers
function parseRequest<S extends z.ZodTypeAny>(
  schema: S, value: unknown, location: RequestLocation): z.output<S>;

// repositories/dataStore.ts
interface DataStore {
  read(): Readonly<Database>;                                      // callers must not modify it
  mutate<T>(change: (draft: Database) => T): Promise<T>;           // serialized and atomic
  readonly avatars: AvatarStore;
}

// repositories/avatarStore.ts: rules in section 3, "Profile pictures"
interface AvatarStore {
  read(version: string): Promise<Buffer | null>;                   // null when there is no such picture
  write(version: string, jpeg: Buffer): Promise<void>;             // complete and flushed, or rejects
  remove(version: string): Promise<void>;                          // a missing picture is not an error
}

// app.ts: does not listen
interface AppDependencies {
  store: DataStore;
  defaultTimeZone: string;              // used while the admin has set none (section 3)
  now?: () => Date;                     // default: () => new Date()
  scryptCost?: number;                  // default 32768; tests pass 1024
  sessionTtlMs?: number;                // default 12 hours
  cookieSecure?: boolean;               // default false
  logRequest?: (line: string) => void;  // default: no request logging
}
function createApp(deps: AppDependencies): express.Express;
```

- **Every change runs its checks inside `mutate`**, on the draft: that the actor still exists, is active and still has the right, then record rules, then conflicts. Checking before `mutate` alone lets two requests slip past each other, for example two admins deactivating each other.
- `change` is synchronous. Hash passwords before calling `mutate`. If it throws, nothing changes.
- The audit entry is added in the same `mutate` as the change it describes.
- `crypto.randomUUID` exists at runtime in Node 14.17+. If `@types/node@14.18.63` lacks its type, use `uuid@9.0.1` with `@types/uuid@9.0.8`, and report it.
- Use unprefixed built-in imports, for example `import { promises as fs } from 'fs'`.

### `createApp` order

1. `app.disable('x-powered-by')`, `app.disable('etag')`, `app.set('query parser', 'simple')`.
2. `requestLogger`, only if `logRequest` was given.
3. On `/api/v1`: set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Only a successful `GET /employees/:id/avatar` replaces the `Cache-Control` (section 5.2).
4. `app.options('*')` passes on `ROUTE_NOT_FOUND`. Without it Express answers OPTIONS itself with 200.
5. The resource routers.
6. `notFoundHandler`, then `errorHandler`, last.

Attach middleware **per route**, never with `router.use`, so that unknown paths give 404 and not 401. Each route's chain, which is also the order of checks:

| Step | Check | Failure |
|---|---|---|
| 1 | `requireAuth` (all but login and logout) | 401 `UNAUTHENTICATED` |
| 2 | temporary password replaced (all but `/auth/*`) | 403 `PASSWORD_CHANGE_REQUIRED` |
| 3 | `requirePermission(p)`, where section 5 names one | 403 `FORBIDDEN` |
| 4 | `requireJson`, then `express.json({ limit: '100kb' })`, for POST, PUT, PATCH | 415, 400 `INVALID_JSON`, 413 |
| 5 | `:id`, then query or body | 400 `VALIDATION_ERROR` |
| 6 | the record exists and the viewer may know about it | 404 |
| 7 | the viewer may do this to this record | 403 |
| 8 | references, then conflicts | 404, 409 |

`requireJson` looks at the `Content-Type` header itself and fails with 415 when its media type is missing or not `application/json`. Do not use `req.is`, which returns `null` for requests without a body. An empty body with the right header is validated as `{}`.

`requestLogger` writes `<method> <path> <status> <duration>ms` on `finish`, for example `GET /api/v1/employees 200 3.2ms`. The path is `req.originalUrl` up to the first `?`. Never log the query, headers or body. Measure with `process.hrtime.bigint()`, one decimal.

`errorHandler` treats the error as `unknown` and narrows it with type guards: `AppError`; `type === 'entity.parse.failed'` gives `INVALID_JSON`; `type === 'entity.too.large'` gives `PAYLOAD_TOO_LARGE`; status 415 gives `UNSUPPORTED_MEDIA_TYPE`; any other status 400 to 499 gives `BAD_REQUEST`; anything else is logged and gives `INTERNAL_ERROR`. If `res.headersSent`, call `next(err)` instead.

---

## 3. Data Models & Database Schema

### Stored records

All ids are UUID v4, set by the server. Text limits are in the shared input schemas. Response-only fields (names, `canManage`, `isStale` and so on) are computed, never stored.

| Collection | Fields |
|---|---|
| `employees` | `id, name, email` (lower case, unique)`, username` (lower case, unique)`, passwordHash, mustChangePassword, role, status, position, departmentId?, managerId?, hireDate, phone, avatarVersion?, createdAt, updatedAt` |
| `sessions` | `tokenHash, employeeId, createdAt, expiresAt` |
| `departments` | `id, name` (unique, ignoring case)`, positions` (`string[]`, sorted and unique, both ignoring case) |
| `leaveRequests` | `id, employeeId, type, startDate, endDate, dayPart, days, reason, status, decidedById?, decidedAt?, decisionNote, createdAt, updatedAt` |
| `leaveAdjustments` | `id, employeeId, year, type, days, reason, byId, at` |
| `attendance` | `id, employeeId, workDate, timeIn, timeOut?, correction?` where `correction` is `{ byId, at, reason }` |
| `holidays` | `id, date` (unique)`, name` |
| `workLocations` | `id, name` (unique, ignoring case)`, latitude, longitude, radiusMeters` |
| `announcements` | `id, title, body, audience, startDate?, endDate?, authorId, createdAt, updatedAt` |
| `auditLog` | `id, at, actorId, actorName, action, targetId, summary` |
| `settings` (one object, not a list) | `companyTimeZone?` |

`?` marks a nullable field; it is stored as `null`, never left out. An employee is also the login account. Employees are never deleted, only deactivated, so references by id stay valid. `employees.position` is the text itself, not a reference; "Department positions" below ties it to the department.

### Permission matrix

Defined once in `shared/src/permissions.ts`. The server enforces it; the client only uses it to hide what would fail. Rows without a permission name are rules, implemented in the shared helper or section named.

| Permission or rule | employee | manager | hr | admin |
|---|---|---|---|---|
| Own profile and picture, leave, attendance; departments; holidays | yes | yes | yes | yes |
| Active directory (basic) with pictures, `canSeeEmployee` below | own department, own manager, and every hr and admin | yes | yes | yes |
| `team.view`: full records of **direct reports** | | yes | yes | yes |
| `company.view`: full records of everyone | | | yes | yes |
| `leave.decideTeam`: decide for direct reports | | yes | yes | yes |
| `leave.decideAll`: decide and cancel for anyone but yourself | | | yes | yes |
| `leave.adjustBalances`, `attendance.correct`: anyone but yourself | | | yes | yes |
| `announcements.manageDepartment`: own department only (`canUseAudience`) | | yes | yes | yes |
| `announcements.manageAll`: any audience | | | yes | yes |
| `employees.manage`: hr, manager and employee accounts (`canManageRole`) | | | yes | yes |
| `employees.manageAdmins`: admin accounts, granting admin | | | | yes |
| `departments.manage` (names and positions), `holidays.manage` | | | yes | yes |
| `locations.manage`: see and change work locations | | | yes | yes |
| `audit.view` | | | | yes |
| `settings.manage`: read and change the company time zone setting | | | | yes |
| Calendar scopes (`calendarScopesFor`) | mine, team | mine, team | all | all |
| Leave and attendance scopes (`recordScopesFor`) | mine | mine, team | all | all |

**Direct report** means `employee.managerId === viewer.id`. It is not transitive.

### Visibility rules: `services/access.ts`

Implement these once and use them in every service.

- `canSeeEmployee(viewer, employee)`: whether the person exists for the viewer at all. The first rule that applies decides:
  1. Yourself: visible, whatever your status.
  2. A deactivated employee: visible only with `employees.manage`.
  3. A viewer with `team.view` (manager, hr, admin): sees every active employee.
  4. Any other viewer (employee): sees an active employee only if one of these holds:
     - same non-null department, which includes a manager in it who is not the viewer's own. Two people without a department are not colleagues.
     - the viewer's own manager, `employee.id === viewer.managerId`, in any department or none. Not transitive: the manager's manager gets no special treatment.
     - `can(employee.role, 'company.view')` (hr, admin), in any department or none.
- `canSeeFull(viewer, employee)`: it is yourself, or you have `company.view`, or you have `team.view` and it is your direct report.
- **Hidden means 404.** If the viewer cannot see a leave request in full, every endpoint for it returns `LEAVE_REQUEST_NOT_FOUND`, the same as an unknown id. If they can see it but may not act on it, 403.
- The same holds for employees. `findVisibleEmployee` and `EmployeeService.list` both use `canSeeEmployee`: a hidden person is missing from the list and gives `EMPLOYEE_NOT_FOUND` by id, the same as an unknown id. So the balance of a hidden person is 404, and that of a visible colleague without `canSeeFull` is 403.
- A **profile picture** is visible to whoever gets the person from `GET /employees/:id`, basic or full. Use the same `findVisibleEmployee`.

### Account rules

| Rule | Error |
|---|---|
| `canManageRole(actor.role, target.role)` for edit, deactivate, reactivate, reset | 403 `FORBIDDEN` |
| `canManageRole(actor.role, newRole)` when creating or changing a role | 403 `FORBIDDEN` |
| Changing your own role to a different one, deactivating, or resetting your own password | 403 `SELF_ACTION_FORBIDDEN` |
| Removing the last active admin (kept as a safeguard behind the rule above) | 409 `LAST_ADMIN` |
| Email already used, by an active or inactive employee | 409 `EMAIL_TAKEN` |
| Username already used, by an active or inactive employee | 409 `USERNAME_TAKEN` |
| Unknown `departmentId` | 404 `DEPARTMENT_NOT_FOUND` |
| Changing `position` while the person has no department | 409 `DEPARTMENT_REQUIRED` |
| The position is not one of the department's ("Department positions" below) | 409 `INVALID_POSITION` |
| `managerId` unknown, inactive, or `canHaveReports(role)` is false; or against the department's managers ("Automatic manager" below) | 409 `INVALID_MANAGER` |
| `managerId` is the employee, or somewhere below them | 409 `REPORTING_CYCLE` |
| Deactivating, or changing the role to employee, while having **active** direct reports that the same change does not move to another manager | 409 `HAS_DIRECT_REPORTS` |

Check them in this order; "Automatic manager" has the exact steps from `INVALID_MANAGER` on. On PATCH, a field sent with its stored value counts as not changed. Self-rules come before `canManageRole`.

- **Username** (`UsernameSchema`): 2 to 30 characters, letters, digits, `.`, `_` and `-`, starting with a letter or digit; trimmed and lower-cased. Set by hr or admin on create and changed by them on PATCH, including on their own record. It is a login identifier, so it is returned only in `FullEmployee`, never in `BasicEmployee`. Changing it keeps the person's sessions.
- **Deactivating** deletes the person's sessions and cancels their pending leave. An open attendance entry stays for HR to correct. Deactivating twice, or reactivating an active person, returns 200 and changes nothing. The manager of a reactivated person is settled as described in "Automatic manager".
- **Resetting a password** sets `mustChangePassword`, deletes the person's sessions and clears their change-password throttle. New accounts also start with `mustChangePassword: true`.
- **Changing your own password** clears `mustChangePassword` and deletes your other sessions, keeping the current one.

### Department positions

- `PositionsSchema`: at most `MAX_DEPARTMENT_POSITIONS` (50) entries, each trimmed, 1 to `NAME_MAX_LENGTH` characters, unique ignoring case (`toLowerCase`). The server stores and returns them sorted ignoring case, whatever order was sent. An empty list is allowed.
- **On an employee:** on create, and on a PATCH that changes `position` or `departmentId`, the resulting position must equal one of the resulting department's positions exactly, including letter case. Changing only the department therefore fails if the new one lacks the current position. Applies to every role.
- **Older records** can have a position outside the list, or no department (such as the bootstrap admin). A PATCH that changes neither field is accepted, and so is a reactivation. `departmentId: null` is never accepted in a request, so nobody can be moved out of every department.
- **Removing a position** in a department PUT that any employee of that department holds, active or not, gives `POSITION_IN_USE`. Positions are compared exactly, so a new spelling is a removal and an addition, and a change of letter case alone is refused as well while someone holds it. To rename a position in use: add the new one, move the people, remove the old one.

### Automatic manager

A person with the role `employee` is managed by their department. **Department managers** are the active people with role `manager` in that department, other than the person. `managerRule(person, people)` in `shared/src/employees.ts` is the only place that decides this; the server and the form both use it.

| Department managers | `managerRule` | `managerId` |
|---|---|---|
| exactly one | `fixed` | always that person, not editable |
| several | `choice` | one of them, chosen by the user; `null` is refused |
| none, or no department | `free` | anyone active with `canHaveReports`, or `null` |

For the roles manager, hr and admin the rule is always `free`. Otherwise two managers of one department would have to report to each other. hr and admin people of a department are not department managers.

**The person being changed.** Compute the rule from the draft after the change:

| Rule | POST | PATCH |
|---|---|---|
| `fixed` | `managerId` must be that person, else `INVALID_MANAGER`; `null` too | sent and different, `null` included: `INVALID_MANAGER`. Omitted: the server sets it, also when the PATCH is about something else |
| `choice` | must be one of them, else `INVALID_MANAGER` | if `managerId`, `departmentId` or `role` changes, the resulting `managerId` must be one of them, else `INVALID_MANAGER`. Otherwise the stored value stays, even one outside the set: it is replaced only when someone next edits the person in the form, which requires a choice (section 6) |
| `free` | validated as in the account rules; `null` allowed | validated only when `managerId` changes; `null` allowed |

A conflicting value is refused rather than overridden, so that the user never sees a manager other than the one confirmed.

**Reactivating.** `fixed`: that person. Otherwise the stored manager if still active with `canHaveReports`, also one outside a `choice`; else `null`.

**Everyone else.** When a change adds someone to or removes someone from a department's managers, that department is affected; moving a manager affects both the old and the new one. The change can be a create, a new role or department, a deactivation or a reactivation. For each affected department with **exactly one** manager left, every active `employee` in it whose `managerId` differs is pointed to that manager in the same `mutate`, with a new `updatedAt` and an audit entry (section 5.8). With several or none left, stored managers stay as they are. Inactive people are skipped and settled on reactivation. This is a consequence of the change, so it needs no permission beyond the change's own.

**Order**, inside one `mutate`; an error at any step discards all of it:

1. The account rules up to and including `INVALID_POSITION`.
2. Apply the change to the person.
3. Settle their manager by the tables above: `INVALID_MANAGER`, and for `free` also `REPORTING_CYCLE`.
4. Point the employees of the affected departments to their only manager.
5. When deactivating or changing the role to employee: `HAS_DIRECT_REPORTS` if anyone active still reports to the person.
6. For `fixed` and `choice`: `REPORTING_CYCLE`.

- Step 5 comes after step 4 so that a manager can be replaced: once a second manager is in the department, the first can be deactivated or demoted at once, and their employees follow the one who stays. Reports with another role, or in another department, still block it. Without a successor it is refused; HR adds or promotes one first, or moves the manager to another department, which makes the employees' managers `free`.
- A manager who moves to another department keeps the old reports if no other manager is left there. This is not an error.
- An automatic manager cannot close a loop: everyone in the chain above an active manager is active and has `canHaveReports`, and after step 5 the role `employee` has no active reports. Step 6 only guards against data edited by hand; in step 4 and in the version 4 upgrade such a person is skipped and keeps the stored manager.
- `managerId` decides who sees a full record and who approves leave, so both move with it, also for pending requests.

### Leave rules

- **Days** are counted with `countLeaveDays`: Monday to Friday, without holidays; half days count 0.5.
- **Balance** per employee, type and year is computed, never stored: `entitled` (`YEARLY_ENTITLEMENT`) + `adjusted` (sum of adjustments) - `used` (approved days) - `pending` (pending days) = `available`. Pending requests therefore reserve days. `unpaid` has no balance. A request belongs to the year of its dates, and cannot span two years.
- **Filing** checks, in order: start at least today - `MAX_BACKDATE_DAYS` and year at most next year, else `LEAVE_DATE_NOT_ALLOWED`; days above 0, else `NO_WORKING_DAYS`; no `leaveConflicts` with your pending or approved requests, else `LEAVE_OVERLAP`; `days <= available`, else `INSUFFICIENT_BALANCE`.
- **Deciding** needs, in order: visible, not your own (`SELF_ACTION_FORBIDDEN`), allowed (`FORBIDDEN`), pending (`LEAVE_ALREADY_DECIDED`). Approving recounts `days` with the current holidays, which may give `NO_WORKING_DAYS` or, if the count grew, `INSUFFICIENT_BALANCE`; the request then stays pending. After approval `days` never changes.
- **Cancelling** your own: while pending, or approved with a start date after today. Someone else's: with `leave.decideAll`, while pending or approved, at any time. A manager cancelling a report's request gets 403. Any other state gives `LEAVE_NOT_CANCELLABLE`. The days return to the balance. The decision fields are kept.
- `canDecide` and `canCancel` in responses follow exactly these rules.
- **Adjusting** your own balance gives `SELF_ACTION_FORBIDDEN`. A reduction that would make `available` negative gives `INSUFFICIENT_BALANCE`.

### Attendance rules

- Time in and time out use the server's clock only; neither accepts a time.
- `workDate` is the company-zone date of `timeIn` when the time in is recorded or corrected; a later change of the zone leaves it alone. A shift past midnight stays one entry on the day it began.
- Several entries per day are allowed. An entry open for more than `STALE_AFTER_HOURS` is **stale**.

| Situation | Time in | Time out |
|---|---|---|
| Nothing open | new entry | 409 `NOT_TIMED_IN` |
| Open entry, not stale | 409 `ALREADY_TIMED_IN` | closes it |
| Only stale entries open | new entry; the stale one stays for HR | 409 `ATTENDANCE_ENTRY_STALE` |

- `state`: `working` if there is a non-stale open entry; else `finished` if a closed entry has `workDate` today; else `not_started`.
- **Corrections** (hr, admin; never your own, `SELF_ACTION_FORBIDDEN`): `timeOut` after `timeIn`, at most `MAX_ENTRY_HOURS` apart, and nothing in the future, else `ATTENDANCE_TIME_INVALID`. No overlap with the person's other entries, else `ATTENDANCE_OVERLAP`; treat an open entry as ending now, or at its own `timeIn` if stale. Touching ends do not overlap. A new `timeIn` recomputes `workDate`. Only the latest correction is kept on the entry; the audit log has them all.

### Work locations

A work location is a circle: a point and a radius of `MIN_LOCATION_RADIUS_METERS` (50) to `MAX_LOCATION_RADIUS_METERS` (5000) meters. All of them apply to the whole company, and being inside any one is enough.

- **The check applies** to time in and time out, for every role including hr and admin, as soon as one work location exists. `locationRequired` in `AttendanceToday` says so; it does not depend on `state`. With none, people time in and out from anywhere, so an upgrade locks nobody out, and a position sent anyway is validated by the schema and otherwise ignored.
- **Corrections** (POST and PATCH `/attendance`) are never checked. They are also the way out for someone who cannot get a position.
- **The server decides**, inside the same `mutate` as the change and from the draft's work locations. Order, stopping at the first failure:

| Step | Check | Error |
|---|---|---|
| 1 | the situations in the table of "Attendance rules" | `ALREADY_TIMED_IN`, `NOT_TIMED_IN`, `ATTENDANCE_ENTRY_STALE` |
| 2 | no work location exists | none: accepted, skip the rest |
| 3 | `position` is present | 409 `LOCATION_REQUIRED` |
| 4 | `accuracyMeters <= MAX_POSITION_ACCURACY_METERS` (200) | 409 `LOCATION_INACCURATE` |
| 5 | `isInsideWorkLocation(position, workLocations)` | 409 `OUTSIDE_WORK_LOCATION` |

- **Inside** means `distanceMeters <= radiusMeters`, the great-circle distance between the points. The accuracy does not extend the radius, so managers should choose a radius that allows for some inaccuracy; 100 m or more is sensible.
- A failed check changes nothing and writes no audit entry. The errors have their fixed messages, without a location name, coordinates or a distance.
- Adding the first work location, or changing or deleting any, applies from the next time in or time out. Somebody already timed in then needs to be inside to time out.

**Limits.** The position comes from the browser and can be faked, with developer tools or an app that simulates a location, so the check deters rather than proves. Someone who sends made-up positions can also find out roughly where an area is. Browsers give a position only over HTTPS or on `localhost` (section 10), and computers without GPS or Wi-Fi are often too inaccurate.

### Company time zone

The effective zone is the first of these: the stored `settings.companyTimeZone`, `COMPANY_TIMEZONE`, the server's own zone. The last two make up the **server default**, computed once by `config.ts`. The admin's choice therefore wins over the environment variable.

One helper in `services/context.ts` computes it, and nothing else reads `settings.companyTimeZone` except the settings service and the warning at start:

```ts
function companyTimeZone(db: Readonly<Database>, defaultTimeZone: string): string;
function today(ctx: ServiceContext, db: Readonly<Database>): string;   // now takes the database
```

- **Never keep the result.** Compute it per request from `store.read()`, and inside `mutate` from the draft, so that a change applies at once without a restart.
- `companyTimeZone` is renamed to `defaultTimeZone` in `Config`, `AppDependencies`, `ServiceContext` and the options of `bootstrapAdmin` and `seedDatabase`, so that the compiler finds every old use:

| Place | Change |
|---|---|
| `attendanceService.ts`: today, time in, time out, create, correct | effective zone; the `workDate` of a time in and the returned `AttendanceToday` use the same one |
| `dashboardService.ts` | `today(ctx, db)` and the effective zone for `attendance` |
| `leaveService.ts`: list, get, file, decide, cancel, balances | `today(ctx, db)`: the filing limits, `canCancel`, cancelling, and the default year |
| `authService.ts` (login, `/auth/me`, profile), `avatarService.ts` (upload, remove) | `companyTimeZone` and `today` of `CurrentUser` |
| `bootstrapService.ts` | `hireDate`, from the draft |
| `seedService.ts` | only the rename: the seed replaces the settings too, with `null`, so its dates use the default |
| `index.ts`, `app.ts` | pass `defaultTimeZone` |

The calendar endpoint does not use today. The client's calendar takes it from `CurrentUser`.

**An unknown stored zone**, from a file that was edited by hand or moved to a machine with older zone data, is not an invalid file. If `isValidTimeZone` refuses the name, the helper returns the server default, and the stored value stays until an admin changes it. `index.ts` warns once at start, before the bootstrap: `Warning: this server does not know the company time zone "<name>" set in Settings. Using <default> instead.` A refused file would lock out the only people who can correct the setting. A value that is neither a string nor `null` is an invalid file, as usual.

**What a change does:**

- Timestamps are UTC and stay as they are; every screen shows them in the new zone. Leave, holiday and announcement dates have no zone and stay as well.
- Today can move by a day, and with it the filing and cancelling limits, the current year, the dashboard and the highlighted calendar day.
- The stored `workDate` of existing attendance entries stays, so it can differ from the date of `timeIn` in the new zone. An entry counts for "today" when its stored `workDate` equals the new today: an entry from just before the change can be missing from today's list and total, or one of the day before can appear there. The history still lists every entry under its `workDate`. If that is later than the new today, it is beyond the default "To" until that day comes.
- An open entry stays open and can be timed out, because neither `working` nor stale depends on a date. It keeps its `workDate`.
- Correcting the time in recomputes `workDate` in the new zone, as always. Correcting only the time out does not.

### Calendar rules

First select people by scope, then redact each request for the viewer. The same rules feed `outToday` on the dashboard.

| Scope | People whose leave is considered | Announcements |
|---|---|---|
| `mine` | the viewer | addressed to or written by the viewer |
| `team` | the viewer, own department, direct reports | same |
| `company` (hr, admin) | everyone | all |

| Leave request of | Returned as |
|---|---|
| anyone with `canSeeFull` (yourself, direct reports, or everybody for hr and admin) | `kind: "leave"` if pending or approved |
| any other colleague | `kind: "absence"` if approved, otherwise **nothing** |

- Rejected and cancelled requests never appear, nor does leave of deactivated employees.
- `absence` has no type, reason, status or request id. **Redaction happens on the server**; the client never receives the hidden data.
- With no department, `team` is the viewer plus direct reports. Two people without a department are not colleagues.
- Only dated announcements appear. All holidays in range appear, in every scope.
- Items overlap the range; their own dates are not clipped. Order: `startDate`, then kind (holiday, announcement, leave, absence), then name or title, then id. Compare with `<` and `>`.

### Announcement rules

- **Visible** when `isAddressedTo(audience, viewer)`, or the viewer wrote it, or has `announcements.manageAll`. Otherwise 404.
- **`canManage`**: `announcements.manageAll`, or `announcements.manageDepartment` and written by the viewer and `canUseAudience(viewer, audience)`.
- Creating or updating to an audience that fails `canUseAudience` gives 403. Unknown department ids give `DEPARTMENT_NOT_FOUND`.

### Persistence: one JSON file

Profile pictures are the one exception; they are separate files, described below.

```json
{ "version": 6, "settings": { "companyTimeZone": null }, "employees": [], "sessions": [], "departments": [], "leaveRequests": [], "leaveAdjustments": [], "attendance": [], "holidays": [], "workLocations": [], "announcements": [], "auditLog": [] }
```

`JsonFileDataStore` is used by the running server, `MemoryDataStore` by API tests. Both serialize `mutate`.

- `JsonFileDataStore.open(filePath)` creates the parent directory if needed. A missing file means an empty database, first written on the first change.
- Validate existing content with a server-local Zod schema. If the file is unreadable or invalid, `open` rejects, `index.ts` logs the path and reason and exits with code 1, and **the file is left untouched**.
- Reads come from memory. Changes run one at a time through a promise queue.
- Each change runs on a deep copy (`JSON.parse(JSON.stringify(state))`), writes it to `<file>.tmp`, flushes it with `FileHandle.sync()`, closes it, and renames it over `<file>`. Only then does the in-memory state change.
- If the change throws or writing fails, memory stays as it was, the caller gets the error, and the queue continues.
- On Windows a rename can fail briefly while another process holds the file. On `EPERM`, `EACCES` or `EBUSY`, retry up to 5 times, waiting 20 ms, 40 ms, 60 ms and so on.
- A service that finds nothing to change should not call `mutate`.
- The audit log keeps the newest 10,000 entries. Only one server process may use a data file.

**Upgrade from older versions.** Version 2 added `username` to `employees`, validated with `UsernameSchema`. Version 3 added `avatarVersion`, validated with `IdSchema.nullable()`. Version 4 adds `positions` to `departments`, validated as an array of strings. Version 5 adds `settings`, validated as a strict object with `companyTimeZone: z.string().nullable()`; the name itself is not checked ("Company time zone" above). Version 6 adds the collection `workLocations`, whose numbers are validated with `LatitudeSchema`, `LongitudeSchema` and `LocationRadiusSchema`. In `open`, after parsing the JSON:

| `version` | Validate with | Then |
|---|---|---|
| 1 | the version 2 schema with `version: 1` and employees without `username` | add the usernames, set `version` to 2 and continue as version 2 |
| 2 | the version 3 schema with `version: 2` and employees without `avatarVersion` | add `avatarVersion: null` to every employee, set `version` to 3 and continue as version 3 |
| 3 | the version 4 schema with `version: 3` and departments without `positions` | add the positions and apply the automatic manager, as below; set `version` to 4 and continue as version 4 |
| 4 | the version 5 schema with `version: 4` and without `settings` | add `settings: { companyTimeZone: null }`, set `version` to 5 and continue as version 5 |
| 5 | the current schema with `version: 5` and without `workLocations` | add `workLocations: []`, set `version` to 6 and validate with the current schema |
| anything else | the current schema, which accepts only `version` 6 | |

Everything else in the file is kept as it is. A failure in any case is an invalid file, as above. `open` itself never writes: the upgraded data is saved by the first change, such as the first login. Until then every start derives the same data from the same file. A server older than this version refuses a version 6 file.

For version 1, derive the usernames in the order of the `employees` array, inactive ones included:

1. Take the part of the email before the "@", in lower case. Replace each run of characters outside `a-z`, `0-9`, `.`, `_` and `-` with one `-`, then remove leading `.`, `_` and `-`.
2. If fewer than 2 characters remain, put `user` in front. Cut to 30 characters.
3. If an earlier employee has that username, append 2, 3 and so on until it is free, first cutting the base so that the result has at most 30 characters.

| Emails, in file order | Usernames |
|---|---|
| `ben@example.com`, `ben@example.org` | `ben`, `ben2` |
| `o'brien+hr@example.com` | `o-brien-hr` |
| `al@example.com`, `a@example.com` | `al`, `usera` |

For version 3, in the order of the `employees` array:

1. Each department gets the distinct non-empty positions of its employees, active or not, sorted ignoring case. If spellings differ only by letter case, keep the first and give the other employees that spelling. A department without employees gets an empty list. There is no upper limit here: a department with more than 50 opens, and its next PUT must bring it down to 50.
2. Then every active person for whom `managerRule` is `fixed` gets that manager, except where it would close a loop. All others keep theirs, also one outside a `choice`.

Neither step changes `updatedAt` or writes an audit entry, because `open` has no actor and must give the same result every time.

### Profile pictures: `store.avatars`

The JSON file is copied and rewritten on every change, so it holds only `avatarVersion`, a new `crypto.randomUUID()` for each accepted picture. The JPEG is a file of its own and is never modified: changing a picture writes a new file under a new version.

- `JsonFileDataStore` keeps them in the directory `<DATA_FILE>.avatars`, for example `data/hris.json.avatars/<avatarVersion>.jpg`. The name depends on the data file so that two data files in one directory never share pictures. The directory is created by the first `write`. No part of a path comes from a request.
- `MemoryDataStore` keeps them in a `Map<string, Buffer>`.
- `write` uses the routine of the data file: `<name>.tmp` with mode `0o600`, `sync`, close, rename with the same retries. If it fails, it removes the temporary file and rejects.

| Step | Upload (PUT) | Removal (DELETE) |
|---|---|---|
| 1 | validate the body, decode, check the JPEG bytes | if the viewer has no picture, return `CurrentUser` and stop: no `mutate`, no audit entry |
| 2 | `avatars.write(newVersion, jpeg)` | - |
| 3 | `mutate`: `requireViewer`, remember the old version, set `avatarVersion` and `updatedAt`, add the audit entry | the same, setting `null` |
| 4 | if step 3 failed: `avatars.remove(newVersion)` and pass on the error of step 3 | - |
| 5 | `avatars.remove(oldVersion)`, if there was one | same |

The remembered version comes from the draft, so two uploads at once each remove the picture they replaced. A failure of `remove` in step 4 or 5 is logged with `console.error` and never changes the response. The data file therefore never names a picture that was not completely written; a crash can only leave an unused file behind.

**Cleanup of unused files.** `index.ts` calls `JsonFileDataStore.removeUnusedAvatars(now = new Date())` once, after `open` and before listening. It deletes files in the directory that match `<uuid>.jpg` or `<uuid>.jpg.tmp`, are not the `avatarVersion` of any employee (a `.tmp` never is), and were last modified more than one hour before `now`. The age keeps a second server started by mistake away from uploads in progress. It never touches other names, does nothing if the directory is missing or the database has no employees, and a failure is logged as a warning without stopping the start.

A picture file that is missing, for example after restoring only the data file, gives 404 `AVATAR_NOT_FOUND`, and the person keeps their initials. A backup must include the directory.

---

## 4. Shared TypeScript Interfaces & Zod Schemas

The code is in `shared/src/`. Types are inferred from the schemas and share their name without `Schema`; request bodies end in `DTO` or `Input`. All object schemas are strict: unknown keys are rejected in requests and responses.

| File | Schemas | Helpers and constants |
|---|---|---|
| `errors.ts` | `ApiErrorSchema`, `ErrorDetailSchema`, `ErrorCodeSchema` | `ERROR_STATUS`, `ERROR_MESSAGES`, `toErrorDetails`, `formatValidationMessage`, type `RequestLocation` |
| `common.ts` | `IdSchema`, `IdParamsSchema`, `EmptyObjectSchema`, `YearSchema`, `YearQuerySchema` | `envelope(schema)`, `requiredText`, length limits |
| `dates.ts` | `IsoDateSchema`, `IsoDateTimeSchema` | `addDays`, `eachDate`, `inclusiveDays`, `dayOfWeek`, `isWorkingDay`, `rangesOverlap`, `dateInTimeZone`, `timeInTimeZone`, `zonedDateTimeToIso`, `isValidTimeZone`, `isRealDate`, `checkDateRange`, `MAX_RANGE_DAYS` |
| `permissions.ts` | `RoleSchema`, `PermissionSchema`, `ScopeSchema` | `ROLE_PERMISSIONS`, `can`, `canManageRole`, `assignableRoles`, `canHaveReports`, `recordScopesFor`, `calendarScopesFor`, `defaultCalendarScope` |
| `auth.ts` | `LoginSchema`, `ChangePasswordSchema`, `CurrentUserSchema` | |
| `avatar.ts` | `UpdateAvatarSchema`, `AvatarQuerySchema` | `AVATAR_SIZE`, `AVATAR_MEDIA_TYPE`, `AVATAR_MAX_BYTES`, `AVATAR_MAX_BASE64_LENGTH`, `AVATAR_SOURCE_TYPES`, `AVATAR_SOURCE_MAX_BYTES` |
| `employees.ts` | `BasicEmployeeSchema`, `FullEmployeeSchema`, `EmployeeSchema` (union on `access`), `EmployeeStatusSchema`, `CreateEmployeeSchema`, `UpdateEmployeeSchema`, `ResetPasswordSchema`, `UpdateProfileSchema`, `EmployeeListQuerySchema`, `EmailSchema`, `UsernameSchema`, `PasswordSchema`, `PhoneSchema` | `managerRule`, types `ManagerRule` and `ManagerCandidate`, password and username length limits |
| `departments.ts` | `DepartmentSchema`, `DepartmentInputSchema`, `PositionSchema`, `PositionsSchema` | `MAX_DEPARTMENT_POSITIONS` |
| `leave.ts` | `LeaveRequestSchema`, `CreateLeaveRequestSchema`, `DecideLeaveRequestSchema`, `LeaveListQuerySchema`, `LeaveBalanceSchema`, `LeaveBalanceSummarySchema`, `LeaveBalanceQuerySchema`, `AdjustLeaveBalanceSchema`, `LeaveTypeSchema`, `BalanceLeaveTypeSchema`, `LeaveStatusSchema`, `DayPartSchema` | `YEARLY_ENTITLEMENT`, `MAX_BACKDATE_DAYS`, `hasBalance`, `countLeaveDays`, `leaveConflicts` |
| `attendance.ts` | `AttendanceEntrySchema`, `AttendanceTodaySchema`, `AttendanceStateSchema`, `AttendanceListQuerySchema`, `CreateAttendanceEntrySchema`, `CorrectAttendanceEntrySchema`, `TimeClockSchema` (type `TimeClockDTO`) | `STALE_AFTER_HOURS`, `MAX_ENTRY_HOURS` |
| `workLocations.ts` | `WorkLocationSchema`, `WorkLocationInputSchema`, `GeoPositionSchema`, `LatitudeSchema`, `LongitudeSchema`, `LocationRadiusSchema` | `distanceMeters`, `isInsideWorkLocation`, type `Coordinates`, `MIN_LOCATION_RADIUS_METERS`, `MAX_LOCATION_RADIUS_METERS`, `MAX_POSITION_ACCURACY_METERS` |
| `holidays.ts` | `HolidaySchema`, `HolidayInputSchema`, `HolidayListQuerySchema` | |
| `announcements.ts` | `AnnouncementSchema`, `AnnouncementInputSchema`, `AudienceSchema` | `isAddressedTo`, `canUseAudience` |
| `calendar.ts` | `CalendarSchema`, `CalendarItemSchema` (union on `kind`) and its four members, `CalendarQuerySchema` | |
| `dashboard.ts` | `DashboardSchema`, `OutTodaySchema`, `HeadcountSchema` | |
| `audit.ts` | `AuditEntrySchema`, `AuditPageSchema`, `AuditListQuerySchema`, `AuditActionSchema` | `AUDIT_PAGE_SIZE` |
| `settings.ts` | `SettingsSchema`, `UpdateSettingsSchema`, `TimeZoneSchema` | `TIME_ZONE_MAX_LENGTH` |

```ts
interface ManagerCandidate { id: string; role: Role; status: EmployeeStatus; departmentId: string | null }
type ManagerRule =
  | { kind: 'free' }
  | { kind: 'fixed'; managerId: string }
  | { kind: 'choice'; managerIds: string[] };

function managerRule(
  person: { id: string | null; role: Role; departmentId: string | null },   // id null: not created yet
  people: readonly ManagerCandidate[],                                      // the whole company
): ManagerRule;
```

The server passes `EmployeeRecord`s and the client `FullEmployee`s; both have the needed fields.

`PositionSchema` is a job title; a place on the map is a `GeoPositionSchema`.

Do not redeclare any of these in `client/` or `server/`.

---

## 5. REST API Contracts

Paths below are relative to `/api/v1`. Rules for all endpoints:

- Successful bodies are `{ "data": ... }`, except 204 (no body), the audit log and `GET /employees/:id/avatar` (image bytes). All responses carry `Cache-Control: no-store`, except a successful one of that same endpoint (section 5.2).
- Every endpoint needs a session except login and logout. The **Permission** column is checked before the body (section 2, order of checks); "-" means any signed-in user.
- Beyond the errors listed, any endpoint can return 401, 403 `PASSWORD_CHANGE_REQUIRED`, 400, 413, 415 and 500 as described in sections 1 and 2.
- Unknown body keys are rejected. Endpoints with a query schema also reject unknown, empty, repeated and invalid parameters; the others ignore the query string.
- `{}` as body means exactly that (`EmptyObjectSchema`).
- An unsupported method on a known path, including OPTIONS, returns 404 `ROUTE_NOT_FOUND`; there is no 405. HEAD follows GET.
- POST that creates a record returns 201 without a `Location` header.
- Names and titles sort ignoring case (compare lower-cased values with `<` and `>`), and every order ends with `id` ascending.

### 5.1 Auth and profile

| Method and path | Body | Success | Errors |
|---|---|---|---|
| POST `/auth/login` | `LoginSchema` | 200 `CurrentUser`, sets the cookie | 401 `INVALID_CREDENTIALS`, 429 |
| POST `/auth/logout` | `{}` | 204, always, also without a session; clears the cookie | |
| GET `/auth/me` | | 200 `CurrentUser` | |
| POST `/auth/change-password` | `ChangePasswordSchema` | 204 | 400 `INVALID_CURRENT_PASSWORD`, 429 |
| PATCH `/profile` | `UpdateProfileSchema` | 200 `CurrentUser` | |
| PUT `/profile/avatar` | `UpdateAvatarSchema` | 200 `CurrentUser` with the new `avatarVersion` | 400 `INVALID_IMAGE` |
| DELETE `/profile/avatar` | | 200 `CurrentUser` with `avatarVersion: null`, also when there was no picture | |

**Uploading a picture.** The body is `{ "image": "/9j/4AAQSkZJRg..." }`: a JPEG as plain base64, standard alphabet, padded, without a `data:` prefix or line breaks. `AVATAR_MAX_BYTES` is 73,728 bytes, which is 98,304 base64 characters, so the largest valid body fits the 100 kB (102,400 byte) limit. Checks, in order:

| Problem | Error |
|---|---|
| body over 100 kB | 413 `PAYLOAD_TOO_LARGE` |
| `image` missing, empty, not strict base64, or more than `AVATAR_MAX_BASE64_LENGTH` characters | 400 `VALIDATION_ERROR`, field `image` |
| the decoded bytes do not start with `FF D8 FF`, or do not end with `FF D9` (cut off) | 400 `INVALID_IMAGE` |

The server does not decode the picture, so it does not check its dimensions; the client always sends 256 by 256 and displays every picture in a box of fixed size. The type is decided by the bytes alone. Storage and order of steps: section 3, "Profile pictures".

Login always starts a new session and never reuses a token sent by the client. If a valid session cookie came along, that session is deleted.

Login body, where `identifier` is an email address or a username, ignoring case. Its format is not checked, so a malformed email gives 401 and not 400:

```json
{ "identifier": "employee", "password": "DemoPass123!" }
```

`CurrentUser`:

```json
{
  "data": {
    "user": {
      "access": "full",
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "Elena Garcia",
      "email": "employee@example.com",
      "position": "Software Engineer",
      "departmentId": "550e8400-e29b-41d4-a716-446655440010",
      "departmentName": "Engineering",
      "managerId": "550e8400-e29b-41d4-a716-446655440002",
      "managerName": "Marco Cruz",
      "avatarVersion": "7d9f2c1e-3b5a-4c8d-9e0f-1a2b3c4d5e6f",
      "username": "employee",
      "role": "employee",
      "status": "active",
      "hireDate": "2024-03-04",
      "phone": "+63 900 000 0004",
      "createdAt": "2026-12-28T12:00:00.000Z",
      "updatedAt": "2026-12-28T12:00:00.000Z"
    },
    "mustChangePassword": false,
    "companyTimeZone": "Asia/Manila",
    "today": "2026-12-29"
  }
}
```

### 5.2 Employees

| Method and path | Permission | Body or query | Success | Errors |
|---|---|---|---|---|
| GET `/employees` | - | `EmployeeListQuerySchema` | 200 `Employee[]`, only those with `canSeeEmployee` | 403 when `status` is not `active` without `employees.manage` |
| GET `/employees/:id` | - | | 200 `Employee` | 404 `EMPLOYEE_NOT_FOUND`, unknown or hidden |
| GET `/employees/:id/avatar` | - | `AvatarQuerySchema` | 200 image bytes, or 304 | 404 `EMPLOYEE_NOT_FOUND`, `AVATAR_NOT_FOUND` |
| POST `/employees` | `employees.manage` | `CreateEmployeeSchema` | 201 `FullEmployee` | account rules |
| PATCH `/employees/:id` | `employees.manage` | `UpdateEmployeeSchema` | 200 `FullEmployee` | 404, account rules |
| POST `/employees/:id/deactivate` | `employees.manage` | `{}` | 200 `FullEmployee` | 404, account rules |
| POST `/employees/:id/reactivate` | `employees.manage` | `{}` | 200 `FullEmployee` | 404, account rules |
| POST `/employees/:id/reset-password` | `employees.manage` | `ResetPasswordSchema` | 204 | 404, account rules |

- `canSeeEmployee` (section 3) applies under every `search` and `departmentId`. An employee who filters by another department gets only its hr and admins, and their own manager if in it, possibly an empty list, not an error.
- Each entry is `FullEmployee` when `canSeeFull`, otherwise `BasicEmployee`, which never contains username, role, phone, hire date or status. An employee can still infer that a visible person outside their department is their own manager, hr or admin.
- `managerId` and `managerName` are the same for every viewer who can see the record. A colleague's record can therefore name a manager the viewer cannot open: GET by that id gives 404.
- `search` matches name, email or position, ignoring case, as a substring. It does not match usernames, which would reveal them. Order: name.
- PATCH leaves omitted fields unchanged, except that the server sets a `fixed` manager (section 3, "Automatic manager"). `null` is accepted only for `managerId`; `departmentId` missing on create, or `null` or empty on either, gives 400 with "Department is required". `updatedAt` always changes.
- POST, PATCH, deactivate and reactivate can also change `managerId` of other people in the department. The response has only the person themselves, so clients reload the list.
- `position`, `departmentId` and `managerId` must fit together: section 3, "Department positions" and "Automatic manager". HR and admins may PATCH their own record, except their role.
- `avatarVersion`, in basic and full records, is `null` without a picture. It is read-only here: PATCH and POST reject it as an unknown key. No JSON response contains image data.

**Fetching a picture.** `GET /employees/:id/avatar?v=<avatarVersion>`. `v` is required, so that a URL always means the same bytes.

1. A person who does not exist, or whom the viewer may not know about, gives `EMPLOYEE_NOT_FOUND`.
2. No picture, a `v` other than the current `avatarVersion`, or a missing file gives `AVATAR_NOT_FOUND`.
3. Otherwise the body is the JPEG with exactly these headers, besides `X-Content-Type-Options: nosniff` as everywhere:

| Header | Value |
|---|---|
| `Content-Type` | `image/jpeg`, without a charset |
| `Cache-Control` | `private, no-cache` |
| `ETag` | `"<avatarVersion>"`, a strong tag in quotes |

`no-cache` lets the browser keep the bytes but makes it ask before every use. Each use therefore passes the session and visibility checks again: after sign-out, for another account on the same browser, or after a deactivation, the kept copy is not shown. Do not use `max-age` or `immutable`, which would skip those checks. When `If-None-Match` has the current tag, the answer is 304 without a body; `res.send` in Express does this once the `ETag` header is set, even with `etag` disabled. Set these headers only after steps 1 and 2: errors are the usual JSON with `no-store`.

```json
{
  "data": [
    {
      "access": "basic",
      "id": "550e8400-e29b-41d4-a716-446655440005",
      "name": "Ben Tan",
      "email": "ben@example.com",
      "position": "QA Engineer",
      "departmentId": "550e8400-e29b-41d4-a716-446655440010",
      "departmentName": "Engineering",
      "managerId": "550e8400-e29b-41d4-a716-446655440002",
      "managerName": "Marco Cruz",
      "avatarVersion": null
    }
  ]
}
```

Create body. PATCH takes any of these fields except `temporaryPassword`:

```json
{
  "name": "Nina Park",
  "email": "nina@example.com",
  "username": "nina",
  "role": "employee",
  "position": "Product Designer",
  "departmentId": "550e8400-e29b-41d4-a716-446655440010",
  "managerId": "550e8400-e29b-41d4-a716-446655440002",
  "hireDate": "2027-01-04",
  "phone": "",
  "temporaryPassword": "Welcome-2027"
}
```

### 5.3 Departments

| Method and path | Permission | Body | Success | Errors |
|---|---|---|---|---|
| GET `/departments` | - | | 200 `Department[]`, by name | |
| POST `/departments` | `departments.manage` | `DepartmentInputSchema` | 201 `Department` | 409 `DEPARTMENT_NAME_TAKEN` |
| PUT `/departments/:id` | `departments.manage` | `DepartmentInputSchema` | 200 `Department` | 404, 409 `DEPARTMENT_NAME_TAKEN`, then 409 `POSITION_IN_USE` |
| DELETE `/departments/:id` | `departments.manage` | | 204 | 404, 409 `DEPARTMENT_IN_USE` |

A department is in use while any employee, active or not, belongs to it, or any announcement's audience names it.

Body of POST and PUT. Both fields are required, `positions` may be `[]`, and PUT replaces the whole list:

```json
{ "name": "Engineering", "positions": ["Software Engineer", "QA Engineer"] }
```

`Department`:

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440010",
    "name": "Engineering",
    "positions": ["QA Engineer", "Software Engineer"],
    "employeeCount": 3
  }
}
```

- An invalid or repeated position gives 400 with the field `positions.<index>`, for example `positions.2`; a list that is too long gives the field `positions`.
- Rules for removing and renaming positions: section 3, "Department positions".
- A PUT with the stored name and the same positions, in any order, returns 200 without `mutate` or an audit entry.
- Every signed-in user sees the positions of every department. They are titles only and do not say who holds them.

### 5.4 Leave

| Method and path | Permission | Body or query | Success | Errors |
|---|---|---|---|---|
| GET `/leave-requests` | - | `LeaveListQuerySchema` | 200 `LeaveRequest[]` | 403 for a scope not in `recordScopesFor(role)` |
| GET `/leave-requests/:id` | - | | 200 `LeaveRequest` | 404 |
| POST `/leave-requests` | - | `CreateLeaveRequestSchema` | 201 `LeaveRequest` | 409 filing rules |
| POST `/leave-requests/:id/decision` | `leave.decideTeam` | `DecideLeaveRequestSchema` | 200 `LeaveRequest` | 404, 403, 409 deciding rules |
| POST `/leave-requests/:id/cancel` | - | `{}` | 200 `LeaveRequest` | 404, 403, 409 `LEAVE_NOT_CANCELLABLE` |
| GET `/leave-balances` | - | `LeaveBalanceQuerySchema` | 200 `LeaveBalanceSummary` | 404 `EMPLOYEE_NOT_FOUND` without `canSeeEmployee`, then 403 without `canSeeFull` |
| POST `/leave-balances/adjustments` | `leave.adjustBalances` | `AdjustLeaveBalanceSchema` | 201 `LeaveBalanceSummary` | 404, 403 `SELF_ACTION_FORBIDDEN`, 409 `INSUFFICIENT_BALANCE` |

- `scope`: `mine` is your own, `team` your direct reports, `company` everyone including you. The other filters narrow the scope; an `employeeId` outside it gives an empty list, not an error. `year` is the year of the dates.
- Order: `startDate` descending, then `createdAt` descending.
- The approvals page uses `status=pending` with the widest scope of the viewer, and shows those with `canDecide`.
- You always file for yourself; there is no `employeeId` in the body.

```json
{ "type": "vacation", "startDate": "2027-01-04", "endDate": "2027-01-06", "dayPart": "full", "reason": "Family trip" }
```

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440100",
    "employeeId": "550e8400-e29b-41d4-a716-446655440000",
    "employeeName": "Elena Garcia",
    "departmentName": "Engineering",
    "type": "vacation",
    "startDate": "2027-01-04",
    "endDate": "2027-01-06",
    "dayPart": "full",
    "days": 3,
    "reason": "Family trip",
    "status": "pending",
    "decidedByName": null,
    "decidedAt": null,
    "decisionNote": "",
    "createdAt": "2026-12-29T02:00:00.000Z",
    "updatedAt": "2026-12-29T02:00:00.000Z",
    "canDecide": false,
    "canCancel": true
  }
}
```

Decision body: `{ "decision": "reject", "note": "Release week" }`.

### 5.5 Calendar

GET `/calendar?from=2026-12-28&to=2027-01-31&scope=team`, query `CalendarQuerySchema`, returns 200 `Calendar`. `from` and `to` are required, inclusive, and at most `MAX_RANGE_DAYS` apart. Without `scope`, the server uses `defaultCalendarScope(role)`. A scope not in `calendarScopesFor(role)` returns 403 `FORBIDDEN`. The response repeats the scope used.

Seen by an employee whose colleague is on vacation:

```json
{
  "data": {
    "from": "2026-12-28",
    "to": "2027-01-31",
    "scope": "team",
    "items": [
      {
        "kind": "absence",
        "startDate": "2026-12-29",
        "endDate": "2026-12-30",
        "employeeId": "550e8400-e29b-41d4-a716-446655440005",
        "employeeName": "Ben Tan",
        "dayPart": "full"
      },
      {
        "kind": "holiday",
        "startDate": "2027-01-01",
        "endDate": "2027-01-01",
        "holidayId": "550e8400-e29b-41d4-a716-446655440200",
        "name": "New Year's Day"
      }
    ]
  }
}
```

For Ben's manager the first item is instead `kind: "leave"` with `requestId`, `departmentName`, `type`, `status`, `days` and `reason`.

### 5.6 Attendance and work locations

| Method and path | Permission | Body or query | Success | Errors |
|---|---|---|---|---|
| GET `/attendance/today` | - | | 200 `AttendanceToday` | |
| POST `/attendance/time-in` | - | `TimeClockSchema` | 200 `AttendanceToday` | 409 `ALREADY_TIMED_IN`, then the location errors below |
| POST `/attendance/time-out` | - | `TimeClockSchema` | 200 `AttendanceToday` | 409 `NOT_TIMED_IN`, `ATTENDANCE_ENTRY_STALE`, then the location errors below |
| GET `/attendance` | - | `AttendanceListQuerySchema` | 200 `AttendanceEntry[]` | 403 for a scope not in `recordScopesFor(role)` |
| POST `/attendance` | `attendance.correct` | `CreateAttendanceEntrySchema` | 201 `AttendanceEntry` | 404 `EMPLOYEE_NOT_FOUND`, 403, 409 |
| PATCH `/attendance/:id` | `attendance.correct` | `CorrectAttendanceEntrySchema` | 200 `AttendanceEntry` | 404, 403, 409 |

- The list filters on `workDate` and uses the scopes of 5.4. Order: `workDate` descending, then `timeIn` descending.
- PATCH with only `timeIn` on an open entry keeps it open. Entries cannot be deleted.

```json
{
  "data": {
    "date": "2026-12-29",
    "serverTime": "2026-12-29T01:00:00.000Z",
    "state": "working",
    "openEntry": {
      "id": "550e8400-e29b-41d4-a716-446655440300",
      "employeeId": "550e8400-e29b-41d4-a716-446655440000",
      "employeeName": "Elena Garcia",
      "workDate": "2026-12-29",
      "timeIn": "2026-12-29T01:00:00.000Z",
      "timeOut": null,
      "workedMinutes": null,
      "isStale": false,
      "correction": null
    },
    "entries": ["the same entry"],
    "workedMinutes": 0,
    "staleCount": 0,
    "locationRequired": true
  }
}
```

(`entries` holds full entry objects; shortened here.)

**Body of time in and time out.** `position` is optional in the schema, and `{}` is a complete body while `locationRequired` is false:

```json
{ "position": { "latitude": 14.5547, "longitude": 121.0244, "accuracyMeters": 18.5 } }
```

- All three fields of `position` are required, and unknown keys are rejected. A malformed position gives 400 with a field such as `position.latitude`, before any other check, also when no work location exists.
- Location errors, in this order: 409 `LOCATION_REQUIRED`, `LOCATION_INACCURATE`, `OUTSIDE_WORK_LOCATION` (section 3, "Work locations"). Like every 409 of these endpoints, they tell the client to reload its card.

**Work locations.** All four endpoints need the permission, the list too:

| Method and path | Permission | Body | Success | Errors |
|---|---|---|---|---|
| GET `/work-locations` | `locations.manage` | | 200 `WorkLocation[]`, by name | |
| POST `/work-locations` | `locations.manage` | `WorkLocationInputSchema` | 201 `WorkLocation` | 409 `WORK_LOCATION_NAME_TAKEN` |
| PUT `/work-locations/:id` | `locations.manage` | `WorkLocationInputSchema` | 200 `WorkLocation` | 404 `WORK_LOCATION_NOT_FOUND`, 409 `WORK_LOCATION_NAME_TAKEN` |
| DELETE `/work-locations/:id` | `locations.manage` | | 204 | 404 `WORK_LOCATION_NOT_FOUND` |

```json
{ "name": "Head office", "latitude": 14.5547, "longitude": 121.0244, "radiusMeters": 150 }
```

- `WorkLocation` is the same with `id`. All fields are numbers, not strings, and `radiusMeters` is whole.
- PUT replaces all fields. One with the stored values returns 200 without `mutate` or an audit entry. A new spelling of its own name is not a conflict.
- Deleting the last one switches the check off.

### 5.7 Holidays and announcements

| Method and path | Permission | Body or query | Success | Errors |
|---|---|---|---|---|
| GET `/holidays` | - | `HolidayListQuerySchema` | 200 `Holiday[]`, by date | |
| POST `/holidays` | `holidays.manage` | `HolidayInputSchema` | 201 `Holiday` | 409 `HOLIDAY_DATE_TAKEN` |
| PUT `/holidays/:id` | `holidays.manage` | `HolidayInputSchema` | 200 `Holiday` | 404, 409 `HOLIDAY_DATE_TAKEN` |
| DELETE `/holidays/:id` | `holidays.manage` | | 204 | 404 |
| GET `/announcements` | - | | 200 visible `Announcement[]`, newest `createdAt` first | |
| POST `/announcements` | `announcements.manageDepartment` | `AnnouncementInputSchema` | 201 `Announcement` | 403, 404 `DEPARTMENT_NOT_FOUND` |
| PUT `/announcements/:id` | `announcements.manageDepartment` | `AnnouncementInputSchema` | 200 `Announcement` | 403, 404 |
| DELETE `/announcements/:id` | `announcements.manageDepartment` | | 204 | 403, 404 |

PUT replaces all fields in the body; every one is required. Changing holidays does not change the `days` of existing requests.

```json
{
  "title": "Year-end party",
  "body": "Join us in the main hall at 4 PM.",
  "audience": { "type": "departments", "departmentIds": ["550e8400-e29b-41d4-a716-446655440010"] },
  "startDate": "2026-12-30",
  "endDate": "2026-12-30"
}
```

The other audiences are `{ "type": "everyone" }` and `{ "type": "roles", "roles": ["manager", "hr"] }`.

### 5.8 Dashboard and audit log

GET `/dashboard` returns 200 `Dashboard`:

| Field | Content |
|---|---|
| `attendance` | same as GET `/attendance/today` |
| `leaveBalances` | the viewer, current year |
| `myPendingRequests` | the viewer's own pending requests |
| `pendingApprovals` | number of pending requests with `canDecide`; `null` without `leave.decideTeam` |
| `outToday` | approved leave covering today of people in the viewer's **widest** calendar scope, themselves included, by name; one row per request. Empty when today is a weekend or holiday |
| `upcomingHolidays` | next three from today on |
| `announcements` | five newest visible with `endDate` null or not before today |
| `headcount` | `active` employees; `onLeaveToday` distinct active employees with approved leave today (0 on weekends and holidays); `timedInNow` active employees with an open non-stale entry. `null` without `company.view` |

GET `/audit-log` (permission `audit.view`, query `AuditListQuerySchema`) returns 200 `AuditPage`, newest first, `AUDIT_PAGE_SIZE` entries per page, page 1 by default. `total` counts all matches. A page past the end is an empty list.

```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440400",
      "at": "2026-12-29T02:10:00.000Z",
      "actorId": "550e8400-e29b-41d4-a716-446655440002",
      "actorName": "Marco Cruz",
      "action": "leave.approved",
      "targetId": "550e8400-e29b-41d4-a716-446655440100",
      "summary": "Approved vacation leave of Elena Garcia, 2027-01-04 to 2027-01-06"
    }
  ],
  "total": 1
}
```

Every action in `AuditActionSchema` is written when it succeeds. A PATCH that changes the role writes `employee.role_changed` in addition to `employee.updated` (the latter only if other fields changed). `employee.updated` names the changed fields, such as `username`, not their values. Profile pictures use `employee.updated` too, like the phone number: `Updated Elena Garcia: profile picture` for a new one and `Updated Elena Garcia: profile picture removed`, with the person as actor and target. The entry contains neither image data nor the version. For the person themselves, deactivating writes only `employee.deactivated`, whose summary gives the number of requests it cancelled, and reactivating only `employee.reactivated`. For `auth.*` and `settings.updated` the target is the actor. The target of `leave.balance_adjusted` is the employee; otherwise it is the changed record. Only successful sign-ins are recorded, without saying whether the email or the username was used.

**Automatic managers.** If the server sets the manager of the person being edited, `managerId` is among the changed fields of their `employee.updated`. Everyone else who is pointed to a new manager gets an entry of their own after those of the change, in the order of the `employees` array: action `employee.updated`, the same actor and time, target that person, summary `Updated Sam Ortiz: managerId (follows the department)`.

**Departments.** One entry per request; leave out the parts that do not apply:

| Change | Summary |
|---|---|
| create | `Created department Legal; added positions: Counsel, Paralegal` |
| rename | `Renamed a department to Legal Affairs` |
| rename and positions | `Renamed a department to Legal Affairs; added positions: Counsel; removed positions: Clerk` |
| positions only | `Updated department Legal; added positions: Counsel; removed positions: Clerk` |

The lists are sorted ignoring case. A changed spelling appears as one added and one removed.

**Work locations.** `workLocation.created`: `Added work location Head office`. `workLocation.updated`: the new name and the changed fields in the order of the schema, without their values: `Updated work location Head office: name, radiusMeters`. `workLocation.deleted`: `Deleted work location Head office`. Time in and time out write no audit entry, whether accepted or refused.

**Settings.** Action `settings.updated`:

| New value | Summary |
|---|---|
| a zone | `Changed the company time zone to Asia/Manila` |
| `null` | `Changed the company time zone to the server default (America/Denver)` |

### 5.9 Settings

| Method and path | Permission | Body | Success | Errors |
|---|---|---|---|---|
| GET `/settings` | `settings.manage` | | 200 `Settings` | |
| PUT `/settings` | `settings.manage` | `UpdateSettingsSchema` | 200 `Settings`, after the change | 400 `VALIDATION_ERROR`, field `companyTimeZone` |

Body, where `null` goes back to the server default. The field is required:

```json
{ "companyTimeZone": "Asia/Manila" }
```

`Settings`, with the stored choice, the server default and the zone in use:

```json
{
  "data": {
    "companyTimeZone": "Asia/Manila",
    "defaultTimeZone": "America/Denver",
    "effectiveTimeZone": "Asia/Manila"
  }
}
```

- `effectiveTimeZone` differs from a non-null `companyTimeZone` only when the server does not know the stored zone.
- **Accepted** (`TimeZoneSchema`): after trimming, 1 to `TIME_ZONE_MAX_LENGTH` (64) characters, starting with a letter, and accepted by `isValidTimeZone`; otherwise "Must be a known time zone name such as Asia/Manila". Offsets such as `+08:00` are refused on every runtime, although newer ones know them. `UTC` and `Etc/GMT-8` are names and allowed.
- **Stored** as sent, except that the letter case is corrected: `asia/manila` becomes `Asia/Manila`. Aliases are not replaced, because browsers and Node disagree on the main name (`Asia/Calcutta` or `Asia/Kolkata`) and the page must find the stored name in its own list.
- A PUT with the stored value returns 200 without `mutate` or an audit entry. Choosing the zone that happens to be the default is a change: it no longer follows the default.
- The change is in force for every request after the response. Other signed-in people get the new `companyTimeZone` when their browser next loads `CurrentUser`, that is on a page reload or sign-in. Until then their pages show and enter times in the old zone, while dates computed by the server already follow the new one.

---

## 6. Frontend Component & State Plan

### Routes

`react-router-dom` with `BrowserRouter` (pass `future={{ v7_startTransition: true, v7_relativeSplatPath: true }}` to silence its warnings). Do not use its data routers, which need `Request` in tests. The page heading is the only `h1`.

| Path | Nav label and `h1` | Needs | Content |
|---|---|---|---|
| `/login` | "Sign in" (not in nav) | signed out | labels "Email or username", "Password"; button "Sign in"; details under Pages |
| `/change-password` | "Change password" (not in nav) | signed in | shown instead of every page while `mustChangePassword` |
| `/` | "Dashboard" | - | time card, balances, approvals, out today, holidays, announcements, headcount |
| `/calendar` | "Calendar" | - | below |
| `/leave` | "Leave" | - | tabs My requests, Approvals, All requests |
| `/attendance` | "Attendance" | - | time card, history, scope switch |
| `/employees` | "Employees" | - | directory; management for hr, admin |
| `/departments` | "Departments" | `departments.manage` | list and CRUD |
| `/announcements` | "Announcements" | - | list; CRUD by `canManage` |
| `/holidays` | "Holidays" | - | list by year; CRUD |
| `/work-locations` | "Work locations" (icon `MapPin`) | `locations.manage` | list and CRUD |
| `/audit-log` | "Audit log" | `audit.view` | table, action filter, paging |
| `/settings` | "Settings" | `settings.manage` | company time zone |
| `/profile` | "My profile" (in the user area) | - | own record, recent leave, balances, colleagues; `?view=account`: profile picture, phone, change password |

A page the role may not use shows `h1` "No access" and "You do not have permission to view this page." An unknown path shows `h1` "Page not found". Signed out, every path goes to `/login` and returns to the requested in-app path afterwards.

### Layout

Sidebar `<nav aria-label="Main">` with links and icons; `aria-current="page"` on the active one. "Settings" is the last link, after "Audit log", with the `Settings` icon. A "Skip to content" link comes first. Below `lg` the sidebar becomes a `Dialog` opened by the button "Open menu" and closes after navigation. The user area shows the `Avatar` (`md`) to the left of name and role label, the "My profile" link and the button "Sign out". On navigation, set `document.title` to `<h1> - HRIS` and move focus to the `h1` (`tabIndex={-1}`).

### API layer

`api/http.ts` is the only file that calls `fetch`. It uses only `response.ok`, `response.status` and `response.json()`, and passes headers as plain objects, because `Response` and `Headers` do not exist in the test environment. Pass `credentials: 'same-origin'`.

- POST, PUT and PATCH always send `Content-Type: application/json` and a body, at least `{}`. GET and DELETE send neither.
- Endpoints documented as 204 succeed only on exactly 204, and read no body. Any other 2xx, such as an empty 200, is a failure.
- All other 2xx bodies are parsed with `envelope(schema)`, or `AuditPageSchema`.
- Unset filters are left out of the URL.
- `api/auth.ts` has `updateAvatar(body: UpdateAvatarDTO)` and `removeAvatar()`, both parsed with `CurrentUserSchema`; the DELETE therefore has a JSON body in its response, unlike the 204 ones.
- Pictures are not fetched through `http.ts`: `<img>` elements load them. `avatarUrl(id, avatarVersion)` in `api/employees.ts` is the only place that builds the address, `/api/v1/employees/<id>/avatar?v=<avatarVersion>`, using the URL function of `http.ts`. A failed image load, such as a 401, only shows the initials.
- Failures throw `ApiRequestError extends Error` with `status: number | null`, `code: ErrorCode | null` and `details: ErrorDetail[]`:

| Situation | `status` | `code` | `message` |
|---|---|---|---|
| Error body matches `ApiErrorSchema` | from body | from body | from body |
| Any other non-2xx | HTTP status | `null` | `The server could not be reached or returned an unexpected response.` |
| `fetch` rejects | `null` | `null` | same as above |
| 2xx body is not JSON or fails its schema, or a 204 endpoint gives another 2xx | HTTP status | `null` | same as above |

**When the API is down**, the last row applies: on Node 14, the Vite 4.5.14 proxy answers 200 with an empty body, in both dev and preview. `response.ok` alone therefore never proves success.

### State

- `AuthProvider` loads `GET /auth/me` once: `loading`, `signedOut` (401), `signedIn`, or `error` with "Retry". It must not show the login page for other failures.
- Any `UNAUTHENTICATED` response clears the user and goes to `/login` with the message "Your session has ended. Please sign in again." `PASSWORD_CHANGE_REQUIRED` reloads the current user.
- On sign-out or user change, all loaded data is dropped. If sign-out itself fails, stay signed in and show the error.
- `useResource(load, key)` returns `data`, `isLoading`, `error`, `reload`. It ignores outdated responses, sets no state after unmount, and keeps the old data visible during a reload after a change. A changed key shows the loading state.
- After a successful change, reload; no optimistic updates. No data is cached between pages.
- Gate UI with `can`, `canManageRole`, `assignableRoles`, `recordScopesFor`, `calendarScopesFor`, `canUseAudience` and the `canDecide`, `canCancel` and `canManage` flags. Never compare role names in components.

### Common screen rules

| State | Display |
|---|---|
| Loading | one `role="status"` with `sr-only` text "Loading..." and `aria-hidden` skeletons |
| Load failed | destructive `Alert` (`role="alert"`) with the message, and a "Retry" button outside it |
| Empty | dashed panel with the text from the tables below |
| Change succeeded | text in a page-level `role="status"` element, for example "Leave request sent." |

- **Forms.** Labels are the field names below. On submit run the shared schema; show the first message per field below it, linked with `aria-describedby` and `aria-invalid="true"`, and send nothing. Use `noValidate` and no `maxLength`. Disable the submit button while pending, and guard with a ref. On failure keep the values and show the message in an `Alert` inside the form.
- **Dialogs.** Radix `Dialog` for forms, `AlertDialog` for confirmations; the title is the accessible name and there is always a description. While pending, Escape, overlay and "Close" are ignored and all buttons are disabled. `AlertDialogAction` needs `event.preventDefault()`. While a `SubtitleSelect` in the dialog is open, Escape closes only its list. Opened from state, so handle `onCloseAutoFocus`: return focus to the opening button, or to the `h1` if it is gone. Form state starts fresh on each open. No closing animations.
- **Not found on change** (a `*_NOT_FOUND` code): close the dialog, show the message in a page `Alert`, reload.
- **Tables** scroll inside their own container (`overflow-x-auto`, focusable, labelled). Pages work from 360 px wide without horizontal page scrolling.
- **Accessibility.** WCAG AA contrast. `ring-2 ring-ring ring-offset-2` on `:focus-visible`. Icons from `lucide-react`, always `aria-hidden="true"`; every button has text. Colour is never the only cue. Long text wraps (`[overflow-wrap:anywhere]`), message bodies keep line breaks. `prefers-reduced-motion` turns animations off. Light and dark themes: `ThemeToggle` sets the `dark` class on `<html>`; until the user chooses, the system setting applies. Never use `dangerouslySetInnerHTML`.
- Row buttons have visible text such as "Edit" and an `aria-label` that names the record: "Edit Ben Tan".

**Avatar** (`components/Avatar.tsx`), the only component that shows a person's picture:

```ts
interface AvatarProps {
  person: Pick<Employee, 'id' | 'name' | 'avatarVersion'>;
  size?: 'sm' | 'md' | 'lg' | 'xl';   // 32, 40, 96 and 160 px; default 'sm'
  className?: string;
}
```

- A round box of fixed size (`shrink-0 overflow-hidden rounded-full border bg-muted text-foreground`). With an `avatarVersion` it contains `<img src={avatarUrl(...)} alt="" loading="lazy" decoding="async">` with `width`, `height` and `object-cover`; otherwise the initials.
- If the image fires `error`, show the initials instead, until the URL changes. A new `avatarVersion` is tried again.
- **Initials:** the first character of the first and of the last word of the name, in upper case; one word gives one character. "Elena Garcia" is "EG", "Ana Maria Cruz" is "AC", "Cher" is "C". Take characters with `Array.from`, so that surrogate pairs stay whole.
- It is decorative: `aria-hidden="true"` on the box, and it always stands beside the visible name or, on My profile, the record. Never put it inside a button or link, so that accessible names do not change.

| Place | Size | Position |
|---|---|---|
| Sidebar user area | `md` | left of name and role; the box and texts wrap within the sidebar |
| Employee table | `sm` | in the "Name" cell, before the name button |
| "Employee details" dialog | `lg` | above the details |
| My profile, header | `xl` | overlaps the banner, above the name |
| My profile, "Works with" | `sm` | before the name of each colleague |
| My profile, "Profile picture" | `lg` | above the buttons |

Labels in `labels.ts`: roles "Admin", "HR", "Manager", "Employee"; leave types "Vacation", "Sick", "Emergency", "Unpaid"; leave statuses "Pending", "Approved", "Rejected", "Cancelled"; day parts "Full day", "Morning", "Afternoon"; employee statuses "Active", "Inactive"; attendance states "Not timed in", "Working", "Finished for today"; the audit action `settings.updated` "Settings updated".

### Pages

**Sign in.** "Email or username" is `type="text"`, not `email`, with `autocomplete="username"`, `autocapitalize="none"` and `spellcheck="false"`; "Password" has `autocomplete="current-password"`. An empty first field shows "Email or username is required" and sends nothing. `INVALID_CREDENTIALS` and `TOO_MANY_ATTEMPTS` show their message in the form's `Alert`, and the values stay.

**Time card** (dashboard and attendance): region `aria-label="Time in and out"` with the state label, today's worked time as "7 h 30 min", and since when. One button: "Time in" unless `state` is `working`, then "Time out". If `staleCount > 0`: "You have an entry without a time out. Ask HR to correct it." On a 409, reload and show the message. The card may tick a clock, computed from `serverTime` plus elapsed time.

With `locationRequired`, the button first asks the browser for the position:

| Element | Requirement |
|---|---|
| Hint | beside or below the button: "Your location is checked when you time in or out. It is not saved." |
| `locationRequired` false | send `{}` and never ask the browser |
| Pressing the button | `currentPosition()`, then the POST with its result. Never ask before the button is pressed, and ask anew every time; do not keep the position in state |
| Pending | from the press until the response: button disabled. While waiting for the position, "Checking your location. Allow access if your browser asks." in the card's `role="status"` element |
| No position | the message of the `GeolocationError` in the card's `Alert`; no POST. Reload the card, because the last work location may have been deleted meanwhile; keep the message |
| Any 409, including `LOCATION_REQUIRED` | the rule above. If a work location was just added, the reloaded card has `locationRequired: true` and the next press asks the browser |
| The card is gone before the position arrives (navigation, sign-out) | send nothing |

The client shows neither a distance nor a guess whether the person is inside; the server decides.

**`lib/geolocation.ts`** exports `currentPosition(): Promise<GeoPosition>` and `class GeolocationError extends Error`, whose message is shown to the user. No other module touches `navigator.geolocation`, so page tests mock this one. `useSubmit` replaces the message of unknown errors, so the callers must handle `GeolocationError` themselves. It calls `getCurrentPosition` with `{ enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }` and takes `latitude`, `longitude` and `accuracy` (as `accuracyMeters`) from `coords`, and nothing else.

| Situation | Message |
|---|---|
| `window.isSecureContext === false` (check first) | "Your browser shares your location only over a secure connection. Open this site with an https address, or ask your administrator." |
| no `navigator.geolocation` | "This browser cannot share your location. Try another browser." |
| error code 1, permission denied | "Location access is blocked. Allow it for this site in your browser and device settings, then try again." |
| error code 2, unavailable, or any other | "Your location could not be found. Turn on location services, Wi-Fi or GPS and try again." |
| error code 3, timeout | "Finding your location took too long. Move near a window or outside and try again." |

**Dashboard.** Regions labelled "Leave balances", "Out today" (empty: "Nobody is out today."), "Upcoming holidays", "Announcements", and where not null "Pending approvals" (count, link "Review requests" to `/leave?tab=approvals`) and "Headcount".

**Calendar.**

| Element | Requirement |
|---|---|
| Month controls | buttons "Previous month", "Next month", "Today"; `h2` such as "January 2027" in an `aria-live="polite"` element |
| Scope | `NativeSelect` labelled "View": "My calendar", "My team", "Whole company", only those in `calendarScopesFor(role)`; starts at `defaultCalendarScope(role)` |
| Layout switch | buttons "Month" and "List" with `aria-pressed`. Starts as List below 768 px, if `window.matchMedia` exists; otherwise Month. Only the chosen one is rendered |
| Month | `<table>` with a caption, column headers Monday to Sunday, and whole weeks (request that full range, at most 42 days). Today's cell has `aria-current="date"` and a visible "Today" |
| Item | button on each day it covers; `leave` and `absence` skip weekends and holidays. At most 3 per cell, then "+2 more", which switches to List |
| List | `<ul aria-label="Events">`, one entry per item with its dates. Empty: "Nothing scheduled this month." |
| Details | click opens a dialog with everything the item contains, and nothing guessed for `absence` |
| Legend | region "Legend" with one sample per row below, plus "Pending" |

| Item | Text of the button | Colour | Other cue |
|---|---|---|---|
| holiday | `Holiday: <name>` | red | `Flag` icon |
| announcement | `Announcement: <title>` | blue | `Megaphone` icon |
| leave | `<employee>: <type label>`, plus ` (pending)` | green | `CalendarCheck`; pending has a dashed border and `Clock` |
| absence | `<employee>: On leave` | grey | `UserMinus` icon |

Half days add ` (morning)` or ` (afternoon)`, before ` (pending)`.

**Leave.** `role="tab"`s "My requests"; with `leave.decideTeam`, "Approvals" (`?tab=approvals`); with `leave.decideAll`, "All requests" (`?tab=all`). Arrow keys move between tabs. A tab the role lacks, or an unknown one, falls back to "My requests" and sends no request for the other.

- Balances for the selected year ("Year" select), then the button "Request leave": dialog "Request leave" with "Type", "Start date", "End date", "Day part", "Reason" and "Submit request". It shows an estimate, "3 working days", from `countLeaveDays` and the year's holidays; the server's count is final.
- Request rows show type, dates, days, status, reason, decision note, and "Cancel request" when `canCancel`, confirmed by "Cancel this request?" with buttons "Cancel request" and "Keep request". Empty: "You have no leave requests for this year."
- Approvals: rows with "Approve" and "Reject", each opening a dialog ("Approve request", "Reject request") with "Note" and a button of the same name, "Approve" or "Reject". Empty: "No requests waiting for you."
- All requests (hr, admin) lets them cancel other people's leave:

| Element | Requirement |
|---|---|
| Filters | "Year" select as in My requests (default: this year), and a `NativeSelect` labelled "Status": "All" (default, value `""`), "Pending", "Approved", "Rejected", "Cancelled" |
| Data | `GET /leave-requests?scope=company&year=<year>`, plus `&status=<status>` unless "All". Leave out the viewer's own requests, which are under My requests |
| Rows | `LeaveRow` with the employee, in server order. Empty: "No leave requests match." |
| Row button | only when `canCancel`: text "Cancel request", `aria-label` `Cancel request of <employee>, <type label>, <start date as shown in the row>`; half days add `, <day part label>`, so `, Morning` or `, Afternoon`, because one person can have both on the same date |
| Confirmation | `alertdialog` "Cancel this request?", description `<employee>, <type label>, <dates as shown in the row>. Any days charged return to their balance.`, buttons "Cancel request" and "Keep request" |
| Confirming | `POST /leave-requests/:id/cancel` with `{}`; then close, reload with the same filters, and show the status text "Leave request cancelled." |
| `LEAVE_NOT_CANCELLABLE` | the message stays inside the dialog, and the list behind reloads |

The adjustment form is on another page:

- With `leave.adjustBalances`, the "Employee details" dialog has a form "Adjust balance": "Type", "Year", "Days", "Reason", "Save".

**Attendance.** Below the time card, history with "From" and "To" (default: current month to today) and, with more than one scope, a "View" select ("My records", "My team", "Everyone"). Columns Date, Employee (not for own), Time in, Time out, Worked, Notes. Times are `HH:mm` in the company zone, with "(+1 day)" when out is on a later date. Stale entries show "Missing time out", corrected ones "Corrected by <name>: <reason>". With `attendance.correct`: "Add entry", and "Correct" per row except your own, with "Employee" (add only), "Date in", "Time in", "Date out", "Time out", "Reason", converted by `zonedDateTimeToIso`. Send only changed times. Until someone chooses "Date out", it follows the other fields: the day of the time in, or the next day when the time out is not later than the time in. Before sending, show at the field which rule is broken: the order, or more than `MAX_ENTRY_HOURS`. The client does not judge the future, because the server's clock decides; `ATTENDANCE_TIME_INVALID` therefore shows "This is in the future. Check the date and the time" at "Date out", or at "Date in" without a time out. Empty: "No attendance records in this period."

**Employees.** "Search" (300 ms debounce), for `team.view` "Department" (without it, do not request the departments either) and, for `employees.manage`, "Status". Selecting a name opens dialog "Employee details". For `employees.manage`: "Add employee", and per row, only when `canManageRole`: "Edit", "Reset password", "Deactivate" or "Reactivate". Hide "Reset password" and "Deactivate" for yourself, and disable your own "Role" field. Form labels: "Name", "Email", "Username" (after "Email", `type="text"`, `autocomplete="off"`, `autocapitalize="none"`, `spellcheck="false"`), "Role" (`assignableRoles`), "Department", "Position", "Manager", "Hire date", "Phone", "Temporary password" (create and reset), in this order on screen and in the tab order. Edit sends only changed fields, and leaves unchanged ones out **before** validating, so that an older record without a department can still be edited. `USERNAME_TAKEN`, like `EMAIL_TAKEN`, shows its message in the `Alert` inside the dialog, which stays open with all values kept. Details show "Username" after "Email" when `access` is `full`, and nothing in its place when it is `basic`; the table has no username column. Details show balances and "Adjust balance" to those with the permission, except for yourself. Empty: "No employees match."

The three dependent fields of the employee dialog. Hints are linked to their control with `aria-describedby`, together with the error if there is one:

| Field | Situation | Behaviour |
|---|---|---|
| "Department" | always | `NativeSelect`, required, first option "Choose a department" (value `""`); there is no "None". Nothing chosen: "Department is required" |
| "Position" | no department chosen | disabled `NativeSelect` with "Choose a department first". A stored position is shown instead |
| | department chosen | first option "Choose a position", then only that department's positions. Nothing chosen: "Position is required" |
| | the department has no positions | the hint "This department has no positions yet. Add them on the Departments page." |
| | editing, and the stored position is not in the list | it stays an option and selected while the department is the stored one |
| | the department changes | keep the position if the new one has it exactly, else clear it |
| "Manager" | the people are not loaded | disabled, with the stored manager's name or "Loading...". Saving shows "The managers are not loaded yet" at the field and sends nothing. The existing "Retry" stays for a failed load |
| | rule `fixed` | read-only `Input` on `bg-muted` with the name, and the hint "Set automatically: the only manager of this department." |
| | rule `choice` | `SubtitleSelect` with only those people, and first the option "Choose a manager" (value `""`). Nothing chosen: "Manager is required", and nothing is sent. A stored manager outside the list counts as nothing chosen, so any edit of such a person requires a choice |
| | rule `free` | as before: `SubtitleSelect` with "None" and everyone active with `canHaveReports`, other than the person |

- Compute the rule with `managerRule` from the current values of "Role" and "Department" and the active people of `GET /employees` with `access: "full"`, on every render. `SubtitleSelect` always shows "position · department" under each name.
- The form keeps the stored or last chosen manager as its value and derives what is shown: `fixed` gives that person, `choice` the value if it is in the list, else nothing, `free` the value. Going to another department and back therefore loses no choice.
- Create sends the shown manager, or `null`. Edit sends it only when it differs from the stored one, also when `fixed`.
- "Manager is required" is a check of the form only; `managerId: null` is valid in the schema. Show it together with the other field errors.
- `INVALID_POSITION`, `DEPARTMENT_REQUIRED` and `INVALID_MANAGER` mean that someone else changed the department meanwhile. Show the message in the `Alert`, keep the values, and reload the departments and the people.

**Departments.** The table has the columns "Name", "Positions" (separated by commas, wrapping; "None" when empty) and "Employees". The dialogs "Add department" and "Edit department" have:

| Element | Requirement |
|---|---|
| "Name" | as before |
| "Positions" | text input with the button "Add position" beside it. Enter in the input does the same as the button and does not submit the form |
| Adding | check the list with the new entry against `PositionsSchema`; show its first message at the field ("Position is required", "This position is already in the list" and so on) and keep the text. On success append it, clear the input and the error, and keep focus in the input |
| List | `<ul aria-label="Added positions">`, each entry with its name and a button with an `X` icon, the text "Remove" and `aria-label` such as "Remove QA Engineer". Empty: "No positions yet." After removing, focus goes to the input |
| "Save" | text left in the input is added first, by the same check; if it is refused, nothing is sent. Blank text is ignored. Then validate with `DepartmentInputSchema`; errors of `positions.<index>` show at "Positions" |
| Sending | always the whole list. On edit, an unchanged form closes without a request |
| `POSITION_IN_USE` | the message in the `Alert`; the dialog stays open with its values |

**Departments, holidays, announcements.** "Add department", "Add holiday", "Add announcement"; row buttons "Edit" and "Delete"; the delete confirmation is titled "Delete department?", "Delete holiday?" or "Delete announcement?" with "Delete" and "Cancel". Announcement fields: "Title", "Message", "Audience" ("Everyone", "Departments", "Roles") with checkbox groups, "Start date", "End date" (optional). With only `announcements.manageDepartment` the audience is fixed to the own department and shown as text; without a department, "Add announcement" is hidden. Empty: "No departments yet.", "No holidays for this year.", "No announcements."

**Work locations.** Modelled on Holidays, without the year:

| Element | Requirement |
|---|---|
| Explanation | below the heading, always: "People can time in and time out only inside one of these areas. Without any work location, they can do so from anywhere." and "Phones and other computers can share their location only when this site is opened over HTTPS." |
| Table | columns "Name", "Latitude", "Longitude", "Radius" (`150 m`) and the row buttons "Edit" and "Delete". Empty: "No work locations yet. People can time in and time out from anywhere." |
| Dialogs | "Add work location" (button of the same name) and "Edit work location": "Name", "Latitude", "Longitude", "Radius in meters", "Save". The three numbers are `type="number"` with `step="any"`; an empty box is a missing value, not zero. A new one starts with radius 100 |
| "Use my current location" | `type="button"` in the dialog, before "Latitude". Calls `currentPosition()` and fills both coordinates, rounded to 6 decimals, leaving name and radius. Sends nothing; the user still saves |
| While locating | that button and "Save" disabled, "Finding your location..." in a `role="status"` element inside the dialog. Closing the dialog drops the result |
| Located | the same element: "Coordinates filled in, accurate to about 18 m." (rounded up) |
| Not accurate enough | above `MAX_POSITION_ACCURACY_METERS`: fill in nothing and show "Your location is accurate only to about 3000 m. Try again on a phone or near a window, or enter the coordinates yourself." in an `Alert` inside the dialog, because a wrong centre would lock people out |
| No position | the message of the `GeolocationError` in the same `Alert`; the fields stay and can be typed |
| `WORK_LOCATION_NAME_TAKEN` | the message in the `Alert`; the dialog stays open with its values |
| Delete | "Delete work location?", description `<name> will be removed.`; when it is the only one, also "People will then be able to time in and time out from anywhere." Buttons "Delete" and "Cancel" |
| Status texts | "Work location added.", "Work location updated.", "Work location deleted." |

The audit log's action filter gets the labels "Work location created", "Work location updated" and "Work location deleted".

**Profile.** A decorative banner across the page, the `xl` picture overlapping it, and the own name as `h1`. Below the name: the link "Manage your account", then a card with the own record, read-only, in the groups "About" and "Contact" (including "Username"). Beside it, or below it on narrow screens, three regions that load independently:

| Region | Content |
|---|---|
| "Recent leave" | the 5 latest own requests (`scope=mine`) by `createdAt`, with type, days, dates and status; link "View all leave requests". Empty: "You have no leave requests yet." |
| "Leave balances" | `BalanceList` for the current year |
| "Works with" | at most 8 active people from `GET /employees`: the own manager first, then direct reports and people of the same department; link "View all employees". Empty: "Nobody is in your team yet." |

"Manage your account" opens `/profile?view=account`, which shows the settings instead of the three regions; the link becomes "Back to profile". Below `lg` the record is hidden there, so that the settings follow the link. Settings: the picture, form "Phone" with "Save", and the change-password form: "Current password", "New password", "Confirm new password" (checked in the client only), button "Change password". Use the right `autocomplete` values.

**Profile picture**, a `Section` "Profile picture", the first of the account settings:

| Element | Requirement |
|---|---|
| Hint | "JPEG, PNG or WebP, up to 10 MB. The picture is cropped to a square and visible to all colleagues." |
| Choose button | "Upload picture" without a picture, "Change picture" with one. The same element in both cases, so that it keeps focus. It opens the file input |
| File input | `type="file"`, `accept` = `AVATAR_SOURCE_TYPES` joined by `,`, `aria-label="Profile picture file"`, not displayed and so not a tab stop. Clear its value after reading the file, so that the same file can be chosen again. Closing the file window without a choice changes nothing |
| "Remove picture" | only with a picture |
| Choosing a file | starts at once, without a further confirmation: clear earlier messages, `prepareAvatar`, PUT, `setCurrent` with the response |
| Pending | from the choice until the response: both buttons disabled, and "Uploading picture..." in a `role="status"` element inside the section |
| Success | page status "Profile picture updated." |
| Failure | `Alert` inside the section, with the message of the picture error below or of the API error. The old picture stays |
| Focus afterwards | on success and failure, back on the choose button, unless the user has moved it elsewhere |
| Removing | `ConfirmDialog` "Remove profile picture?", description "Your initials will be shown instead.", buttons "Remove" and "Keep picture". Then DELETE, `setCurrent`, close, page status "Profile picture removed." Failures stay in the dialog. Focus goes to the `h1`, because the button is gone; after "Keep picture" it returns to the button |

`setCurrent` updates the sidebar at the same time. Other people see the change when their page next loads its data.

`lib/avatarImage.ts` exports `prepareAvatar(file: File): Promise<string>`, which returns the base64 for `UpdateAvatarSchema`, and `class AvatarImageError extends Error`, whose message is shown to the user. No other module touches a canvas, `Image` or object URLs, so page tests mock this one. `useSubmit` replaces the message of unknown errors, so the section must handle `AvatarImageError` itself.

1. `file.type` is not in `AVATAR_SOURCE_TYPES` (such as GIF, SVG, HEIC or empty): "Choose a JPEG, PNG or WebP picture."
2. `file.size` is over `AVATAR_SOURCE_MAX_BYTES`: "Choose a picture of at most 10 MB."
3. Load it into an `Image` from an object URL with `decode()`, and always revoke the URL. An `Image`, unlike raw data, follows the orientation stored by phone cameras.
4. Draw the largest centred square of it onto a canvas of `AVATAR_SIZE` by `AVATAR_SIZE`, after filling the canvas with white, because JPEG has no transparency. Use `imageSmoothingQuality = 'high'`. Smaller pictures are enlarged.
5. `toDataURL(AVATAR_MEDIA_TYPE, quality)` with quality 0.85, then 0.7, then 0.5, until the base64 has at most `AVATAR_MAX_BASE64_LENGTH` characters. Return the part after `data:image/jpeg;base64,`.
6. Anything that fails in steps 3 to 5, including no canvas context, a width of 0, another data URL prefix or a result that is still too long: "This picture could not be read. Choose another one."

Drawing also drops the metadata of the original, such as the place where a photo was taken.

**Settings.** `GET /settings` through `api/settings.ts`, then one `Section` "Company time zone" with a form:

| Element | Requirement |
|---|---|
| Text | "This decides today's date and how all attendance times are shown. Recorded times do not change." |
| "Time zone" | `NativeSelect`, starting at the stored value. The value of an option is the full name, that of the server default is `""` and is sent as `null` |
| Options | first "Server default (America/Denver)", with `defaultTimeZone`; then "UTC"; then one `<optgroup>` per region, both sorted by name |
| Hint | the chosen zone with its full name and current time, such as "Asia/Manila: Dec 30, 2026 14:05", made with `formatDateTime` from the browser's clock. Renewed when the choice changes and every 30 seconds. Empty when `isValidTimeZone` refuses the name in this browser. Linked with `aria-describedby`, not a live region |
| Unknown zone | when `companyTimeZone` is not `null` and differs from `effectiveTimeZone`, an `Alert`: "The server does not know the time zone <companyTimeZone> and uses <effectiveTimeZone> instead. Choose another one." |
| "Save" | validates with `UpdateSettingsSchema`. An unchanged form sends nothing and shows the status "No changes to save." |
| Success | keep the response as the new stored value, then `await refresh()` of `AuthProvider`, and only then end the pending state and show the page status "Settings saved." |
| Failure | a `VALIDATION_ERROR` detail for `companyTimeZone` shows at the field (the browser can know a zone that the server does not); anything else in the form's `Alert`. The choice stays |

`refresh()` reloads `CurrentUser` without clearing the screen, so the admin's next page already uses the new zone and the new today. If only that reload fails, the setting is saved and the old zone stays on screen until the next load.

**The list**, in `lib/timeZones.ts`, is `Intl.supportedValuesOf('timeZone')`. The TypeScript `lib` here (ES2020) does not declare it, so extend the type; do not change `lib`, which would hide that older browsers lack it:

```ts
const intl: typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] } = Intl;

/** null when the browser cannot list its zones. Read on each call, so that tests can stub it. */
export function supportedTimeZones(): string[] | null {
  return intl.supportedValuesOf ? intl.supportedValuesOf('timeZone') : null;
}
```

- **Texts** begin with the city, because typing in a native select jumps to the option whose text starts with the typed letters: "mani" finds Manila. The region, the part before the first `/`, is the group. The text is the last part, with any middle part in brackets, and `_` as a space: `Asia/Manila` is "Manila" in "Asia", `America/Argentina/Buenos_Aires` is "Buenos Aires (Argentina)" in "America". The hint shows the full name of the choice.
- Names without a `/`, other than `UTC`, form a last group "Other". `UTC` appears once, whether or not the browser lists it.
- A stored zone that the list lacks, such as an alias, is added by the same rules and is selected.
- **Without a list** (older browsers, and jsdom on Node 14), "Time zone" is a text `Input` with the stored name, `autocomplete="off"`, `autocapitalize="none"` and `spellcheck="false"`, and the further hint "Enter a name such as Asia/Manila, or leave it empty for the server default (America/Denver)." Blank is sent as `null`. Everything else is the same, including `UpdateSettingsSchema`. A short built-in list would leave out somebody's zone and would have to be maintained.

---

## 7. QA & Acceptance Criteria

- [ ] Every command in 7.4 passes in both packages, and the smoke test in 7.5 passes
- [ ] No request returns data the viewer's role may not see, checked on raw JSON (7.1)
- [ ] Every permission in the matrix is enforced by the server for all four roles
- [ ] Every account can sign in with its email or its username, ignoring case, and failures do not reveal which accounts exist
- [ ] hr and admin can add and remove positions in the department dialog, and a position somebody holds cannot be removed
- [ ] In the employee dialog a department is chosen first, "Position" offers only its positions, and the manager is filled in and locked when the department has exactly one
- [ ] After every change, each active person with role `employee` in a department with exactly one manager reports to that manager
- [ ] With at least one work location, nobody of any role can time in or out from outside every area, without a position or with one that is too inaccurate; with none, everybody can from anywhere
- [ ] hr and admin can manage work locations, and nobody else can see them; no person's position is stored, logged or returned
- [ ] An admin, and nobody else, can set the company time zone and go back to the server default. It applies at once, without a restart, on every page of the admin's session without a reload, and it survives a restart
- [ ] Changing the zone alters no stored timestamp or `workDate`, and a stored zone the server does not know stops neither the start nor a request
- [ ] Data files of versions 1 to 5 open with all their data, with positions for every department that has employees; users of a version 1 file can sign in with their email and with the derived username
- [ ] Every role can upload, change and remove their own profile picture, and nobody can change another person's
- [ ] The new picture appears on My profile and in the sidebar without a page reload, and in the directory and details of other people when they next load them
- [ ] A picture is served only to a signed-in viewer who may see the person, also when the browser already has a copy; no JSON response or audit entry contains image data
- [ ] hr and admin can cancel another person's pending or approved leave in the UI, after a confirmation; other roles are never offered it
- [ ] Invalid payloads return 400 `VALIDATION_ERROR`; every error body matches `ApiErrorSchema`
- [ ] Changes persist across a server restart and update the UI without a page reload
- [ ] No `any`, `@ts-ignore` or `@ts-nocheck`; nothing from `shared/` is duplicated
- [ ] Deviations from the pinned versions are reported to the Tech Lead

Split tests into independent files; Vitest runs them in parallel. API tests use Supertest with `createApp`, a new `MemoryDataStore` per test, a fixed `now`, `defaultTimeZone: 'Asia/Manila'` and `scryptCost: 1024`. Insert employees and sessions through a helper rather than logging in each time. Never depend on the real date or on other files' data.

### 7.1 Authorization and redaction (highest priority)

`server/tests/authorization.test.ts`, table-driven:

- Every endpoint, including the three for pictures, the four for work locations and the two for settings, without a cookie returns 401. Every endpoint with a permission returns 403 to each role lacking it, before validating the body.
- **Privilege escalation:** hr cannot edit, deactivate, reactivate or reset an admin, create one, or promote anyone (including themselves) to admin. Nobody changes their own role or deactivates themselves. A manager cannot use any employee, department, holiday, work location, balance or correction endpoint that needs a permission they lack. Two admins deactivating each other at the same time leave one active.
- **Sessions:** deactivation and password reset end existing sessions at once. A demoted user loses rights on the next request. A changed password ends other sessions but not the current one. Expired and made-up tokens give 401.
- No response of any endpoint contains `passwordHash`, `tokenHash` or the password sent.

`server/tests/redaction.test.ts`, on the raw JSON text, using distinctive leave reasons:

- An employee sees a department colleague's approved leave as `absence` with exactly the keys of `CalendarAbsenceSchema`, and the reason, the type and the request id appear nowhere. A colleague's pending, rejected or cancelled leave does not appear at all. Leave in another department does not appear.
- A manager sees direct reports' pending and approved leave in full, also in another department, but a non-report in the own department as `absence`. Both still occur: a report elsewhere is a person whose department has no manager, and a non-report in the own department is someone who chose the other of two managers, or a manager or hr person. Besides the fixtures, build each once through the API: create a department without managers and an employee in it who reports to Marco; and add a second manager to Engineering, then choose that one for Ben.
- hr and admin see everything. `scope=company` gives 403 to manager and employee, as do `team` and `company` on leave and attendance lists for an employee.
- A colleague's request gives 404 on GET, decide (as manager) and cancel. `/employees` gives other people's username, phone, role, hire date only with `access: "full"`, and searching for a username that differs from the name, email and position finds nothing.
- **Employee list:** an employee gets exactly the active people of their own department, themselves and any manager in it included, their own manager, also from another department, and every active hr and admin, also from other departments and without one. Missing are: an employee of another department or without one, a manager of another department who is not their own, their manager's manager if neither hr, admin nor in the department, and a deactivated colleague.
- `search` by a hidden person's name, email or position, and `departmentId` of their department, alone and combined, do not return them, neither an employee nor a manager who is not the viewer's own. Another department gives 200 with only its hr and admins, and the viewer's own manager if in it.
- GET `/employees/:id` of a hidden person, employee or manager, gives an employee 404 with the same body as an unknown id. The own manager from another department gives 200 `BasicEmployee`.
- A colleague's record names their manager in `managerId` and `managerName`, even when that manager is hidden from the viewer.
- An employee without a department gets only themselves, their own manager and every active hr and admin, not another employee without a department.
- manager, hr and admin still get every active employee, in the list and by id.
- GET `/leave-balances?employeeId=` gives an employee 404 `EMPLOYEE_NOT_FOUND` for a hidden person, including a manager of another department who is not their own, and 403 `FORBIDDEN` for a department colleague and for their own manager from another department.
- Announcements for another department or role are missing from the list, calendar and dashboard, and give 404 on PUT. `outToday` has only its three keys for all roles.
- With a work location of distinctive name and coordinates, neither appears in `/attendance/today`, `/dashboard` or any location error for an employee or manager. After an accepted and a refused time in with distinctive coordinates, those appear nowhere in the stored database, the responses, the audit log or the request log.

### 7.2 Other server tests

| File | Covers |
|---|---|
| `avatar.test.ts`, upload | PUT returns `CurrentUser` with a new `avatarVersion`, and GET returns the same bytes; exactly `AVATAR_MAX_BYTES` is accepted, 3 bytes more give 400 field `image`, and a body over 100 kB gives 413; missing, empty, `data:` prefix, line break, wrong padding, URL-safe alphabet, non-zero unused bits and an extra key give `VALIDATION_ERROR`; PNG, GIF, SVG text and a cut-off JPEG give `INVALID_IMAGE`; a refused upload keeps the old picture and stores nothing |
| `avatar.test.ts`, change and remove | a change gives a new version, the old bytes leave the store and the old `v` gives 404; DELETE gives `null` and 404 afterwards; a second DELETE gives 200 and no audit entry; two parallel PUTs leave exactly one stored picture, the current one; when `mutate` fails, the new picture is removed and the old one still works |
| `avatar.test.ts`, serving | the three headers and `nosniff`; `If-None-Match` gives 304 without a body, but 401 when signed out and 404 after the person is deactivated; HEAD; missing or invalid `v` 400; unknown person, no picture and other `v` 404 with their codes; 404s carry `no-store`; a colleague (basic) may see it; a deactivated person's picture only with `employees.manage`; `avatarVersion` in list, details and `/auth/me` |
| `avatar.test.ts`, audit | one `employee.updated` entry per upload and removal, with the summaries of 5.8 and without the version or image data |
| `avatarStore.test.ts` | temporary directory: write, reopen, read; file name and place; a missing file reads as `null` and can be removed; a failed write leaves no `.tmp`; `removeUnusedAvatars` deletes old unused `.jpg` and `.tmp` files, and keeps used, recent and differently named files, and all files when there are no employees; a missing directory is fine |
| `schemas.test.ts` | shared schemas and date helpers: leap days, time zones around midnight, `zonedDateTimeToIso` across a daylight saving change, half days, `leaveConflicts`, the role matrix, `UsernameSchema` (1, 2, 30 and 31 characters, "@", spaces, leading `.`, upper case), `PositionsSchema`, `managerRule` (each kind, the person themselves, inactive managers, hr and admin in the department, no department), the limits and messages of the work location schemas, `distanceMeters` (0 for the same point, one degree of latitude is about 111,195 m, across the 180th meridian, opposite points without `NaN`), `isInsideWorkLocation` (just inside, just outside, second of two areas, no areas), `TimeZoneSchema` (`UTC`, a corrected letter case, an alias kept, blank, 65 characters, `+08:00`, an unknown name) |
| `settings.test.ts`, endpoints | GET and PUT for admin, 403 for hr, manager and employee; the default without a choice; a choice wins over the default; `null` goes back; missing field, extra key and invalid zones give 400 and change nothing; the audit summaries of 5.8 with the actor as target; the same value again writes no audit entry |
| `settings.test.ts`, effect | in one running app, with a `now` at which the old and new zone have different dates: `companyTimeZone` and `today` in `/auth/me`, PATCH `/profile` and the avatar endpoints; `date` of the attendance and `today` of the dashboard; the `workDate` of a new time in, a created and a corrected entry; the first date allowed for filing leave; cancelling approved leave that starts on the date that is today in only one of the zones; the default year of the balances around New Year |
| `settings.test.ts`, existing data | after a change every stored entry has the same `workDate`, `timeIn` and `timeOut`; an open entry is still `working` and can be timed out; correcting only the time out keeps `workDate`, correcting the time in recomputes it |
| `settings.test.ts`, unknown zone | with a stored `Mars/Base`, requests work in the default zone, GET returns it as `companyTimeZone` with the default as `effectiveTimeZone`, and an admin can replace it |
| `auth.test.ts` | login by email and by username, each in mixed case; cookie attributes, logout, throttle and `Retry-After`; same answer for unknown email, unknown username, wrong and inactive; forced password change; bootstrap admin with the default and a given username, hired on today's date in the stored zone if there is one |
| `auth.test.ts`, throttle | after 3 failures by email and 2 by username, the right password gives 401 `INVALID_CREDENTIALS` by either name, not 429; the sixth attempt with one identifier gives 429, for a known and an unknown one alike; success clears the counters of both names; another account from the same IP is not affected |
| `employees.test.ts` | CRUD, search, every account rule, `USERNAME_TAKEN` on create and PATCH (other case, inactive owner), keeping your own username, login with a changed username, cycle of length 1, 2 and 3 |
| `employees.test.ts`, positions | create and PATCH with a position of another department, another letter case, only the department changed, and both changed to a valid pair; `departmentId` null, empty and missing give 400; `DEPARTMENT_REQUIRED` for a person without a department; PATCH of the phone, and of the stored position and department unchanged, accepted for an older record |
| `managers.test.ts`, the person | `fixed`: other id and `null` refused on POST and PATCH, omitted in PATCH is set, for a new department and for a change to role employee; `choice`: `null` and outsiders refused, a stored outsider survives a phone PATCH and is refused after a department change; `free`: `null`, and a manager from another department; roles manager, hr and admin stay `free` |
| `managers.test.ts`, everyone else | a manager created, moved in, moved out, promoted, demoted, deactivated and reactivated; only active people with role employee in the affected departments move, with `updatedAt` and one audit entry each; nothing moves with several or none left; replacing a manager: refused alone, allowed once a second one is there, refused while the second one reports to the first; a refused change leaves everyone untouched; reactivating an employee with one, several and no department managers |
| `organization.test.ts` | departments and holidays CRUD and conflicts; positions sorted, trimmed, repeated in another case, blank, 50 and 51; `POSITION_IN_USE` for active and inactive holders and for a change of letter case, but not for a holder in another department; a PUT with the same positions in another order writes no audit entry; the audit summaries of 5.8 |
| `leave.test.ts` | day counts, each filing error, reserve and return of days, recount on approval, year limits, no self-approval, second decision 409, 10 parallel requests cannot overdraw |
| `calendar.test.ts` | range edges, order, default scopes, dated and undated announcements |
| `announcements.test.ts` | audiences, manager limited to own department and own posts |
| `attendance.test.ts` | server time only, second time-in 409, parallel time-ins create one entry, past midnight, stale entry, several entries, corrections and overlap |
| `workLocations.test.ts`, CRUD | create, list by name, update, delete; name taken in another case, on POST and PUT; keeping or respelling its own name; limits of each number, strings and extra keys 400; unknown id 404; an unchanged PUT writes nothing; the audit summaries of 5.8 without coordinates |
| `workLocations.test.ts`, the check | for time in and time out and each role: inside, outside, inside the second of two, no position, accuracy 200 accepted and 201 refused, also right at the centre; outside by less than the accuracy is refused; a refusal leaves the database unchanged; state errors come before location errors; with no work location `{}` works and `locationRequired` is false; a malformed position is 400 even then; adding the first and deleting the last one take effect at once; corrections are not checked |
| `dashboard.test.ts`, `audit.test.ts` | per role; no secrets or reasons in the audit log; paging |
| `http.test.ts` | one test per general error code; 415 without a content type; OPTIONS 404; HEAD; unknown route 404 signed out; logging without the query; 500 hides the message (silence `console.error`) |
| `jsonFileDataStore.test.ts` | temporary directory; reopen keeps data; 50 parallel changes; a throwing change alters nothing; invalid file rejected and left untouched; version 1 upgrade: the examples of section 3, the length limit with a suffix, same result on a second open, file unchanged by `open` and version 6 after the first change; version 2 upgrade: everything else kept, `avatarVersion: null` for each employee, inactive ones included, file unchanged by `open` and version 6 after the first change; version 3 upgrade: positions of active and inactive people, spellings that differ by case, a department without employees, an employee without a department; exactly one, several and no managers, an inactive person and a hand-made loop left alone, `updatedAt` kept, no audit entry, file unchanged by `open`; version 4 upgrade: everything else kept, `companyTimeZone: null`, file unchanged by `open` and version 6 after the first change; version 5 upgrade: everything else kept, the chosen zone included, `workLocations: []`, file unchanged by `open`, and an added work location kept on reopen; a chosen zone is kept on reopen; a file with an unknown zone name opens; invalid version 1, 2, 3, 4 or 5 file, version 2 file without usernames, version 3 file without `avatarVersion` or with one that is not a UUID, or with `positions`, version 4 file without `positions` or with `settings`, version 5 file without `settings` or with `workLocations`, version 6 file with a number as zone or without `workLocations`, and unknown version (7) rejected and left untouched |
| `seed.test.ts` | seeded data passes the database schema; every position is in its department's list and every active employee follows `managerRule`; Sofia, not Marco, sees Priya's leave in full; refuses to overwrite and to run in production; `--force` removes the old pictures from the store and resets the time zone setting to `null` |

**Fixtures in `helpers/world.ts`.** Priya (Sales, reports to Marco) and Colin (Engineering, reports to Sofia) do not follow the automatic manager. Keep them: they are inserted directly, as an older file or a hand-edited one could contain them, and visibility reads only the stored `managerId`. Say so in their comments. Any PATCH of theirs, and any change of the managers of their department, can point them to its manager, so tests of the rule itself use people created through the API. Give both departments the positions "Staff" and "Analyst".

### 7.3 Client

Stub `fetch` with `vi.stubGlobal('fetch', vi.fn())`, returning plain objects such as `{ ok: true, status: 200, json: async () => body }`. Render with `MemoryRouter`.

One file per page plus `http.test.ts` (every row of the failure table, the empty 200, `{}` bodies) and `auth.test.tsx` (redirects, ended session, forced password change, API down is not "signed out"). In addition:

- Navigation and page access for each of the four roles. A forbidden page sends no data request.
- Calendar: scope options per role, item texts, pending and half-day marks, `absence` details show no type, requested range covers whole weeks, an outdated response is ignored.
- Leave: field errors send nothing; approve and reject; reject needs a note; buttons follow `canDecide` and `canCancel`.
- Leave, "All requests": the tab exists for hr and admin only; for manager and employee `?tab=all` shows My requests and sends no `scope=company` request. Filters request the right URL. The viewer's own requests are left out. Only rows with `canCancel` have the button. "Keep request" sends nothing; "Cancel request" sends one POST, reloads with the same filters and shows "Leave request cancelled."; a 409 stays inside the dialog. Morning and afternoon requests of one person on one date have different button names.
- Sign in: an email and a username are both sent as `identifier`; empty fields send nothing; the field has `autocomplete="username"`.
- Employees, dependent fields: the field order; "Position" disabled until a department is chosen, then with only its positions; a new department clears a position it lacks and keeps one it has; the hint without positions; an older position stays selectable, and an older record without a department can have its phone changed; errors for a missing department and position. "Manager": filled in and read-only with one department manager, a required choice with several, free with none and for other roles, recomputed when "Department" or "Role" changes, and a stored manager outside the choice must be replaced. Edit sends only changed fields, including an automatic manager that changed. Nothing is sent while the people are not loaded.
- Departments: adding by button and by Enter, which sends nothing; duplicate in another case, blank and too long show the message at the field; "Remove QA Engineer" removes it and focus goes to the input; text left in the input is sent; a refused one sends nothing; `POSITION_IN_USE` keeps the dialog open; the "Positions" column, "None" included.
- Employees: in a free choice, the "Manager" options show position and department, only the position without a department; choosing by mouse and by keyboard; Escape closes the open list and not the dialog; create sends `username`; an edit that changes only the username sends only that; `USERNAME_TAKEN` keeps the dialog open with its values; details show "Username" for a full record and not for a basic one. My profile shows the own username.
- Avatar: initials for one, two and three words; with a version, the exact `src` and an empty `alt`; `fireEvent.error` shows the initials, and a new version tries the image again. In the directory and the details dialog, people with and without a picture; the name button keeps its name.
- My profile: the latest 5 requests, balances and colleagues with the manager first; a block that fails to load leaves the others; "Manage your account" and "Back to profile" switch between the regions and the settings.
- Profile picture (mock `@/lib/avatarImage`, keeping the real `AvatarImageError`): "Upload picture" or "Change picture", and "Remove picture" only with a picture; choosing a file sends one PUT with the mocked base64, shows the status text and changes the image on the page and in the sidebar; both buttons are disabled while pending; an `AvatarImageError` shows its message and sends nothing; `INVALID_IMAGE` shows its message and keeps the old picture; "Keep picture" sends nothing; "Remove" sends one DELETE, shows the initials and moves focus to the `h1`; a failed DELETE stays in the dialog. `user.upload` skips files that `accept` excludes, so use `fireEvent.change` for those.
- `avatarImage.test.ts`: the messages for a wrong type and a file that is too large, before anything is decoded. With stubs for `Image`, object URLs and the canvas: the centred crop of a landscape and a portrait picture, the lower quality steps, the message for an unreadable file, and the URL revoked on success and failure.
- Time card: each state, stale notice, 409 reloads.
- Time card, location (mock `@/lib/geolocation`, keeping the real `GeolocationError`): with `locationRequired` false it sends `{}` and never asks; with true it asks only on the press, shows the waiting text with the button disabled, and sends the position, for time in and time out; a `GeolocationError` shows its message, sends no POST and reloads; `LOCATION_REQUIRED` reloads, and the next press asks; `OUTSIDE_WORK_LOCATION` shows its message; leaving the page while waiting sends nothing.
- `geolocation.test.ts`: every row of the message table, the options passed, and only the three values returned. jsdom has no `navigator.geolocation`; define it in the test and remove it afterwards.
- Work locations: in the navigation for hr and admin only; the explanation and the empty text; field errors, an empty box included, send nothing; numbers are sent as numbers; "Use my current location" fills and rounds the coordinates and sends nothing, and fills nothing when too inaccurate or failed; `WORK_LOCATION_NAME_TAKEN` keeps the dialog open; the extra sentence when deleting the only one.
- Settings (stub `Intl.supportedValuesOf` with a short list and restore it after each test): the link is last for admin and missing for the others, who get "No access" without a request; the server default is first and selected when nothing is stored; groups, "Buenos Aires (Argentina)" and a single "UTC"; a stored zone that is not in the list is shown and selected; the hint follows the choice, with a fixed clock; Save sends the full name, or `null` for the default; an unchanged form sends nothing; after saving, `/auth/me` is loaded again, "Settings saved." appears, and the attendance page shows times in the new zone without a reload; a 400 shows at the field and keeps the choice; the alert for a zone the server does not know. Without `supportedValuesOf`: the text field with the stored name, blank sends `null`, an unknown name shows the message and sends nothing.
- Dialogs: name and description, Escape cancels, locked while pending, failure stays inside, focus returns. Opening one logs no `console.error` or `console.warn`.

#### Testing with Radix in jsdom

- While a dialog is open, the page behind is `aria-hidden`: query inside the dialog, or pass `{ hidden: true }`. `queryByRole('alert')` returning `null` proves nothing about the page then.
- Radix sets `pointer-events: none` on `body`, so `user.click` on the page behind throws. Simulate an overlay click with `fireEvent.pointerDown(document.body)`, after one timer tick.
- Radix moves focus in a timer; use `waitFor`. Use exact button names, within the dialog.
- jsdom applies no Tailwind styles and has no `matchMedia`. It has no canvas, does not load images and has no `URL.createObjectURL`.

**Manual check in a browser**, against the production build: 360 px and desktop widths without page scrolling, keyboard only, reduced motion, contrast, and the calendar as each of the four demo users. Also upload a landscape JPEG, a phone photo taken upright, a transparent PNG and a WebP, and a text file renamed to `.jpg`; check the avatars in both themes; then sign out, sign in as another user in the same browser, and check in the network panel that every picture request goes to the server (200 or 304). For the location: on `localhost`, add a work location with "Use my current location", time in, then simulate another place in the browser's developer tools and check that time out is refused; block the permission and check the message.

### 7.4 Verification commands

Run in both `server/` and `client/`, with `node -v` printing `v14.21.3` (section 8.3). All must exit with code 0, and both lockfiles must have `lockfileVersion` 1. Both type-check `shared/src` as part of their program, so `shared/` needs no commands of its own.

```
npm ci
npm ls vite
npm ls zod
npm run lint
npm run typecheck
npm test
npm run build
```

`npm ls` must show only Vite 4.x and a single Zod version. `npm test` must report tests as run.

### 7.5 Smoke test of the built application

1. In `server/`, run `npm run build`, set `DATA_FILE` to a temporary path, then `npm run seed` and `npm start`. This proves that `@app/shared` and `zod` resolve under plain Node.
2. Sign in with an email, sign out, sign in with the username, time in, upload a picture, stop the server, start it again with the same `DATA_FILE`: the session, the entry and the picture are still there.
3. In `client/`, run `npm start` and sign in through `http://localhost:4180`. Check that `http://localhost:4180/api/v1/auth/me` works with the cookie through the proxy.
4. Stop both, then run `npm run dev` in both and load `http://localhost:5180/login` in a browser. The page must render, which proves that `fs.allow` and the alias are right. `/@fs/<absolute path>/server/data/hris.json` must give 403.
5. Stop every process and delete the temporary file and its `.avatars` directory.

---

## 8. Packages and Versions

Use these exact versions, without `^` or `~`. Commit the lockfiles. Both packages have the scripts `dev`, `build`, `start`, `lint`, `typecheck` and `test`.

### 8.1 `server/package.json`

```json
{
  "name": "hris-server",
  "version": "1.0.0",
  "private": true,
  "engines": { "node": ">=14.18.0" },
  "scripts": {
    "clean": "node -e \"require('fs').rmSync('dist',{recursive:true,force:true})\"",
    "link-shared": "node scripts/link-shared.cjs",
    "dev": "npm run clean && npm run link-shared && tsc-watch -p tsconfig.build.json --onSuccess \"node dist/server/src/index.js\"",
    "build": "npm run clean && tsc -p tsconfig.build.json && npm run link-shared",
    "start": "node dist/server/src/index.js",
    "seed": "node dist/server/src/seed.js",
    "lint": "eslint --no-eslintrc -c .eslintrc.cjs --max-warnings 0 --ext .ts src tests vitest.config.ts ../shared/src",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --passWithNoTests"
  },
  "dependencies": {
    "express": "4.22.3",
    "zod": "3.23.8"
  },
  "devDependencies": {
    "@types/express": "4.17.21",
    "@types/node": "14.18.63",
    "@types/supertest": "6.0.2",
    "@typescript-eslint/eslint-plugin": "5.62.0",
    "@typescript-eslint/parser": "5.62.0",
    "eslint": "8.57.1",
    "supertest": "6.3.4",
    "tsc-watch": "6.2.1",
    "typescript": "5.4.5",
    "vite": "4.5.14",
    "vitest": "0.34.6"
  }
}
```

No `cookie-parser` or rate-limit package: parsing one cookie and counting failures are a few lines each.

### 8.2 `client/package.json`

```json
{
  "name": "hris-client",
  "version": "1.0.0",
  "private": true,
  "engines": { "node": ">=14.18.0" },
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "start": "vite preview",
    "lint": "eslint --max-warnings 0 --ext .ts,.tsx src tests vite.config.ts",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --passWithNoTests"
  },
  "dependencies": {
    "@radix-ui/react-alert-dialog": "1.2.5",
    "@radix-ui/react-dialog": "1.3.5",
    "@radix-ui/react-label": "2.1.23",
    "@radix-ui/react-slot": "1.5.6",
    "class-variance-authority": "0.7.1",
    "clsx": "2.1.1",
    "lucide-react": "0.577.0",
    "react": "18.2.0",
    "react-dom": "18.2.0",
    "react-router-dom": "6.30.3",
    "tailwind-merge": "2.6.2",
    "zod": "3.23.8"
  },
  "devDependencies": {
    "@testing-library/dom": "9.3.4",
    "@testing-library/jest-dom": "6.4.2",
    "@testing-library/react": "14.3.1",
    "@testing-library/user-event": "14.5.2",
    "@types/node": "14.18.63",
    "@types/react": "18.2.79",
    "@types/react-dom": "18.2.25",
    "@typescript-eslint/eslint-plugin": "5.62.0",
    "@typescript-eslint/parser": "5.62.0",
    "@vitejs/plugin-react": "4.2.1",
    "autoprefixer": "10.7.1",
    "eslint": "8.57.1",
    "eslint-plugin-react-hooks": "4.6.2",
    "jsdom": "20.0.3",
    "postcss": "8.5.35",
    "tailwindcss": "3.4.19",
    "tailwindcss-animate": "1.0.7",
    "typescript": "5.4.5",
    "vite": "4.5.14",
    "vitest": "0.34.6"
  }
}
```

### 8.3 Checks when installing

**Check Node first.** `node -v` must print `v14.21.3` and `npm -v` `6.14.18` before you install, test or build. The shell on this machine sometimes starts with another version. In Git Bash, run `export PATH="/c/Users/Asus/.nvm/versions/node/v14.21.3/bin:$PATH"` and check again.

**Lockfiles must be written by npm 6**, so `package-lock.json` in both packages has `"lockfileVersion": 1`. A client lockfile written by a newer npm made `npm ci` fail. If the version is 2 or 3, delete `node_modules` and `package-lock.json`, run `npm install` with npm 6, and commit the result only after `npm ci` passes.

**Radix dialogs are held back:** `@radix-ui/react-dialog` stays at 1.3.5 and `@radix-ui/react-alert-dialog` at 1.2.5. Versions 1.3.8 and 1.2.8 pull in a dependency that uses `??=`, which Node 14 cannot parse, so the tests crash. `react-router-dom` stays on 6.x; version 7 needs Node 20.

Before changing a pin, run `npm view <pkg>@<version> version engines`. Stay **in the same major** (same minor for Vitest), confirm that the version allows Node 14.21.3, and report the change. `zod`, `typescript`, `vite` and `vitest` must be identical in both packages.

**Vite must be a direct dev dependency of `server/` too.** Vitest 0.34 accepts Vite 3, 4 or 5, so without the pin npm would install Vite 5, which does not run on Node 14. After installing, `npm ls vite` must show only 4.x in both packages. If a nested 5.x appears, delete `node_modules` and the lockfile, run `npm install --save-dev --save-exact vite@4.5.14` first, then `npm install`.

- Investigate any `notsup` or `Unsupported engine` warning that names a package loaded by our code or tooling.
- No engine field is not proof. Vitest loads packages directly in Node 14, which cannot parse newer syntax such as `??=`. Confirm that `npm test` and `npm run build` both work. If one package fails, use the nearest older version in the same major and report it.
- ESLint stays on 8.x and `@typescript-eslint` on 5.x. ESLint 9 and `@typescript-eslint` 6 do not support Node 14. The server's `lint` script also covers `shared/src`.
- Tailwind stays on 3.x. Version 4 does not support this Node version.
- If tests become much slower because `lucide-react` loads every icon file, add an alias under `test` in `vite.config.ts` from `lucide-react` to `node_modules/lucide-react/dist/cjs/lucide-react.js`, after checking that the file exists, and report it.

---

## 9. Build Configuration and `shared/`

Both packages compile the TypeScript source in `shared/src` directly and import it **only as `@app/shared`**, in code and tests. There is no npm package behind that name, no symlink and nothing to publish: each tool is told where it is. All paths are relative to the package, so a fresh git worktree works after `npm install` in `server/` or `client/`.

`shared/src/*.ts` imports `zod`, but there is no `node_modules` above `shared/`. Each tool also needs to be told to use the consuming package's copy:

| Context | `@app/shared` | `zod` from `shared/src` |
|---|---|---|
| Typecheck, both packages | `paths` to `../shared/src/index.ts` | `paths` to `./node_modules/zod`; applies to every file in the program |
| Server dev, build, start, seed (plain Node) | `dist/node_modules/@app/shared`, written by `link-shared.cjs` | `rootDir: ".."` emits `server/dist/shared/src/*.js`, from which Node finds `server/node_modules/zod` |
| Server tests | `resolve.alias` | `resolve.dedupe` resolves from the Vite root (`server/`) |
| Client dev, build, tests | `resolve.alias` | `resolve.dedupe` resolves from the Vite root (`client/`) |

Each running program then contains exactly one copy of Zod. Do not use `ts-node`, `tsx` or similar for the server: they run `shared/src/*.ts` in place, where neither name resolves.

If `dedupe` fails in practice, replace it with the alias `zod: path.resolve(__dirname, 'node_modules/zod')` and report it.

### 9.1 `server/tsconfig.json` (typecheck and editor)

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020"],
    "module": "CommonJS",
    "moduleResolution": "node",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "esModuleInterop": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "types": ["node"],
    "paths": {
      "@app/shared": ["../shared/src/index.ts"],
      "zod": ["./node_modules/zod"]
    },
    "noEmit": true
  },
  "include": ["src", "tests", "vitest.config.ts"]
}
```

Do not add `baseUrl`. Express identifies error middleware by its four parameters; name unused ones with a leading underscore.

### 9.2 `server/tsconfig.build.json` (emit)

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": false,
    "rootDir": "..",
    "outDir": "dist",
    "sourceMap": true
  },
  "include": ["src"]
}
```

### 9.3 `server/scripts/link-shared.cjs`

`tsc` leaves `require("@app/shared")` unchanged in its output. This script writes a two-file package that Node finds by its normal lookup, because `dist/node_modules` lies above `dist/server/src`:

```js
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '../dist/node_modules/@app/shared');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(
  path.join(dir, 'package.json'),
  JSON.stringify({ name: '@app/shared', version: '0.0.0', main: 'index.js' }),
);
fs.writeFileSync(path.join(dir, 'index.js'), "module.exports = require('../../../shared/src');\n");
```

```
server/dist/server/src/index.js                   entry point, requires @app/shared
server/dist/node_modules/@app/shared/index.js     requires ../../../shared/src
server/dist/shared/src/index.js                   requires zod, found in server/node_modules
```

`dist` can therefore not be moved away from `server/node_modules`.

### 9.4 `server/vitest.config.ts`

```ts
import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@app/shared': path.resolve(__dirname, '../shared/src/index.ts') },
    dedupe: ['zod'],
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
```

### 9.5 `client/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "esModuleInterop": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "types": ["vite/client", "node"],
    "paths": {
      "@app/shared": ["../shared/src/index.ts"],
      "zod": ["./node_modules/zod"],
      "@/*": ["./src/*"]
    },
    "noEmit": true
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

### 9.6 `client/vite.config.ts`

```ts
import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

function readPort(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a port number from 1 to 65535`);
  }
  return port;
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@app/shared': path.resolve(__dirname, '../shared/src/index.ts'),
      '@': path.resolve(__dirname, 'src'),
    },
    dedupe: ['zod', 'react', 'react-dom'],
  },
  optimizeDeps: { include: ['zod'] },
  server: {
    port: readPort('CLIENT_PORT', 5180),
    strictPort: true,
    proxy: { '/api': process.env.API_PROXY_TARGET || 'http://127.0.0.1:4100' },
    // Only these two directories, so that server/data is never served.
    fs: { allow: [__dirname, path.resolve(__dirname, '../shared')] },
  },
  preview: { port: readPort('CLIENT_PREVIEW_PORT', 4180), strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 15000,
    restoreMocks: true,
    unstubGlobals: true,
  },
});
```

`vite preview` inherits `server.proxy`, so `npm start` in `client/` also reaches the API. The alias `@` matches only `@` and `@/...`, so `@app/shared` and `@radix-ui/*` are not affected by it.

### 9.7 `client/tests/setup.ts`

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The first page of a file can take over a second to appear on a busy machine.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
```

Vitest globals are off in both packages. Import `describe`, `it`, `expect` and `vi` from `vitest`. If a jsdom gap appears, frontend adds the smallest stub to this file and reports it.

### 9.8 Tailwind and shadcn/ui

The shadcn CLI needs Node 20 and cannot run here. Write the components by hand in `client/src/components/ui/`, following shadcn's **new-york** style in its **Tailwind v3, React 18** version, with `React.forwardRef`. Do not copy the current Tailwind v4 versions, which use `data-slot` attributes and `oklch` colors. Inside `client/src`, use `@/` for imports from another directory and `./` within the same one.

`client/components.json`

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": false,
  "tsx": true,
  "tailwind": {
    "config": "tailwind.config.cjs",
    "css": "src/styles.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "iconLibrary": "lucide"
}
```

`client/postcss.config.cjs`

```js
module.exports = {
  plugins: { tailwindcss: {}, autoprefixer: {} },
};
```

`client/tailwind.config.cjs`

```js
const token = (name) => `hsl(var(--${name}))`;
const status = (name) => ({
  DEFAULT: token(name),
  subtle: token(`${name}-subtle`),
  strong: token(`${name}-strong`),
});
const pair = (name) => ({ DEFAULT: token(name), foreground: token(`${name}-foreground`) });

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: token('border'),
        input: token('input'),
        ring: token('ring'),
        background: token('background'),
        foreground: token('foreground'),
        primary: { ...pair('primary'), hover: token('primary-hover') },
        secondary: pair('secondary'),
        success: status('success'),
        warning: status('warning'),
        destructive: { ...pair('destructive'), ...status('destructive') },
        muted: pair('muted'),
        accent: pair('accent'),
        popover: pair('popover'),
        card: pair('card'),
      },
      ringOffsetColor: { DEFAULT: token('background') },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
```

Tailwind finds classes by scanning source text, so write class names in full. Never build them from parts, as in `badge-${status}`. Use the theme tokens, not Tailwind's own colours, so that both themes work without `dark:` variants. Statuses have three shades: `success`, `warning` and `destructive` for borders, `-subtle` for fills, and `-strong` for text and solid buttons, for example `border-success bg-success-subtle text-success-strong`. The page is `bg-background`; panels, fields and dialogs are `bg-card` or `bg-popover`.

`client/src/styles.css`

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    color-scheme: light;
    /* Surfaces */
    --background: 210 40% 98%;
    --foreground: 222 47% 11%;
    --card: 0 0% 100%;
    --card-foreground: 222 47% 11%;
    --popover: 0 0% 100%;
    --popover-foreground: 222 47% 11%;
    --muted: 210 40% 96%;
    --muted-foreground: 215 16% 47%;
    --accent: 210 40% 96%;
    --accent-foreground: 222 47% 11%;

    /* Brand */
    --primary: 221 83% 53%;
    --primary-hover: 224 76% 48%;
    --primary-foreground: 210 40% 98%;
    --secondary: 210 40% 96%;
    --secondary-foreground: 222 47% 11%;

    /* Lines */
    --border: 214 32% 91%;
    --input: 215 16% 55%; /* darker than --border: field outlines need 3:1 */
    --ring: 221 83% 53%;

    /* Statuses: base for borders, subtle for fills, strong for text and solid buttons */
    --success: 160 84% 39%;
    --success-subtle: 152 81% 96%;
    --success-strong: 163 94% 24%;
    --warning: 38 92% 50%;
    --warning-subtle: 48 100% 96%;
    --warning-strong: 26 90% 37%;
    --destructive: 0 84% 60%;
    --destructive-subtle: 0 86% 97%;
    --destructive-strong: 0 72% 45%;
    --destructive-foreground: 210 40% 98%; /* on strong */

    --radius: 0.5rem;
  }

  .dark {
    color-scheme: dark;
    --background: 222 47% 7%;
    --foreground: 210 40% 98%;
    --card: 222 47% 11%;
    --card-foreground: 210 40% 98%;
    --popover: 222 47% 11%;
    --popover-foreground: 210 40% 98%;
    --muted: 217 33% 17%;
    --muted-foreground: 215 20% 65%;
    --accent: 217 33% 17%;
    --accent-foreground: 210 40% 98%;

    --primary: 217 91% 60%;
    --primary-hover: 213 94% 68%;
    --primary-foreground: 222 47% 11%;
    --secondary: 217 33% 17%;
    --secondary-foreground: 210 40% 98%;

    --border: 217 33% 17%;
    --input: 215 16% 47%;
    --ring: 217 91% 60%;

    --success: 158 64% 52%;
    --success-subtle: 163 88% 12%;
    --success-strong: 158 64% 52%;
    --warning: 43 96% 56%;
    --warning-subtle: 32 81% 14%;
    --warning-strong: 43 96% 56%;
    --destructive: 0 91% 71%;
    --destructive-subtle: 0 63% 15%;
    --destructive-strong: 0 91% 71%;
    --destructive-foreground: 222 47% 11%;
  }

  * {
    @apply border-border;
  }

  body {
    @apply bg-background text-foreground antialiased;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

The base status shades miss WCAG AA as light-mode text, so never use them for text. `--input` is darker than `--border` so that field outlines reach 3:1.

`client/src/lib/utils.ts`

```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

**Components.** Follow shadcn except where this table says otherwise.

| File | Notes |
|---|---|
| `button.tsx` | variants `default`, `destructive`, `outline`, `secondary`, `ghost`, `link`; sizes `default`, `sm`, `lg`, `icon`; `asChild` through `Slot`. Defaults to `type="button"`, so submit buttons say `type="submit"` |
| `card.tsx` | `CardTitle` is a `div`; put the real heading inside it |
| `input.tsx`, `textarea.tsx` | `text-base md:text-sm`, which avoids zoom on focus in iOS; destructive border on `aria-invalid="true"` |
| `native-select.tsx` | a real `<select>` with `appearance-none` and an `aria-hidden` `ChevronDown` that ignores pointer events; forwards its ref and all props to the `<select>` |
| `label.tsx` | Radix Label, linked with `htmlFor` |
| `badge.tsx` | variants `default`, `secondary`, `destructive`, `outline` |
| `alert.tsx` | variants `default`, `destructive`; the element has `role="alert"`, so use it only for errors and never nest it |
| `skeleton.tsx` | `animate-pulse` on a muted background |
| `dialog.tsx` | corner button with `X` icon and `sr-only` "Close", after the children so that it is not focused first; `DialogContent` takes `closeDisabled`; `max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto`; no closing animation |
| `alert-dialog.tsx` | no closing animation |

Use Radix only for Dialog, AlertDialog, Label and Slot. Selects, checkboxes, dates and times stay native.

---

## 10. Running

| Process | Command | Address |
|---|---|---|
| API, development | `npm run dev` in `server/` | http://127.0.0.1:4100 |
| UI, development | `npm run dev` in `client/` | http://localhost:5180 |
| API, built | `npm run build`, then `npm start` in `server/` | http://127.0.0.1:4100 |
| UI, built | `npm run build`, then `npm start` in `client/` | http://localhost:4180 |

The browser only calls relative `/api/v1/...` URLs through the Vite proxy, so CORS is not needed. Ports 4000 and 5173 are taken by other software on this machine.

**HTTPS for the location check.** Browsers share a position only in a secure context: HTTPS, or `localhost` on the same machine. Opened from a phone or another computer as `http://<address>`, the app works but cannot get a position, so nobody there can time in or out once a work location exists. Put an HTTPS reverse proxy in front before adding one, and set `COOKIE_SECURE=true`. The proxy must not send a `Permissions-Policy` header that turns `geolocation` off.

Server environment variables, read from the process environment (no `.env` loader) and validated with Zod in `config.ts`. Invalid values log an error and exit with code 1.

| Variable | Default | Rule |
|---|---|---|
| `PORT` | `4100` | integer 1 to 65535 |
| `HOST` | `127.0.0.1` | non-empty |
| `DATA_FILE` | `data/hris.json` | non-empty; resolved against `process.cwd()`, which npm scripts set to `server/`. Profile pictures are in `<DATA_FILE>.avatars` beside it |
| `COMPANY_TIMEZONE` | the server's own zone | IANA name accepted by `isValidTimeZone`. Only the default: a zone that an admin has chosen in Settings wins over it |
| `SESSION_TTL_HOURS` | `12` | integer 1 to 168 |
| `COOKIE_SECURE` | `false` | `true` or `false`; must be `true` behind HTTPS. Log a warning when `NODE_ENV=production` and it is `false` |
| `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | unset | all three or none; same rules as creating an employee |
| `BOOTSTRAP_ADMIN_USERNAME` | `admin` | `UsernameSchema`; used only together with the three above |

Client variables, read by `vite.config.ts`: `CLIENT_PORT` (5180), `CLIENT_PREVIEW_PORT` (4180), `API_PROXY_TARGET` (`http://127.0.0.1:4100`). In PowerShell: `$env:PORT = '4200'; npm start`.

`index.ts` logs the listening address, and exits with code 1 on a listen error. On `SIGINT` or `SIGTERM` it closes the HTTP server and exits.

### First admin

On start, if there is **no active admin** and the bootstrap variables are set, create one with position "Administrator", no department or manager (the only way a new record has no department), hired today (in the effective company zone) and `mustChangePassword: true`. Log the email and username, never the password. If the email or the username is already used, log which variable to change and exit with code 1. If an active admin exists, ignore the variables. With neither an admin nor the variables, log a warning that names them and start anyway. This creation writes no audit entry.

### Demo data

`npm run build`, then `npm run seed` in `server/`, with the server stopped. It never runs by itself. It refuses with exit code 1 when `NODE_ENV=production`, always, and when the data file already has employees, unless called as `npm run seed -- --force`, which replaces everything, including the settings: the company time zone is the server default afterwards, and the dates are computed in it. It prints the logins, each with username and email, and the password.

Demo accounts have no pictures (`avatarVersion: null`). With `--force`, `seedDatabase` remembers the `avatarVersion`s it replaces inside its `mutate` and, once that has succeeded, removes each from `store.avatars`; a failure there is logged and does not fail the seed.

Sign in with the username or the email. All demo passwords are `DemoPass123!`, with `mustChangePassword: false`.

| Username | Email | Name | Role | Department | Manager |
|---|---|---|---|---|---|
| `admin` | `admin@example.com` | Ada Santos | admin | People Operations | - |
| `hr` | `hr@example.com` | Hana Reyes | hr | People Operations | Ada Santos |
| `manager` | `manager@example.com` | Marco Cruz | manager | Engineering | Ada Santos |
| `employee` | `employee@example.com` | Elena Garcia | employee | Engineering | Marco Cruz |
| `ben` | `ben@example.com` | Ben Tan | employee | Engineering | Marco Cruz |
| `priya` | `priya@example.com` | Priya Shah | employee | Sales | Sofia Lim |
| `sofia` | `sofia@example.com` | Sofia Lim | manager | Sales | Ada Santos |
| `sam` | `sam@example.com` | Sam Ortiz | employee | Sales | Sofia Lim |
| `former` | `former@example.com` | Felix Former | employee, inactive | Sales | Sofia Lim |

Positions, those that nobody holds in italics:

| Department | Positions |
|---|---|
| Engineering | *DevOps Engineer*, Engineering Manager, *Product Designer*, QA Engineer, Software Engineer |
| People Operations | HR Specialist, HRIS Administrator, *Recruiter* |
| Sales | Account Executive, Sales Manager, *Sales Representative*, Solutions Engineer |

Dates are relative to the day of seeding, on working days, and obey the leave rules. If a date would cross into another year, move the request so that it stays within one.

- **Leave:** approved vacation for Ben covering today or the next working day; pending vacation for Elena and pending sick leave for Priya; approved leave for Sam next week; one rejected with a note; one half day. This shows every calendar difference: Elena sees Ben only as "On leave", Marco sees Ben and Elena in full, Sofia sees Priya and Sam.
- **Holidays:** New Year's Day, Labor Day (May 1) and Christmas Day of this and next year. **Announcements:** one for everyone with dates, one for Engineering, one for the roles manager and hr, one without dates.
- **Attendance:** closed entries for the last five working days for Marco, Elena, Ben and Sam, and one stale entry for Sam.
- **Work locations:** none, so that the demo works from anywhere.
