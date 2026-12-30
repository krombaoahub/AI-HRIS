# System Architecture & API Specification

> **Source of Truth:** Updated by `@architect` before implementation.  
> **Rules:** `@backend` and `@frontend` must match these exact endpoints, Zod schemas, and JSON shapes.

---

## 1. Tech Stack & Conventions
- **Frontend:** React + TypeScript (Vite) — `client/`
- **Backend:** Node.js + Express + TypeScript — `server/`
- **Shared Types & Schemas:** `shared/` (or duplicated cleanly if workspaces aren't linked)
- **Validation:** Zod (`req.body`, `req.query`, `req.params`)
- **Base API Prefix:** `/api/v1`

### Standard Error Response Envelope
All non-2xx API responses must return this exact JSON structure:
```json
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Human-readable error summary",
  "details": []
}
```

---

## 2. Folder & Layer Structure

### Backend (`server/src/`)
- `routes/` — Express router definitions & middleware attachment
- `controllers/` — HTTP request parsing (Zod) & response formatting
- `services/` — Core business logic (framework-agnostic)
- `repositories/` — Database queries & data mapping
- `middleware/` — Auth, error handler, request logger

### Frontend (`client/src/`)
- `api/` — Typed fetch/axios functions matching Section 4
- `hooks/` — Custom hooks managing loading, data, and error states
- `components/` — Reusable, presentational UI components
- `pages/` — Route-level views

---

## 3. Data Models & Database Schema

### `[EntityName]` (e.g., `Task`)

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Primary Key, Auto | Unique identifier |
| `title` | `string` | Required, 1–120 chars | Display title |
| `status` | `'pending' \| 'in_progress' \| 'done'` | Default: `'pending'` | Current workflow state |
| `createdAt` | `string` (ISO 8601) | Required, Auto | Creation timestamp |
| `updatedAt` | `string` (ISO 8601) | Required, Auto | Last update timestamp |

---

## 4. Shared TypeScript Interfaces & Zod Schemas

```typescript
import { z } from 'zod';

export const TaskStatusSchema = z.enum(['pending', 'in_progress', 'done']);

export const CreateTaskSchema = z.object({
  title: z.string().min(1, 'Title is required').max(120),
  status: TaskStatusSchema.optional().default('pending'),
});

export const UpdateTaskSchema = CreateTaskSchema.partial();

export type CreateTaskDTO = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskDTO = z.infer<typeof UpdateTaskSchema>;

export interface TaskResponse {
  id: string;
  title: string;
  status: z.infer<typeof TaskStatusSchema>;
  createdAt: string;
  updatedAt: string;
}
```

---

## 5. REST API Contracts

### `GET /api/v1/tasks`
- **Description:** Fetch all tasks.
- **Auth Required:** No *(change to Yes when auth is added)*
- **Query Params:** `?status=pending|in_progress|done` *(optional)*
- **Success Response (`200 OK`):**
```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "title": "Set up Express server",
      "status": "done",
      "createdAt": "2026-12-28T12:00:00.000Z",
      "updatedAt": "2026-12-28T12:00:00.000Z"
    }
  ]
}
```

### `POST /api/v1/tasks`
- **Description:** Create a new task.
- **Auth Required:** No
- **Request Body (`CreateTaskSchema`):**
```json
{
  "title": "Build React dashboard",
  "status": "pending"
}
```
- **Success Response (`201 Created`):**
```json
{
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Build React dashboard",
    "status": "pending",
    "createdAt": "2026-12-28T12:05:00.000Z",
    "updatedAt": "2026-12-28T12:05:00.000Z"
  }
}
```
- **Error Responses:** `400 VALIDATION_ERROR`

---

## 6. Frontend Component & State Plan
- **Pages:** `TasksPage` (`/tasks`)
- **Components:** `TaskForm`, `TaskList`, `TaskItem`, `StatusBadge`
- **UI States Required:**
  - `Loading`: Skeleton or spinner while `GET /tasks` resolves
  - `Empty`: Clear prompt when `data.length === 0`
  - `Error`: Alert banner displaying `error.message` with a retry button

---

## 7. QA & Acceptance Criteria
- [ ] `npx tsc --noEmit` passes with 0 errors in both `client/` and `server/`
- [ ] Invalid `POST` payloads return `400` with `VALIDATION_ERROR`
- [ ] Creating, updating, and listing items persists and updates UI state without full page reload
