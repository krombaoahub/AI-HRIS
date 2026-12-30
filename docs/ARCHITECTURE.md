# System Architecture & API Specification

> **Source of Truth:** Updated by `@architect` before implementation.
> **Rules:** `@backend` and `@frontend` must match these exact endpoints, Zod schemas, and JSON shapes.
> If this document and `shared/` disagree on a schema, `shared/` wins.

**Feature:** a task tracker that can list (filtered by status and priority), get, create, partially update and delete tasks.

**Out of scope:** authentication, users, pagination, search, custom sorting, CORS, and serving the client from Express.

---

## 1. Tech Stack & Conventions

- **Frontend:** React + TypeScript (Vite) in `client/`
- **Backend:** Node.js + Express + TypeScript in `server/`
- **Shared types and schemas:** `shared/`, imported as source by both packages (section 9). Nothing is duplicated.
- **Validation:** Zod for `req.body`, `req.query` and `req.params`
- **Base API prefix:** `/api/v1`
- **TypeScript:** `strict: true`. Do not use `any`, `@ts-ignore` or `@ts-nocheck`.

### Platform constraints

The machine has **Node 14.21.3 and npm 6.14.18**, and neither will be upgraded.

- npm 6 has no workspaces, does not install peer dependencies and ignores `overrides`. Peers are listed explicitly in section 8.
- Node 14 has no global `fetch`, `Response`, `Headers` or `structuredClone`, and no `Array.prototype.at` or `String.prototype.replaceAll`. Browser code may use `fetch`; server code and tests may not rely on it.
- No packages that compile native code.

### Standard error response

Every non-2xx API response has exactly these four keys, all required, and `status` equals the HTTP status:

```json
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "title: Title is required; dueDate: Due date must be a valid date in YYYY-MM-DD format",
  "details": [
    { "field": "title", "message": "Title is required" },
    { "field": "dueDate", "message": "Due date must be a valid date in YYYY-MM-DD format" }
  ]
}
```

Every code other than `VALIDATION_ERROR` has an empty `details` array:

```json
{ "status": 404, "code": "TASK_NOT_FOUND", "message": "Task not found", "details": [] }
```

| Code | Status | When | Message |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod rejects the body, query or params | from `formatValidationMessage` |
| `INVALID_JSON` | 400 | body is not parseable, or is a top-level primitive | `Request body is not valid JSON` |
| `BAD_REQUEST` | 400 | any other 4xx raised by Express or its parser, such as the malformed URL `/api/v1/tasks/%ZZ` | `The request could not be processed` |
| `TASK_NOT_FOUND` | 404 | valid id, no such task | `Task not found` |
| `ROUTE_NOT_FOUND` | 404 | no matching route, any method, inside or outside `/api/v1` | `Route not found` |
| `PAYLOAD_TOO_LARGE` | 413 | body over the limit | `Request body is too large` |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | POST or PATCH body that is not `application/json`, or has an unsupported charset or encoding | `Content-Type must be application/json` |
| `INTERNAL_ERROR` | 500 | anything unexpected | `An unexpected error occurred` |

**Validation detail.** `details` has one `{ field, message }` entry per Zod issue, in Zod's order, built by `toErrorDetails`. `field` is the dotted path. Problems with the object as a whole use `body`, `query` or `params`, for example `{ "field": "body", "message": "Unrecognized key(s) in object: 'foo'" }`.

`message` is the human-readable summary of the same entries, written as `<field>: <reason>` and joined by `; `. `formatValidationMessage` derives it from `toErrorDetails`, so the two always agree. Clients that need individual fields must read `details` and never parse `message`.

One input can produce several entries: a PATCH of `{"foo":1}` reports both the unknown key and the missing fields. Tests should check that the relevant entry is present, not compare the whole array or message.

500 responses never include the original message or stack. The server logs them with `console.error`.

---

## 2. Folder & Layer Structure

```
my-fullstack-app/
  docs/ARCHITECTURE.md
  shared/                      no package.json, tsconfig.json or node_modules here
    index.ts                   re-exports task.ts and error.ts
    task.ts                    task, request and response schemas; inferred types
    error.ts                   error codes, error schemas, validation error helpers
  server/
    package.json  package-lock.json  .npmrc  .gitignore
    tsconfig.json  tsconfig.build.json  vitest.config.ts
    src/
      index.ts                 entry: config, repository, listen
      app.ts                   createApp(deps)
      config.ts                environment parsing
      shared.ts                export * from '../../shared';
      routes/taskRoutes.ts
      controllers/taskController.ts
      services/taskService.ts
      repositories/taskRepository.ts          interface
      repositories/inMemoryTaskRepository.ts
      repositories/jsonFileTaskRepository.ts
      middleware/errorHandler.ts              notFoundHandler, errorHandler
      middleware/requestLogger.ts
      middleware/requireJson.ts
      utils/appError.ts  utils/asyncHandler.ts  utils/parseRequest.ts
    tests/*.test.ts
    data/tasks.json            created at runtime, git-ignored
  client/
    package.json  package-lock.json  .npmrc  .gitignore
    index.html  tsconfig.json  vite.config.ts
    components.json  tailwind.config.cjs  postcss.config.cjs
    src/
      main.tsx  App.tsx
      styles.css               Tailwind layers and shadcn design tokens
      labels.ts                display labels for status and priority
      shared.ts                export * from '../../shared';
      lib/utils.ts             cn()
      api/http.ts              request wrapper, ApiRequestError
      api/tasks.ts             one function per endpoint the UI uses
      hooks/useTasks.ts
      components/TaskFilters.tsx  TaskForm.tsx  TaskList.tsx  TaskItem.tsx  StatusBadge.tsx
      components/EditTaskDialog.tsx  DeleteTaskDialog.tsx
      components/ui/           shadcn components: alert.tsx  alert-dialog.tsx  badge.tsx  button.tsx
                               card.tsx  dialog.tsx  input.tsx  label.tsx  native-select.tsx
                               skeleton.tsx  textarea.tsx
      pages/TasksPage.tsx
    tests/setup.ts             owned by frontend
    tests/*.test.ts(x)
```

Ownership: backend owns `server/`, frontend owns `client/`, QA owns `*.test.ts` and `*.test.tsx`. Backend and frontend must deliver a working test runner, including config and `client/tests/setup.ts`, because QA only writes test files.

- `.npmrc` in both packages: `save-exact=true`
- `server/.gitignore`: `node_modules`, `dist`, `data`
- `client/.gitignore`: `node_modules`, `dist`

### Backend layers

| Layer | Responsibility | Must not |
|---|---|---|
| `routes/` | map method and path to a controller through `asyncHandler` | contain logic |
| `controllers/` | validate with `parseRequest`, call the service, set status and headers, wrap results in `{ data }` | touch the repository |
| `services/` | ids, timestamps, merging, `TASK_NOT_FOUND` | know about Express |
| `repositories/` | storage, filtering, ordering | know about HTTP |

```ts
// utils/appError.ts: status comes from ERROR_STATUS[code]
class AppError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly details: ErrorDetail[] = [])
}

// utils/parseRequest.ts: on failure throws
// AppError('VALIDATION_ERROR', formatValidationMessage(error, location), toErrorDetails(error, location))
function parseRequest<S extends z.ZodTypeAny>(
  schema: S, value: unknown, location: RequestLocation): z.output<S>;

// repositories/taskRepository.ts
interface TaskRepository {
  findAll(filter: TaskListQuery): Promise<Task[]>;            // filtered and ordered per section 5
  findById(id: string): Promise<Task | null>;
  create(task: Task): Promise<Task>;
  update(id: string, apply: (current: Task) => Task): Promise<Task | null>;
  delete(id: string): Promise<boolean>;                       // false if absent
}

// repositories/inMemoryTaskRepository.ts
class InMemoryTaskRepository implements TaskRepository { constructor(initial?: Task[]) }

// repositories/jsonFileTaskRepository.ts
class JsonFileTaskRepository implements TaskRepository {
  static open(filePath: string): Promise<JsonFileTaskRepository>;
}

// middleware/requestLogger.ts
function requestLogger(log: (line: string) => void): express.RequestHandler;

// app.ts: does not listen
interface AppDependencies {
  taskRepository: TaskRepository;
  now?: () => Date;                     // default: () => new Date()
  generateId?: () => string;            // default: crypto.randomUUID
  logRequest?: (line: string) => void;  // default: omitted, no request logging
}
function createApp(deps: AppDependencies): express.Express;
```

- `update` takes a function so that reading and writing happen as one step, and concurrent PATCHes cannot lose each other's changes.
- Repositories return copies. Changing a returned object must not change stored state.
- `crypto.randomUUID` exists at runtime in Node 14.17+. If `@types/node@14.18.63` lacks its type, use `uuid@9.0.1` with `@types/uuid@9.0.8` instead, and report it.
- Use unprefixed built-in imports, for example `import { promises as fs } from 'fs'`.

### `createApp` order

1. `app.disable('x-powered-by')`, `app.disable('etag')`, `app.set('query parser', 'simple')`.
2. `requestLogger(deps.logRequest)`, only if `logRequest` was given. It comes before all other middleware so that errors and unknown routes are logged too.
3. On `/api/v1`: middleware that sets `Cache-Control: no-store`.
4. On `/api/v1/tasks`: `requireJson`, then `express.json({ limit: '100kb' })`, then the task router.
5. `notFoundHandler`, which passes on `AppError('ROUTE_NOT_FOUND', 'Route not found')`.
6. `errorHandler`, last.

`requestLogger` writes one line when the response emits `finish`, in the form `<method> <path> <status> <duration>ms`, for example `GET /api/v1/tasks 200 3.2ms`.

- The path is `req.originalUrl` up to the first `?`. Never log the query string, headers or body.
- The duration is measured with `process.hrtime.bigint()` and shown with one decimal.
- `index.ts` passes `logRequest: (line) => console.log(line)`. Tests omit it and stay quiet. It adds no dependency.

`requireJson` acts on POST and PATCH only. A request without a body continues, and its body is then validated as `{}`, so a PATCH without a body gives 400 `VALIDATION_ERROR`, not 415. Otherwise it fails with 415 when `req.is('application/json') === false`.

`Content-Length: 0` counts as no body, whatever the `Content-Type`. Check for it explicitly before calling `req.is`, which returns `null` when there are no body headers at all but `false` for `Content-Length: 0`.

`taskRoutes.ts` has an explicit OPTIONS handler for `/` and `/:id` that passes on `ROUTE_NOT_FOUND`, without validating the id. Without it, Express answers OPTIONS itself with 200.

`errorHandler` treats the error as `unknown` and narrows it with type guards:

1. `AppError`: use its code, message and details.
2. `type === 'entity.parse.failed'`: `INVALID_JSON`.
3. `type === 'entity.too.large'`: `PAYLOAD_TOO_LARGE`.
4. numeric `status` 415: `UNSUPPORTED_MEDIA_TYPE`.
5. any other numeric `status` from 400 to 499: `BAD_REQUEST`.
6. otherwise: log it and return `INTERNAL_ERROR`.

Cases 2 to 6 use the fixed messages from section 1 and `details: []`.

If `res.headersSent` is true, call `next(err)` instead.

---

## 3. Data Models & Database Schema

### `Task`

| Field | Type | Constraints | Set by |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID v4) | primary key | server |
| `title` | `string` | trimmed, 1 to 120 characters | client, required |
| `description` | `string` | trimmed, 0 to 2000 characters, never null | client, default `""` |
| `status` | `'pending' \| 'in_progress' \| 'done'` | | client, default `'pending'` |
| `priority` | `'low' \| 'medium' \| 'high'` | | client, default `'medium'` |
| `dueDate` | `string \| null` | real calendar date, `YYYY-MM-DD` | client, default `null` |
| `createdAt` | `string` | ISO 8601 UTC with milliseconds, `2026-12-28T12:00:00.000Z` | server |
| `updatedAt` | `string` | same format; equals `createdAt` on creation | server |

- Length is JavaScript `string.length`, measured after trimming.
- `dueDate` is a date with no time or time zone. Past dates are allowed. Never convert it through a local-time `Date`; display the string as is.

### Persistence: one JSON file

```json
{ "version": 1, "tasks": [] }
```

`JsonFileTaskRepository` is used by the running server, `InMemoryTaskRepository` by API tests.

- `open` creates the parent directory if needed. A missing file means no tasks, and the file is first written on the first change.
- Validate existing content with a server-local Zod schema: `version` literal 1, `tasks` an array of `TaskSchema`. If the file is unreadable or invalid, `open` rejects, `index.ts` logs the path and reason and exits with code 1, and **the file is left untouched**.
- Reads come from memory. Changes run one at a time through a promise queue.
- Each change builds the next state, writes it to `<file>.tmp`, flushes it with `FileHandle.sync()`, closes it, and renames it over `<file>`. Only then does the in-memory state change.
- If writing fails, memory stays as it was, the request returns 500, and the queue continues with the next change.
- On Windows a rename can fail briefly while another process holds the file. On `EPERM`, `EACCES` or `EBUSY`, retry up to 5 times, waiting 20 ms, 40 ms, 60 ms and so on.
- An update or delete of a missing id does not write.
- Only one server process may use a data file.

---

## 4. Shared TypeScript Interfaces & Zod Schemas

The code is in `shared/task.ts` and `shared/error.ts`. Types are inferred from the schemas.

| Export | Used for | Inferred type |
|---|---|---|
| `TaskSchema` | entity and stored data | `Task` |
| `TaskEnvelopeSchema` | single-task responses, `{ data: Task }` | `TaskEnvelope` |
| `TaskListEnvelopeSchema` | list response, `{ data: Task[] }` | `TaskListEnvelope` |
| `CreateTaskSchema` | POST body, both UI forms | `CreateTaskInput` (before parsing), `CreateTaskDTO` (after) |
| `UpdateTaskSchema` | PATCH body | `UpdateTaskDTO` |
| `TaskListQuerySchema` | list query | `TaskListQuery` |
| `TaskIdParamsSchema` | `:id` param | `TaskIdParams` |
| `TaskStatusSchema`, `TaskPrioritySchema` | enums; `.options` gives the values | `TaskStatus`, `TaskPriority` |
| `ApiErrorSchema`, `ErrorCodeSchema` | error response | `ApiError`, `ErrorCode` |
| `ErrorDetailSchema` | one entry of `details` | `ErrorDetail` |

Also exported: `TITLE_MAX_LENGTH`, `DESCRIPTION_MAX_LENGTH`, `ERROR_STATUS`, `toErrorDetails`, `formatValidationMessage` and the type `RequestLocation`. Do not redeclare any of these in `client/` or `server/`.

`UpdateTaskSchema` is deliberately not `CreateTaskSchema.partial()`: it has no defaults and rejects an empty object.

---

## 5. REST API Contracts

No endpoint requires authentication. Bodies are JSON in UTF-8, and successful bodies are wrapped in `data`. All `/api/v1` responses carry `Cache-Control: no-store`.

| Method | Path | Success | Possible errors |
|---|---|---|---|
| GET | `/api/v1/tasks` | 200 `{ data: Task[] }` | 400, 500 |
| GET | `/api/v1/tasks/:id` | 200 `{ data: Task }` | 400, 404, 500 |
| POST | `/api/v1/tasks` | 201 `{ data: Task }` | 400, 413, 415, 500 |
| PATCH | `/api/v1/tasks/:id` | 200 `{ data: Task }` | 400, 404, 413, 415, 500 |
| DELETE | `/api/v1/tasks/:id` | 204, empty body | 400, 404, 500 |

There is no PUT. An unsupported method on a known path, including OPTIONS, returns 404 `ROUTE_NOT_FOUND`; there is no 405. HEAD follows GET: same status and headers, no body.

Rules for all requests:

- Unknown body keys are rejected with 400, including `id`, `createdAt` and `updatedAt`.
- Checks run in this order: content type, JSON parsing, `:id`, body, existence of the task. The first failure is returned.
- The body limit is 100 kB.

### `GET /api/v1/tasks`

Optional query parameters `status` and `priority`. When both are given, a task must match both. Unknown, repeated, empty (`?status=`) or invalid parameters return 400 `VALIDATION_ERROR`.

Order: `createdAt` descending, then `id` ascending. Compare with `<` and `>`, not `localeCompare`. No matches returns 200 with an empty array.

```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "title": "Set up Express server",
      "description": "",
      "status": "done",
      "priority": "medium",
      "dueDate": "2027-01-15",
      "createdAt": "2026-12-28T12:00:00.000Z",
      "updatedAt": "2026-12-28T12:00:00.000Z"
    }
  ]
}
```

### `GET /api/v1/tasks/:id`

An id that is not a UUID returns 400 `VALIDATION_ERROR`; a UUID with no task returns 404 `TASK_NOT_FOUND`. Ids are matched case-sensitively.

### `POST /api/v1/tasks`

Only `title` is required.

```json
{ "title": "  Build React dashboard ", "priority": "high" }
```

Returns 201 with the header `Location: /api/v1/tasks/<id>`:

```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Build React dashboard",
    "description": "",
    "status": "pending",
    "priority": "high",
    "dueDate": null,
    "createdAt": "2026-12-28T12:05:00.000Z",
    "updatedAt": "2026-12-28T12:05:00.000Z"
  }
}
```

### `PATCH /api/v1/tasks/:id`

```json
{ "status": "done", "dueDate": null }
```

- Omitted fields are unchanged. Defaults are never applied.
- `"dueDate": null` clears the due date. `"description": ""` clears the description. `null` for any other field returns 400.
- `{}` or no body (including `Content-Length: 0`) returns 400 `VALIDATION_ERROR`.
- Every successful PATCH sets `updatedAt` to the current time, even if no value changed. `id` and `createdAt` never change.

### `DELETE /api/v1/tasks/:id`

Returns 204 with no body. Deleting the same task again returns 404 `TASK_NOT_FOUND`.

---

## 6. Frontend Component & State Plan

`TasksPage` is the only page, intended for `/tasks`. There is no router library: `App` renders `TasksPage` for every path, and Vite serves `index.html` for `/tasks` as well as `/`.

### API layer

`api/http.ts` is the only file that calls `fetch`. It uses only `response.ok`, `response.status` and `response.json()`, and passes headers as plain objects, because `Response` and `Headers` do not exist in the test environment.

- It sends `Content-Type: application/json` only when there is a body.
- `deleteTask` succeeds only on exactly 204, and reads no body. Any other 2xx, such as an empty 200, is a failure.
- For all other calls, the 2xx body is parsed with the matching envelope schema.
- Failures throw `ApiRequestError extends Error` with `status: number | null`, `code: ErrorCode | null` and `details: ErrorDetail[]`:

| Situation | `status` | `code` | `details` | `message` |
|---|---|---|---|---|
| Error body matches `ApiErrorSchema` | from body | from body | from body | from body |
| Any other non-2xx | HTTP status | `null` | `[]` | `The server could not be reached or returned an unexpected response.` |
| `fetch` rejects | `null` | `null` | `[]` | same as above |
| 2xx body is not JSON or fails its schema, or `deleteTask` gets a 2xx other than 204 | HTTP status | `null` | `[]` | same as above |

**When the API is down**, the last row applies: on Node 14, the Vite 4.5.14 proxy answers 200 with an empty body, in both dev and preview. `response.ok` alone therefore never proves success.

The UI displays `message`. Its per-field errors come from running the shared schemas before sending, so it does not need to display `details`.

`api/tasks.ts` unwraps `data` and exports the following. The UI does not need GET by id.

```ts
listTasks(query: TaskListQuery): Promise<Task[]>      // omits unset filters from the URL
createTask(input: CreateTaskInput): Promise<Task>
updateTask(id: string, input: UpdateTaskDTO): Promise<Task>
deleteTask(id: string): Promise<void>
```

### `useTasks(filters: TaskListQuery)`

Returns `tasks`, `isLoading`, `loadError: string | null`, `reload`, `createTask`, `updateTask` and `deleteTask`.

- It loads on mount and whenever a filter value changes.
- Responses to outdated requests are ignored, so quick filter changes always end with the latest filter's results. No state is set after unmount.
- After a successful change it reloads the list with the current filters, so ordering and filtering stay the server's job. The current list stays visible during this reload. There are no optimistic updates.
- Initial loads, filter changes and retries show the loading state instead of the list.
- Mutation functions reject with `ApiRequestError`; components display the message.

### Screen

The UI uses the shadcn/ui design; its configuration is in 9.7. Top to bottom: page heading, "New task" card, "Tasks" heading, filters, page alert, list. The edit and delete dialogs open over the page. The texts and accessible names below are part of the contract, because tests query them.

| Element | Requirement |
|---|---|
| Page heading | `h1` "Task Tracker" |
| Create form | always visible in a `Card`: `h2` "New task" above `<form aria-label="New task">`, submit button "Add task" |
| Edit form | in a `Dialog` (see Dialogs): `<form aria-label="Edit task">`, buttons "Save" and "Cancel" |
| Form fields | labels "Title" (`Input`), "Description" (`Textarea`), "Status" and "Priority" (`NativeSelect`), "Due date" (`Input type="date"`) |
| Tasks heading | visible `h2` "Tasks" with `tabIndex={-1}`, always rendered; it can receive focus after a dialog closes |
| Filters | `NativeSelect`s labelled "Filter by status" and "Filter by priority", each with first option "All" (value `""`) |
| Page alert | destructive `Alert` with `tabIndex={-1}`; it receives focus when a task turns out to be gone |
| List | `<ul role="list" aria-label="Tasks">`, one `<li>` per task, each holding a `Card`. The explicit role keeps list semantics in Safari once bullets are removed |
| Item | title as `h3`, description if not empty, `StatusBadge`, `Priority: <label>`, `Due YYYY-MM-DD` if set |
| Item buttons | "Edit" and "Delete", with `aria-label` "Edit <title>" and "Delete <title>" |

Display labels, defined in `labels.ts`: `pending` "Pending", `in_progress` "In progress", `done` "Done"; `low` "Low", `medium` "Medium", `high` "High". `StatusBadge` shows the label as text, never color alone, in a `Badge` with variant `outline` for pending, `secondary` for in progress and `default` for done.

States of the list area:

| State | Display |
|---|---|
| Loading | one `role="status"` element containing the visually hidden (`sr-only`) text "Loading tasks..." and three card-shaped `Skeleton`s inside an `aria-hidden` wrapper |
| Load failed | destructive `Alert` with the error message, and a "Retry" button outside the alert |
| Empty, no filter active | dashed-border panel with a decorative icon and "No tasks yet. Add your first task above." |
| Empty, filter active | same panel with "No tasks match the current filters." |

### Visual and accessibility rules

- **Layout:** one centered column, `max-w-2xl`. Everything works from 360 px wide without horizontal scrolling. Status, priority and due date are stacked on narrow screens and share a row from the `sm` breakpoint. The two filters may share a row at any width.
- **Long text:** titles, descriptions and alerts wrap anywhere (`[overflow-wrap:anywhere]`), including inside dialogs. Descriptions keep line breaks (`whitespace-pre-wrap`).
- **Contrast:** WCAG AA. 4.5:1 for text, 3:1 for input borders and focus indicators. Use the token values in 9.7, which differ from stock shadcn where stock values fail.
- **Focus:** every interactive element, plus the Tasks heading and page alert, shows `ring-2 ring-ring ring-offset-2` on `:focus-visible`.
- **Icons:** from `lucide-react`, decorative only, always `aria-hidden="true"`. Every button keeps visible text, except the dialog's "Close" button, which has `sr-only` text.
- **Motion:** `prefers-reduced-motion: reduce` turns off animations and transitions, including the skeleton pulse (see `styles.css` in 9.7).
- **Theme:** light only. The `.dark` tokens exist but nothing applies the class, and there is no toggle.
- **Error alerts:** the shadcn `Alert` already has `role="alert"`. Do not nest it in another alert or use it for anything that is not an error.

### Behaviour

**Forms.** Create and edit share `TaskForm`.

- On submit, build all five fields, convert an empty due date to `null`, and run `CreateTaskSchema.safeParse`. On failure, show the first message for each field below it, linked with `aria-describedby`, set `aria-invalid="true"`, and send nothing.
- Put `noValidate` on the form and do not set `maxLength`, so the shared schemas produce every validation message.
- While a request is pending, disable the submit button to prevent double submission.
- If the request fails, keep the entered values and show the message in a destructive `Alert` inside the form. The one exception is `TASK_NOT_FOUND` on edit, covered below.

**Create.** Starts with status `pending` and priority `medium`. On success the form resets and the list reloads. The new task may be hidden by an active filter; that is expected.

**Edit.** Opens `EditTaskDialog` with the task's current values filled in and focus on Title. Save sends only the changed fields, compared after trimming with the task as it was when the dialog opened. If nothing changed, the dialog closes without a request. Success reloads the list and closes the dialog. Cancel discards the changes.

**Delete.** Opens `DeleteTaskDialog`. Cancelling sends nothing. Confirming clears the page alert and sends the request. Success reloads the list and closes the dialog. On failure the dialog stays open and shows the message in a destructive `Alert` inside it; the user can press Delete again, which clears that message, or Cancel.

**Task already gone.** If an update or delete returns `TASK_NOT_FOUND`, close the dialog, show the message in the page alert, and reload.

### Dialogs

| | `EditTaskDialog` | `DeleteTaskDialog` |
|---|---|---|
| Component | `Dialog` (`role="dialog"`) | `AlertDialog` (`role="alertdialog"`) |
| Title, the accessible name | "Edit task" | "Delete task?" |
| Description, linked by Radix | `Change the details of "<title>".` | `"<title>" will be permanently deleted. This cannot be undone.` |
| Buttons | "Save", "Cancel", and the corner "Close" | "Delete" (destructive), "Cancel" |
| Initial focus | Title field, using the existing `autoFocus` | "Cancel", the Radix default |
| Escape | closes, like Cancel | closes, like Cancel |
| Overlay click | closes, like Cancel | does nothing, the Radix default |

**One at a time.** Both dialogs are modal: the page behind cannot be clicked or focused, and Radix marks it `aria-hidden`. So only one dialog is open at any time.

**Locked while pending.** While a save or delete is pending, the dialog cannot be closed. Escape, the overlay and "Close" are ignored, and all of the dialog's buttons are disabled. A failure is therefore always shown to the user. Pending lasts until `updateTask` or `deleteTask` settles, which on success includes the list reload.

- Control `open` from state, and ignore `onOpenChange(false)` while pending. This one check covers Escape, the overlay and "Close".
- `AlertDialogAction` closes the dialog on click by default. Call `event.preventDefault()` in its `onClick`, or the dialog closes before the result is known.
- Guard against double submission with a ref, as `TaskForm` already does.
- Disabling the pressed button makes browsers drop its focus. If that happens, move focus to the dialog content while pending, and back to the button if the request fails. Never take focus from a form field.

**State.** `TasksPage` renders both dialogs, outside the list, and holds the task being edited or deleted as a copy, not only its id. A list reload, for example from a create that was still pending, then cannot close the dialog or change its contents. Form values, errors and pending state start fresh on each open.

- `TaskForm` resets to its initial values only after a successful create, not after an edit, where old values would flash up before closing.
- Dialogs animate on opening only. Leave out shadcn's `data-[state=closed]` animation classes, so that content unmounts at once and cannot keep old state when reopened quickly.

**Focus after closing.** The dialogs are opened from state, without a Radix `Trigger`, so Radix does not return focus. Handle `onCloseAutoFocus` in both: call `event.preventDefault()`, then focus as follows.

| How it closed | Focus goes to |
|---|---|
| Cancelled, or edit saved or unchanged | the button that opened the dialog, or the "Tasks" heading if that button is no longer in the document (filtered out, or the reload failed) |
| Delete succeeded | the "Tasks" heading |
| `TASK_NOT_FOUND` | the page alert |

Take the opening button from the click event's `currentTarget`, not `document.activeElement`, because Safari does not focus clicked buttons. For `TASK_NOT_FOUND`, never focus the opening button: it is still there when the dialog closes, but the reload then removes it.

**Alerts and `aria-hidden`.** Screen readers may not announce an alert added while the page is `aria-hidden`. Failures of the open dialog appear inside that dialog, and the "gone" message is announced by moving focus to the page alert. If a create fails while a dialog is open, its alert stays in the create form with the entered values until the next submit.

**Size.** At least 1rem from each screen edge, `max-w-lg`, and at most the viewport height, scrolling inside the dialog (`max-h-[calc(100vh-2rem)] overflow-y-auto`).

Render all task text as React children. Never use `dangerouslySetInnerHTML`.

---

## 7. QA & Acceptance Criteria

- [ ] `npx tsc --noEmit` passes with 0 errors in both `client/` and `server/`
- [ ] Invalid `POST` payloads return `400` with `VALIDATION_ERROR`
- [ ] Creating, updating, deleting and listing tasks persists and updates the UI without a full page reload
- [ ] Every command in 7.5 passes in both packages, and the smoke test in 7.6 passes
- [ ] No `any`, `@ts-ignore` or `@ts-nocheck` in `client/src`, `server/src` or `shared`
- [ ] No schema, enum or limit from `shared/` is duplicated elsewhere
- [ ] Deviations from the pinned versions are reported to the Tech Lead

Test files go in `server/tests/` and `client/tests/`. Shared schema tests go in `server/tests/`, since `shared/` has no runner.

### 7.1 Schemas: `server/tests/schemas.test.ts`

- Create: defaults applied; title trimmed; title missing, blank or 121 characters rejected, 120 accepted, and 120 plus surrounding spaces accepted; description 2000 accepted and 2001 rejected.
- `dueDate`: `2024-02-29` and `null` accepted; `2025-02-29`, `2025-13-01`, `2025-1-1`, `""` and a full timestamp rejected.
- Update: `{}` rejected; one field accepted without adding defaults; `null` accepted only for `dueDate`.
- Unknown keys rejected for create, update and query.
- `toErrorDetails`: field issues, whole-object issues for each location, and several issues in order.
- `formatValidationMessage`: equals the `toErrorDetails` entries written as `field: message` and joined by `; `.
- `ApiErrorSchema`: rejects a body without `details` and a body with an extra key.

### 7.2 API: `server/tests/tasks.api.test.ts`

Use Supertest with `createApp` and a new `InMemoryTaskRepository` per test. Inject `now` and `generateId` where values matter. Check every error body with `ApiErrorSchema` and check that its `status` equals the HTTP status. `details` must be non-empty for `VALIDATION_ERROR` and `[]` for every other code.

- Each endpoint's success case: status, `data` envelope, `Location` on POST, empty body on DELETE.
- Order is newest first, with ties by id. Filters by status, by priority, both, and with no match.
- Query errors: invalid, empty, repeated and unknown parameters.
- PATCH leaves omitted fields alone, clears `dueDate` and `description`, updates `updatedAt`, and keeps `id` and `createdAt`. An empty PATCH returns 400.
- Bad id returns 400 and unknown id returns 404 on GET, PATCH and DELETE. A second DELETE returns 404.
- One test per error code: malformed JSON, top-level primitive, body over 100 kB, `text/plain` body (415), `/api/v1/tasks/%ZZ` (`BAD_REQUEST`), `/api/v1/unknown`, `/unknown`, `PUT /api/v1/tasks/:id`.
- Requests without a body: POST and PATCH return 400 `VALIDATION_ERROR`, not 415, both with no body headers and with `Content-Length: 0`.
- OPTIONS on `/api/v1/tasks` and `/api/v1/tasks/:id` returns 404 `ROUTE_NOT_FOUND`. HEAD on both returns the same status as GET, with no body.
- Validation `details`: a POST with a blank title and a bad due date has entries for `title` and `dueDate`; an unknown body key gives field `body`; an unknown query parameter gives `query`; a bad id gives `id`.
- Request logging: with a `logRequest` spy, `GET /api/v1/tasks?status=done` and an unknown route each log one line with method, path, status and duration, and no query string. Wait for the line if needed, since `finish` can fire just after the client gets its response. Without `logRequest`, `console.log` is not called.
- 500: a repository whose `findAll` rejects with a distinctive message. The message must not appear in the response. Silence `console.error` with a spy.

### 7.3 File repository: `server/tests/jsonFileTaskRepository.test.ts`

Use a temporary directory per test (`fs.mkdtemp` in `os.tmpdir()`), removed afterwards.

- A missing file and parent directory open as empty.
- Create, update and delete are still there after opening the file again.
- 50 concurrent creates are all saved, and the file is valid JSON.
- Concurrent updates to different fields of one task are both kept.
- Invalid JSON, and valid JSON of the wrong shape, make `open` reject and leave the file bytes unchanged.
- Changing a returned task does not change stored state.

### 7.4 Client

Stub `fetch` with `vi.stubGlobal('fetch', vi.fn())`, returning plain objects such as `{ ok: true, status: 200, json: async () => body }`. `window.confirm` is no longer used.

`client/tests/http.test.ts`: every row of the failure table in section 6 including `details`, an error body without `details` treated as an unexpected response, and unset filters omitted from the URL.

Also there, for the API being down: with a 200 whose `json()` rejects, `listTasks` and `deleteTask` both throw `ApiRequestError` with status 200 and code `null`. `deleteTask` succeeds on 204 without calling `json()`.

`client/tests/TasksPage.test.tsx`:

- Loading, then list; both empty messages; load error, then Retry succeeds.
- Changing a filter requests the right URL. A slow response for an old filter does not replace newer results.
- Create sends the right body, resets the form and reloads. A blank title shows "Title is required" and sends no POST. A server error keeps the entered values and shows an alert.
- Edit fills in current values, sends only changed fields, sends `null` for a cleared due date, sends nothing when unchanged, and closes on Cancel. A 404 closes the dialog, shows the page alert and reloads.
- Delete sends the request when confirmed and nothing when cancelled. A 404 closes the dialog, shows the page alert and reloads.

Added for the dialogs:

- **Accessibility:** the edit dialog has role `dialog`, name "Edit task" and its description. The delete dialog has role `alertdialog`, name "Delete task?" and a description containing the task title. Opening either logs no `console.error` or `console.warn`.
- **Closing edit:** Escape, "Close" and an overlay click each discard changes and send nothing. Reopening shows the task's current values and no old errors.
- **Closing delete:** Escape sends nothing. An overlay click leaves the dialog open.
- **Pending:** during a save and during a delete, all of the dialog's buttons are disabled, and Escape and an overlay click do not close it. A second press sends no second request.
- **Failure:** a 500 on save keeps the dialog open with the entered values and an alert inside it. A 500 on delete keeps the dialog open with an alert inside it, shows no page alert, and pressing Delete again sends the request again.
- **Focus:** one test per row of the focus table, including an edited task that no longer matches the filter. Wait for it with `waitFor`, since Radix moves focus in a timer.
- **Loading:** the `status` element contains "Loading tasks..." and disappears once the list has loaded.

#### Contracts changed by the shadcn/ui redesign

Everything not in this table is unchanged, and so are its tests.

| Before | Now | Affected tests in `TasksPage.test.tsx` |
|---|---|---|
| `window.confirm('Delete "<title>"?')` | `alertdialog` "Delete task?" with "Delete" and "Cancel" | all five in `describe('delete')` |
| Item's Delete button disabled while pending | the dialog's "Delete" and "Cancel" are disabled; the item is behind the modal | "disables the Delete button of that task while its delete is pending" |
| Page alert clears when the native confirmation is accepted | clears when "Delete" is pressed in the dialog | "clears the page alert when the next delete starts" |
| Every delete failure shows in the page alert | only `TASK_NOT_FOUND` does; others show inside the dialog | none yet, new test above |
| Edit form replaces the item in the list | edit form in a `dialog`; the item stays in the list | none: the form's name, labels and buttons are the same |
| Choosing Edit on another task discards the open form | not possible while the dialog is open | "keeps only one edit form open": replace with a test that the page behind is `aria-hidden` and one edit form exists |
| Cancel stays enabled while a save is pending | disabled while pending | none yet, new test above |
| No heading for the list | `h2` "Tasks" | none |

#### Testing with Radix in jsdom

- While a dialog is open, `getByRole` does not find anything on the page behind, because it is `aria-hidden`. Query inside the dialog, close it first, or pass `{ hidden: true }`.
- For the same reason, `queryByRole('alert')` returning `null` proves nothing about the page alert while a dialog is open. Use `{ hidden: true }` when checking that the page alert is absent or has cleared.
- Radix sets `pointer-events: none` on `body` while a dialog is open, so `user.click` on the page behind throws. Simulate an overlay click with `fireEvent.pointerDown(document.body)`, after waiting one timer tick because Radix attaches the listener late.
- The item button is "Delete <title>" and the dialog button is "Delete". Use exact names, within the dialog.
- jsdom applies no Tailwind styles. Contrast, layout, focus rings and motion need the manual check.

#### Manual check in a browser

Run it against the production build (`npm run build`, then `npm start`), which also shows that Tailwind generated its classes:

1. At 360 px and at desktop width: no horizontal scrolling, a 120-character unbroken title wraps, and the edit dialog scrolls when the window is short.
2. Keyboard only: create, edit and delete a task. Focus is always visible, stays inside an open dialog, and lands where the focus table says.
3. With reduced motion turned on in the system: no dialog animation and no skeleton pulse.
4. Contrast of text, badges, input borders and alerts meets the limits in section 6.

### 7.5 Verification commands

Run in both `server/` and `client/`. All must exit with code 0.

```
npm ci
npm ls vite
npm ls zod
npm run typecheck
npm test
npm run build
```

`npm ls` must show only Vite 4.x and a single Zod version. `npm test` must report tests as run, since `--passWithNoTests` also succeeds with none.

### 7.6 Smoke test of the built application

1. In `server/`, set `DATA_FILE` to a temporary path and run `npm start`. This proves that `dist/shared` and `zod` resolve at runtime.
2. POST a task, stop the server, start it again with the same `DATA_FILE`, and GET the task.
3. In `client/`, run `npm start` and request `http://localhost:4173/api/v1/tasks`. The task must be returned through the proxy.
4. Stop both, then run `npm run dev` in both packages. Request `http://localhost:5173/src/shared.ts`, then the `shared/index.ts` URL (starting with `/@fs/`) that it imports. Both must return 200, which proves `fs.allow` is right.
5. Stop every process and delete the temporary file.

---

## 8. Packages and Versions

Use these exact versions, without `^` or `~`. Commit the lockfiles.

### 8.1 `server/package.json`

```json
{
  "name": "task-tracker-server",
  "version": "1.0.0",
  "private": true,
  "engines": { "node": ">=14.18.0" },
  "scripts": {
    "dev": "tsc-watch -p tsconfig.build.json --onSuccess \"node dist/server/src/index.js\"",
    "clean": "node -e \"require('fs').rmSync('dist',{recursive:true,force:true})\"",
    "build": "npm run clean && tsc -p tsconfig.build.json",
    "start": "node dist/server/src/index.js",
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
    "supertest": "6.3.4",
    "tsc-watch": "6.2.1",
    "typescript": "5.4.5",
    "vite": "4.5.14",
    "vitest": "0.34.6"
  }
}
```

### 8.2 `client/package.json`

```json
{
  "name": "task-tracker-client",
  "version": "1.0.0",
  "private": true,
  "engines": { "node": ">=14.18.0" },
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "start": "vite preview",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --passWithNoTests"
  },
  "dependencies": {
    "@radix-ui/react-alert-dialog": "1.2.8",
    "@radix-ui/react-dialog": "1.3.8",
    "@radix-ui/react-label": "2.1.23",
    "@radix-ui/react-slot": "1.5.6",
    "class-variance-authority": "0.7.1",
    "clsx": "2.1.1",
    "lucide-react": "0.577.0",
    "react": "18.2.0",
    "react-dom": "18.2.0",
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
    "@vitejs/plugin-react": "4.2.1",
    "autoprefixer": "10.7.1",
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

These versions have been verified against the npm registry: they exist and allow Node 14.21.3. Express is at 4.22.3 for security fixes in its transitive dependencies.

Before changing a pin, run `npm view <pkg>@<version> version engines`. Stay **in the same major** (same minor for Vitest), confirm that the version allows Node 14.21.3, and report the change. `zod`, `typescript`, `vite` and `vitest` must be identical in both packages.

**Vite must be a direct dev dependency of `server/` too.** Vitest 0.34 accepts Vite 3, 4 or 5, so without the pin npm would install Vite 5, which does not run on Node 14. After installing, `npm ls vite` must show only 4.x in both packages. If a nested 5.x appears, delete `node_modules` and the lockfile, run `npm install --save-dev --save-exact vite@4.5.14` first, then `npm install`.

Investigate any `notsup` or `Unsupported engine` warning that names a package loaded by our code or tooling.

**UI packages in `client/`:**

- The pinned packages allow Node 14 or declare no engines. Their transitive dependencies have not been checked, so look for engine warnings after installing.
- No engine field is not proof. Vitest loads these packages directly in Node 14, which cannot parse newer syntax such as `??=`. Confirm that `npm test` and `npm run build` both work. If one package fails, use the nearest older version in the same major and report it.
- Tailwind stays on 3.x. Version 4 does not support this Node version.
- If tests become much slower because `lucide-react` loads every icon file, add `alias: { 'lucide-react': path.resolve(__dirname, 'node_modules/lucide-react/dist/cjs/lucide-react.js') }` under `test` in `vite.config.ts`, after checking that the file exists, and report it.

---

## 9. Build Configuration and `shared/`

Both packages import the TypeScript source directly. Each has one bridge file, `src/shared.ts`, containing only `export * from '../../shared';`. All other code and tests import from that bridge, never from `shared/` directly. There is no `@shared` alias, because `tsc` would not rewrite it in the emitted JavaScript. The client's `@/` alias (9.7) covers `client/src` only.

`shared/*.ts` imports `zod`, but there is no `node_modules` above `shared/`. Each tool therefore needs to be told to use the consuming package's copy:

| Context | Mechanism |
|---|---|
| Typecheck, both packages | `paths` maps `zod` to `./node_modules/zod`; `paths` applies to every file in the program, including `shared/` |
| Server dev, build, start | `rootDir: ".."` emits `server/dist/shared/*.js`, from which Node finds `server/node_modules/zod` |
| Server tests | `resolve.dedupe: ['zod']` resolves from the Vite root (`server/`) |
| Client dev, build, tests | `resolve.dedupe: ['zod']` resolves from the Vite root (`client/`) |

Each running program then contains exactly one copy of Zod. Do not use `ts-node`, `tsx` or similar for the server: they run `shared/*.ts` in place, where `zod` cannot be resolved.

If `dedupe` fails in practice, replace it with `resolve.alias: { zod: path.resolve(__dirname, 'node_modules/zod') }` and report it.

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
    "paths": { "zod": ["./node_modules/zod"] },
    "noEmit": true
  },
  "include": ["src", "tests", "vitest.config.ts"]
}
```

Express identifies error middleware by its four parameters. Name unused ones with a leading underscore, which `noUnusedParameters` permits.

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

Output layout, which keeps the relative import `../../shared` valid:

```
server/dist/server/src/index.js      entry point
server/dist/server/src/shared.js     requires ../../shared
server/dist/shared/index.js
```

### 9.3 `server/vitest.config.ts`

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { dedupe: ['zod'] },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
```

### 9.4 `client/tsconfig.json`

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
      "zod": ["./node_modules/zod"],
      "@/*": ["./src/*"]
    },
    "noEmit": true
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

### 9.5 `client/vite.config.ts`

```ts
import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
    dedupe: ['zod', 'react', 'react-dom'],
  },
  optimizeDeps: { include: ['zod'] },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4000' },
    // Only these two directories, so that server/data is never served.
    fs: { allow: [__dirname, path.resolve(__dirname, '../shared')] },
  },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
```

`vite preview` inherits `server.proxy`, so `npm start` in `client/` also reaches the API.

### 9.6 `client/tests/setup.ts`

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
```

Vitest globals are off in both packages. Import `describe`, `it`, `expect` and `vi` from `vitest`.

The dialogs should need no extra polyfills here. If a jsdom gap does appear, frontend adds the smallest stub to this file and reports it.

### 9.7 Tailwind and shadcn/ui

The shadcn CLI needs Node 20 and cannot run here. Write the components by hand in `client/src/components/ui/`, following shadcn's **new-york** style in its **Tailwind v3, React 18** version, with `React.forwardRef`. Do not copy the current Tailwind v4 versions, which use `data-slot` attributes and `oklch` colors. `components.json` lets the CLI be used later on a newer Node.

**The `@/` alias** maps to `client/src` in `tsconfig.json` (9.4) and `vite.config.ts` (9.5), and Vitest reads the latter.

- Inside `client/src`, use `@/` for imports from another directory and `./` within the same one. `src/shared.ts` keeps `../../shared`, which is outside `src`.
- Existing tests keep their `../src/...` imports, which resolve to the same modules.
- The Vite alias `@` matches only `@` and `@/...`, so packages such as `@radix-ui/*` are not affected. The `zod` setup does not change.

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
/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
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

Tailwind finds classes by scanning source text, so write class names in full. Never build them from parts, as in `badge-${status}`.

`client/src/styles.css` replaces the previous hand-written CSS completely:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 0 0% 3.9%;
    --card: 0 0% 100%;
    --card-foreground: 0 0% 3.9%;
    --popover: 0 0% 100%;
    --popover-foreground: 0 0% 3.9%;
    --primary: 0 0% 9%;
    --primary-foreground: 0 0% 98%;
    --secondary: 0 0% 96.1%;
    --secondary-foreground: 0 0% 9%;
    --muted: 0 0% 96.1%;
    --muted-foreground: 0 0% 40%; /* stock 45.1% */
    --accent: 0 0% 96.1%;
    --accent-foreground: 0 0% 9%;
    --destructive: 0 73.7% 41.8%; /* stock 0 84.2% 60.2% */
    --destructive-foreground: 0 0% 98%;
    --border: 0 0% 89.8%;
    --input: 0 0% 53%; /* stock 89.8% */
    --ring: 0 0% 3.9%;
    --radius: 0.5rem;
  }

  .dark {
    --background: 0 0% 3.9%;
    --foreground: 0 0% 98%;
    --card: 0 0% 3.9%;
    --card-foreground: 0 0% 98%;
    --popover: 0 0% 3.9%;
    --popover-foreground: 0 0% 98%;
    --primary: 0 0% 98%;
    --primary-foreground: 0 0% 9%;
    --secondary: 0 0% 14.9%;
    --secondary-foreground: 0 0% 98%;
    --muted: 0 0% 14.9%;
    --muted-foreground: 0 0% 63.9%;
    --accent: 0 0% 14.9%;
    --accent-foreground: 0 0% 98%;
    --destructive: 0 62.8% 30.6%;
    --destructive-foreground: 0 0% 98%;
    --border: 0 0% 14.9%;
    --input: 0 0% 14.9%;
    --ring: 0 0% 83.1%;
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

Three light tokens are darker than stock because the stock values miss WCAG AA: `--destructive` as text or as a button background, `--muted-foreground` on a muted background, and `--input` as a field border. The `.dark` values are stock and have not been checked for contrast; check them before adding a dark theme.

`client/src/lib/utils.ts`

```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

**Components.** Follow shadcn except where this table says otherwise. Export only what is used or is part of the standard component.

| File | Notes |
|---|---|
| `button.tsx` | variants `default`, `destructive`, `outline`, `secondary`, `ghost`, `link`; sizes `default`, `sm`, `lg`, `icon`; `asChild` through `Slot`. Defaults to `type="button"`, so submit buttons say `type="submit"` |
| `card.tsx` | `CardTitle` is a `div`; put the real `h2` or `h3` inside it |
| `input.tsx`, `textarea.tsx` | `text-base md:text-sm`, which avoids zoom on focus in iOS; destructive border on `aria-invalid="true"` |
| `native-select.tsx` | a real `<select>` with `appearance-none` and an `aria-hidden` `ChevronDown` that ignores pointer events; otherwise styled like `Input`; forwards its ref and all props to the `<select>` |
| `label.tsx` | Radix Label, linked with `htmlFor` |
| `badge.tsx` | variants `default`, `secondary`, `destructive`, `outline` |
| `alert.tsx` | variants `default`, `destructive`; `Alert`, `AlertTitle`, `AlertDescription`; destructive uses `text-destructive` on the page background |
| `skeleton.tsx` | `animate-pulse` on a muted background |
| `dialog.tsx` | corner button with `X` icon and `sr-only` "Close", placed after the children so that it is not focused first; `DialogContent` takes a `closeDisabled` prop for it; no closing animation |
| `alert-dialog.tsx` | no closing animation |

Use Radix only for Dialog, AlertDialog, Label and Slot. Status, priority and the filters stay native selects, and the due date stays a native date input.

---

## 10. Running

| Process | Command | Address |
|---|---|---|
| API, development | `npm run dev` in `server/` | http://127.0.0.1:4000 |
| UI, development | `npm run dev` in `client/` | http://localhost:5173 |
| API, built | `npm run build`, then `npm start` in `server/` | http://127.0.0.1:4000 |
| UI, built | `npm run build`, then `npm start` in `client/` | http://localhost:4173 |

The browser only calls relative `/api/v1/...` URLs, so CORS is not needed.

Server environment variables, validated with Zod in `config.ts`. Invalid values log an error and exit with code 1.

| Variable | Default | Rule |
|---|---|---|
| `PORT` | `4000` | integer 1 to 65535 |
| `HOST` | `127.0.0.1` | non-empty; loopback by default because there is no authentication |
| `DATA_FILE` | `data/tasks.json` | non-empty; resolved against `process.cwd()`, which npm scripts set to `server/` |

`index.ts` logs the listening address, and exits with code 1 on a listen error such as a port in use. On `SIGINT` or `SIGTERM` it closes the HTTP server and exits.
