# UI/UX design system

## Direction
A dignified, authoritative collegiate operations tool designed for university and college computer lab administrators, faculty, and IT staff. Optimize for scanability, dense and readable data ledgers, clear hardware health, and quick operator workflows. Strictly avoid generic AI-generated dashboard tropes: no decorative blobs, floating glassmorphism blur cards, glowing neon borders, giant hero artwork, or meaningless cards.

## Tokens (Collegiate Fleet Operations System)
- Background `#F4F6FA`, surface `#FFFFFF`, inset wash `#EDF2F7`
- Foreground `#0F172A`, muted text `#475569` (high contrast WCAG AA compliant)
- Border `#D1D9E2`, strong border `#94A3B8`, subtle border `#E2E8F0`
- Collegiate Ink `#0C1A2E` (top bar, primary buttons), ink hover `#07101D`, ink mid `#162A45`
- Signal `#D97706` (active-nav indicator, items requiring intervention)
- Focus `#2563EB` (visible 2px focus ring with 2px offset everywhere)
- Status stamps (accessible tinted fill + border + text label together):
  - ok / online: Oxford Forest `#15803D` on `#ECFDF5`, border `#A7F3D0`
  - warn / stale: Collegiate Amber `#B45309` on `#FFFBEB`, border `#FDE68A`
  - bad / offline: Cardinal Crimson `#B91C1C` on `#FEF2F2`, border `#FECACA`
  - info / queued: Academic Cobalt `#1D4ED8` on `#EFF6FF`, border `#BFDBFE`
  - neutral / deactivated: Slate `#475569` on `#F1F5F9`, border `#CBD5E1`
- Radius: `4px` (stamps/inputs), `8px` (cards/panels), `12px` (modals); mono stack for hostnames, IDs, IPs, and timestamps.
- Dark scheme mirrors the same collegiate roles with midnight study hall slate (`#090E17` / `#111A27`).

## Motion & Subtle Micro-Interactions (Native CSS, Zero Dependency)
- **Skeleton Shimmer**: Zero-layout-shift shimmering placeholders (`@keyframes shimmer` 1.8s) for summary cards, ledger tables, charts, and detail views while fetching data.
- **Live Heartbeat Pulse**: Real-time pulsating emerald indicator (`@keyframes pulseDot`) next to active online workstations.
- **Micro-Transitions**: Fast 140ms `ease` on buttons, row hover highlights, select menus, and link underlines.
- **Action Spinners**: Compact rotating loader (`.spin`) for in-flight button actions (e.g. Syncing, Acknowledging, Enrolling).
- **Smooth Entry**: Subtle 200ms cubic-bezier entry (`.fade-in`) on page navigation.
- **Accessibility**: `@media (prefers-reduced-motion: reduce)` strictly eliminates all transitions, shimmers, and animations.

## Typography
Use system sans-serif (offline-safe); mono only for IDs, hostnames, agent versions, and timestamps.
- Page title 22px, weight 700.
- Section title 14px, weight 700 uppercase, with a 1px border rule.
- Body 14px, line-height 1.55.
- Table 13.5px; `th` 11px/700/uppercase.
- Numbers and timestamps use `font-variant-numeric: tabular-nums` for alignment.

## Layout
- Desktop content max width 1200px.
- Institutional Top Bar 56px with collegiate monogram shield, department subtitle, user avatar with role chip (`Admin` / `Staff` / `Viewer`), and mobile overflow menu.
- Tables are ledgers: inset header row, sticky headers on desktop, row hover, and a 3.5px colored status spine on the first cell.
- Responsive horizontal table wrapper with smooth scroll.

## Done checklist
API-backed values; keyboard-only navigation; accessible contrast; skeleton loading states on all asynchronous data; subtle restrained micro-animations; zero external CSS or icon libraries.
