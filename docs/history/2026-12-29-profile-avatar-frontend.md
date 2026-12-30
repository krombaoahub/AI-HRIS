# Profile pictures: frontend

Date: 2026-12-29

## Summary

- `Avatar` component with initials fallback, used in the sidebar user area, the employee table, the employee details dialog and My profile.
- "Profile picture" section on My profile: upload, change and remove.
- `prepareAvatar` crops a chosen file to a square, resizes it to 256 pixels and encodes it as JPEG within the size limit.
- `updateAvatar`, `removeAvatar` and `avatarUrl` in the API layer; `buildUrl` in `api/http.ts` is now exported for the latter.

## Affected files

- `client/src/api/{auth,employees,http}.ts`
- `client/src/components/Avatar.tsx` (new), `client/src/components/SidebarContent.tsx`
- `client/src/lib/avatarImage.ts` (new)
- `client/src/pages/ProfilePage.tsx`, `client/src/pages/profile/` (new)
- `client/src/pages/employees/{EmployeeTable,EmployeeDetailsDialog}.tsx`
- `client/tests/{avatar.test.tsx,avatarImage.test.ts}` (new), `client/tests/{profile,employees}.test.tsx`, `client/tests/helpers/fixtures.ts`

## Rationale

Follows sections 5.1, 5.2, 6 and 7.3 of `docs/ARCHITECTURE.md`. One addition: when an upload ends and the browser has dropped focus because the button was disabled, focus returns to the choose button.

## Validation

With Node 14.21.3, in `client/`:

- `tsc --noEmit`: exit code 0.
- `vitest run`: 16 files, 124 tests passed.
- `vite build`: exit code 0.

Not done: the manual browser check of section 7.3 and any run against the real server.
