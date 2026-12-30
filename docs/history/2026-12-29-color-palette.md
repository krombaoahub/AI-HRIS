# Slate and blue colour palette (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** Replaced the neutral grey theme with the palette supplied by the user: slate surfaces, blue primary, and green, amber and red statuses, in light and dark mode.
- **Rationale:** Requested by the user. Fixed Tailwind colours became theme tokens, so they no longer need `dark:` variants.

## Differences from the supplied palette

- Added `-strong` status shades. The supplied light green, amber and red reach only 2.5:1, 2.1:1 and 3.4:1 as text on their tints; WCAG AA needs 4.5:1. The supplied values are used for borders and tints.
- `--input` is darker in light mode and lighter in dark mode, so that field outlines reach 3:1.
- Added `--primary-hover`, because primary at 90% opacity drops below 4.5:1.
- Mapped in `tailwind.config.cjs`: this project uses Tailwind 3, which has no `@theme`.

## Affected files

- Theme: `client/src/styles.css`, `client/tailwind.config.cjs`
- `client/src/components/ui/`: alert, alert-dialog, badge, button, dialog, input, native-select, textarea
- `client/src/components/`: AdjustBalanceForm, Field, Layout, Notices, PasswordForm, TableScroll, Tabs, TimeCard
- `client/src/pages/`: AuthShell, LoginPage, EntryDialog, HistoryTable, MonthGrid, itemMeta, DashboardAnnouncements, LeaveRow (a badge colour per status)
- `docs/ARCHITECTURE.md`: colour rules and the config and CSS listings

## Validation (Node 22.24.0, `client/`)

- `tsc --noEmit`: pass
- `vitest run`: pass, 14 files, 99 tests
- `vite build`: pass
- Contrast calculated for the text and field outline pairs in both themes
- Chrome screenshots against a stub API: dashboard, leave and calendar, in light and dark mode
- Server not tested: no server or shared code changed

## Validation (`client/`)

- `tsc --noEmit`: pass
- `vitest run`: pass, 14 files, 99 tests
- `vite build`: pass
- Contrast ratios computed for text, fills and field outlines in both themes
- Chrome screenshots of the built app in both themes. This led to `color-scheme: light` on `:root`: the scrollbar followed a dark system setting in light mode
