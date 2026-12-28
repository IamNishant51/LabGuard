# UI/UX: the console

This covers every signed-in page, sign-in, the help guide and the system check. The landing page follows `DESIGN.md`. Both share the tokens in `apps/web/app/globals.css`.

## Direction
One white sheet. Labs look like labs: each PC is a small monitor on an oak desk, and it links to that PC. Everything else is type, space and thin grey lines. The page answers its question in the title ("4 of 7 computers online").

Not used: coloured lines beside table rows, boxes around every section, rows of number cards, badges with filled backgrounds, gradients, blobs, glass or glow.

## Tokens
- Ink `#1d1d1f`, softer text `#333336`, muted text `#5f5f64`. Page white, side menu and panels parchment `#f5f5f7`.
- One accent, blue `#0066cc`: primary buttons, links, focus, chart lines and the current page's icon.
- Status colours belong to status only: green online or resolved, amber delayed or acknowledged, red offline, open or critical. Readings turn amber or red only above their limit.
- Oak `#dcc4a0` is only for desks.
- Lines are faint grey and only separate rows. Radius: 10px fields, 16px panels, full pill for buttons and filters.
- Light and dark. It follows the device until the theme button is clicked. One click switches between light and dark with a short fade (`components/Theme.tsx`, next-themes as in shadcn/ui). The values above are the light ones; `.dark` in `globals.css` holds the dark ones. In dark, every page, section and menu has one background, `#1d1d20`; panels (`--panel`), controls and pop-ups are a step lighter so they stay visible. Use a token for every colour, never a hex value or `white`. Filled buttons use `--blue-fill`, because the dark theme's text blue is too light to sit behind white text.

## Type
Self-hosted Inter, so it looks the same on Windows and Ubuntu without internet. Page title 28px, section title 18px, body and tables 14px. Numbers use tabular figures. Monospace is only for commands and file names.

## Components
- `components/ui` holds shadcn/ui components (Radix underneath): table, select, sheet, alert dialog, tabs, switch, checkbox, dropdown menu, input. Change them there.
- `components/Kit.tsx` holds LabGuard's own pieces. Reuse these before writing new ones:
  - `Mark`: a status as icon and word. Status is never colour alone.
  - `Screen`: a PC's monitor. The landing page uses the same one.
  - `PageHeader`, `Facts`, `Notice`, `Empty`, `LoadError`, `RowsSkeleton`, `Field`, `Choice`, `SearchInput`, `CountTabs`, `Pager`.
  - `FormSheet`: forms open in a side panel, so the list stays in view.
  - `ConfirmButton`: asks before anything that stops a PC, an account or an incident.
- `components/AppShell.tsx` is the frame: side menu on wide screens, menu button on small ones, account menu at the bottom with Log out.

## Rules
- Every value comes from the API. Loading, empty and error states exist on every list, and errors offer a retry.
- Everything works by keyboard, with a visible focus ring. Touch targets are 44px on small screens.
- Wide tables scroll inside themselves. The page never scrolls sideways.
- Motion lasts 150 to 300ms and shows a change of state. It is off when the visitor asks for reduced motion.
- Sign-in is a form beside the lab after hours. Each finished field switches on a row of PCs. The lab side is dark in both themes.
- `/setup` is the full setup guide and is open to everyone. Keep it in step with `COLLEGE_TEST_GUIDE.md`.
