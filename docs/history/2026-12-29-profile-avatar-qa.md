# 2026-12-29 Profile picture QA (branch feature/hris, main checkout)

## Scope

- Merged profile picture feature on `feature/hris` in `d:\AIDEVAGENTPROJECT\hris`.
- Typecheck, test and build of `client/` and `server/` (shared types compile through both).
- Compared the profile picture cases in `docs/ARCHITECTURE.md` sections 7.1 to 7.3 with the tests in:
  `server/tests/avatar.test.ts`, `server/tests/avatarStore.test.ts`, `server/tests/jsonFileDataStore.test.ts`,
  `server/tests/seed.test.ts`, `client/tests/avatar.test.tsx`, `client/tests/avatarImage.test.ts`, `client/tests/profile.test.tsx`.
- `server/data` was not read, changed or deleted. No server was started and the seed was not run.
- No production code changed. No commit made.

## Node version actually used

- Requested: Node 14.21.3 at `C:\Users\Asus\AppData\Roaming\nvm\v14.21.3\node.exe`.
- Used: that binary, called directly on the tool JS files (`node_modules/typescript/lib/tsc.js`,
  `node_modules/vitest/vitest.mjs`, `node_modules/vite/bin/vite.js`). `node -p process.version` printed `v14.21.3`.
- `npm`, `npx` and the `npm run` scripts were NOT invoked, so the npm wrapper itself was not run. The build
  commands were run by hand with the same steps as the `package.json` scripts:
  - client build = `tsc --noEmit && vite build` (script: `tsc --noEmit && vite build`)
  - server build = clean `dist`, `tsc -p tsconfig.build.json`, `scripts/link-shared.cjs` (script: `npm run clean && tsc -p tsconfig.build.json && npm run link-shared`)
- The default `node` on PATH is v22.24.0; it was not used for these checks.

## Commands and results

| # | Package | Command | Exit | Result |
|---|---|---|---|---|
| 1 | client | `tsc --noEmit` | 0 | no errors |
| 2 | server | `tsc --noEmit` | 0 | no errors |
| 3 | client | `vitest run` | 0 | 16 files passed, 124 tests passed, 0 failed |
| 4 | server | `vitest run` (first run, before the new test) | 0 | 17 files passed, 272 tests passed, 0 failed |
| 5 | client | `vite build` (after `tsc --noEmit`) | 0 | 1952 modules, `dist/assets/index-9d99c37d.js` 409.40 kB, CSS 22.28 kB |
| 6 | server | clean, `tsc -p tsconfig.build.json`, `link-shared.cjs` | 0 | build ok |

Typechecks were run at the same time, then the suites, then the builds, as requested.

### Re-run after adding one test

- `server/tests/avatarStore.test.ts` (run alone): 9 tests passed, exit 0.
- Server `tsc --noEmit`: exit 0.
- Server `vitest run` (full): 17 files passed, **273 tests passed**, 0 failed, exit 0.

## Coverage comparison (ARCHITECTURE.md 7.2 and 7.3)

Every case listed in 7.2 (`avatar.test.ts` upload, change/remove, serving, audit; `avatarStore.test.ts`;
`jsonFileDataStore.test.ts` version 1/2/3 and invalid files; `seed.test.ts`) and in 7.3 (`avatar.test.tsx`,
`avatarImage.test.ts`, `profile.test.tsx`) has a test, with one exception that was filled:

- **Gap found and added:** `removeUnusedAvatars` must delete old `<uuid>.jpg.tmp` files, including those of a
  version nobody uses. Existing tests only covered an old `.tmp` of a version that an employee still uses.
  Added `it('deletes an old temporary file of a version nobody uses')` to the `removeUnusedAvatars` block in
  `server/tests/avatarStore.test.ts`. Existing tests were not changed. It passes.

Items checked and found covered (no change needed), with the test that holds them:

- Upload exact size accepted and +3 gives 400 `image`; over 100 kB gives 413: `avatar.test.ts` ("accepts exactly the largest size").
- Each invalid encoding form, PNG, GIF, SVG, cut-off JPEG: `avatar.test.ts` it.each lists.
- Refused upload stores nothing and keeps the old picture: `avatar.test.ts` ("refuses ... and keeps the old picture").
- Parallel uploads and removals; `mutate` failure removes the new file: `avatar.test.ts` change/remove.
- Headers, `nosniff`, 304 after session and visibility checks, HEAD, invalid `v`, 404 codes and `no-store`, deactivated person: `avatar.test.ts` serving.
- `avatarVersion` in list, details and `/auth/me`; not settable through employee endpoints: `avatar.test.ts`.
- Audit entries without version or image data: `avatar.test.ts` audit.
- Store write, reopen, missing read, failed write leaves no `.tmp`, removal rules, age, no employees, missing directory, warning on failure: `avatarStore.test.ts`.
- Version 1 derivation, length limit, second open, file untouched by open, version 3 after first change; version 2 kept, null pictures, inactive included; version 3 keeps the picture; invalid files including `avatarVersion` not a UUID and version 4: `jsonFileDataStore.test.ts`.
- Seed: schema, no pictures by default, `--force` removes old pictures, refuses overwrite and production: `seed.test.ts`.
- Client Avatar initials, `src`, `alt=""`, fallback on error, new version retries, directory and details: `avatar.test.tsx`.
- Client image preparation: type and size refusals before decoding, crops, quality steps, unreadable file, URL revoked: `avatarImage.test.ts`.
- Client profile: upload or change, remove only with a picture, disabled while pending, page and sidebar update, `AvatarImageError`, `INVALID_IMAGE`, keep, remove with focus to `h1`, failed removal stays: `profile.test.tsx`.

Picture endpoints in 7.1: `server/tests/authorization.test.ts` lists `PUT /profile/avatar`, `DELETE /profile/avatar`
and `GET /employees/:id/avatar` in its endpoint table, so the 401 check covers them. Not re-run here beyond the
full server suite.

## Not gaps, for the record

- 7.2 does not require a second-open check for version 2 files; only version 1 has one. Not added.
- The spec's "invalid `v`" case in `avatar.test.ts` also includes a query with an extra `x` key; that is a stricter check than the spec and it passes.

## Failures

None. No check or test failed.

## Follow-up

- None required for the merged feature.
- Browser check is being done separately (not part of this run).
- Build output (`client/dist`, `server/dist`) was regenerated by the builds, as normal.

## Browser check (Tech Lead)

Headless Chrome against the built client and server, with a temporary seeded data file. All 17 checks passed:

- PNG, WebP and JPEG uploads arrive as 256x256 with a centred crop; a text file renamed to `.jpg` is refused with its message
- The sidebar updates at once, focus returns to the choose button, and only one file is stored after three uploads
- No page scrolling at 360 px on the dashboard, profile, employees and leave pages
- The picture gives 401 after sign-out, and another account's request goes to the server (`private, no-cache`)
- Removing a picture brings the initials back and leaves no file; no uncaught page errors

Screenshots led to one fix: the cells of the employee table are now centred vertically, in line with the avatar.

Not checked: a phone photo with a stored orientation, a transparent PNG, and reduced motion.
