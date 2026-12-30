# Profile picture: contract (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** Specified uploading, changing and removing your own profile picture, and showing it on My profile, in the sidebar, in the employee directory and in the employee details.
- **Rationale:** Requested by the user. No new packages: the browser crops and resizes, and the server stores one small JPEG per person.

## Decisions

| Topic | Decision | Reason |
|---|---|---|
| Transport | `PUT` and `DELETE /profile/avatar`, JSON with base64, at most 72 KiB decoded | fits the existing 100 kB limit and CSRF rule |
| Serving | `GET /employees/:id/avatar?v=<version>`, `private, no-cache` with an `ETag` | the browser keeps the bytes, but every use passes the session and visibility checks, so nothing leaks between accounts |
| Version | `avatarVersion`, a new UUID per picture, in basic and full employee records | the URL changes with the picture; no image data in lists |
| Storage | one file per picture in `<DATA_FILE>.avatars`, written before the record names it | the JSON file is copied and rewritten on every change |
| Data file | version 3; versions 1 and 2 are upgraded in memory on open | the stored schema is strict, so the format change is explicit |
| Audit | the existing `employee.updated`, as for the phone number | no new action needed |
| Validation | strict base64, then JPEG start and end bytes (`INVALID_IMAGE`) | the server has no image library; dimensions are not checked |

## Affected files

- `docs/ARCHITECTURE.md`: sections 1 (scope) to 7 and 10
- `shared/src/avatar.ts` (new), `index.ts`, `employees.ts`, `errors.ts`; comments in `auth.ts` and `common.ts`

## Validation

- Not run: this step had no shell. `server/` does not compile until its employee mapping returns `avatarVersion`, and client tests fail until their employee fixtures contain it.
