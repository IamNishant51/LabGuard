# Landing page redesign plan

Status: built on 28 December 2026. Differences from the plan:

- Magic UI's Terminal was replaced by a plain text panel (reasons in `docs/DECISIONS.md`, ADR-016).
- On a phone, PC details open in the same pop-up as on a computer, not a bottom sheet.
- The Ubuntu tab shows what the script prints. It has not been run on a real Ubuntu PC.

## 1. The main idea

Show the product first. Today the real console appears about 2,250 px down the page at 1440 px wide, after three photo sections. A visitor sees a circuit board before they see what LabGuard does.

The new first screen is a **lab room you can use**: a plan of 24 seats, each one a PC with its status. Select a seat and it shows exactly what LabGuard reads from that PC. Because the list is so short, the same view also explains the privacy promise.

## 2. What the research showed

Sites opened on 28 December 2026:

| Site | What it does | What we take | What we avoid |
|---|---|---|---|
| [LabStats](https://labstats.com/) (closest competitor) | Benefit headline, small tilted monitor picture, long paragraphs, customer counts and quotes | Speak to college lab staff directly | Long text, stock-photo circles, a product picture too small to read |
| [Level](https://level.io/) (device monitoring) | Short headline, two buttons, then a working copy of its device table | The product itself, live on the page | Dark background with dot pattern, very long page |
| [Beszel](https://beszel.dev/) (open-source monitoring) | One-line description, screenshot in the first screen, setup link | Plain words and a visible route to setup | Gradient logo, row of icon cards |
| [Tailscale](https://tailscale.com/) | Plain headline, one main button, light background | A calm page with one clear action | Row of feature cards |

Guidance used:

- [Baymard](https://baymard.com/blog/highlight-saas-ui) found that 35% of software sites do not show their interface prominently enough. (Figure read from a search summary, not the full article.)
- [Nielsen Norman Group on footers](https://www.nngroup.com/articles/footers/): people go to the footer on purpose, or as a last resort. It should be consistent, predictable and easy to find, and should repeat the main links on long pages.

LabGuard has no customers yet, so the page has **no testimonials, logos, or user counts**. Its proof is the working product and the short list of what it reads.

## 3. Page structure

Six sections become five, plus the footer. Target: under 130 words of copy outside the demo.

| # | Section | Content | Image | Components |
|---|---|---|---|---|
| 1 | **Navigation** | LabGuard, four links, Sign In | None | shadcn `Button`; `Sheet` for the phone menu |
| 2 | **Hero: the lab room** | "Know every lab PC. Respect every student." Sign In, plus "How setup works". Below it, the 24-seat room | `hero-fleet-display` moves to section 4 | shadcn `ToggleGroup` (filter by status), `Popover` (PC details), `Badge` |
| 3 | **Privacy** | Two lists side by side: "Reads" and "Never reads" | `privacy-enclave` | Plain HTML lists, Lucide icons |
| 4 | **From alert to fixed** | Three views to switch between: Overview, Alert, Incident. Real screenshots | `hero-fleet-display` as the lead-in; real console screenshots | shadcn `Tabs` |
| 5 | **Setup** | Three steps, with real output from the connect script | `dual-os-specs` | shadcn `Tabs` (Windows, Ubuntu); Magic UI `Terminal` |
| 6 | **Questions** | Four short answers: Does it slow PCs? Can it control them? Does it need internet? What if the server stops? | `telemetry-pulse` | shadcn `Accordion` |
| 7 | **Footer** | Sign-in row, two groups of links, closing line | None | Built |

All four remaining photos stay. `obsidian-banner` is no longer used anywhere, but the file is kept.

### The lab room in detail

- **Seats:** 24 in four rows, with a gap for the aisle, as a real lab is laid out.
- **Status:** the same four the console uses: Online, Delayed, Offline, Not connected. Each has an icon and a word, never colour alone.
- **Details:** computer name, operating system, CPU, memory, disk, agent version, last check-in. Nothing else, because the agent sends nothing else.
- **Label:** "Demo data" is always visible. The room never claims to be a live college.
- **Keyboard:** Tab reaches the room, arrow keys move between seats, Enter opens details, Escape closes them.
- **Phone:** the same seats at four per row, each at least 44 px. Details open in a sheet from the bottom.

## 4. Look

- **Colour:** white and light grey, with `#0066cc` for actions only. Green, amber and red appear only as PC status, using the console's own colours. No dark sections, since the page is read in a bright office or lab.
- **Type:** Inter stays, as `docs/DESIGN.md` recommends for non-Apple computers. Headlines are smaller than now (up to 72 px) so the lab room is visible on the first screen.
- **Shape:** pill buttons, 18 px corners on panels, square edges on photos. Shadows only under product screenshots.
- **Motion:** one moment. When the page opens, seats switch on row by row in under a second. It is skipped when the visitor has reduced motion turned on.

## 5. Component libraries

| Library | Used for | Why |
|---|---|---|
| [shadcn/ui](https://ui.shadcn.com/docs/installation/manual) | Button, Badge, Tabs, Accordion, Popover, Sheet, ToggleGroup | The code is copied into the project, so we can restyle it. Keyboard support is built in |
| [Magic UI](https://magicui.design/docs/components/terminal) | Terminal only | Installs through the shadcn command |
| Lucide | Icons | Already required by `AGENTS.md` |

Not used: glowing borders, gradient text, particles, animated backgrounds and icon-card grids. `AGENTS.md` rules most of them out, and they are what makes pages look generic.

### Technical risks

1. **Tailwind could change the console.** shadcn needs Tailwind CSS, which resets default page styles. We leave out that reset (Tailwind supports this) so console pages keep their look.
2. **Existing styles would override shadcn.** Tailwind puts its styles in layers, and the plain rules in `globals.css` (`a`, `h1`, `h2`, `button`) beat layered ones. `globals.css` moves into a lower layer.
3. **React 18.** The project has React 18.3.1. Current shadcn components are written for React 19, so we upgrade first. The installed Next.js 16 accepts both versions.
4. **One name clash.** A quick check of common class names found `.badge` in `globals.css`. The shadcn version is a component, so they can coexist, but it needs checking.
5. **Offline use.** Everything is bundled at build time. The college network needs no internet to show the page.

## 6. Build order

Each step ends with a working page.

1. **Foundation:** upgrade React, add Tailwind and shadcn, move `globals.css` into a layer. Compare every console page before and after. Stop here if anything moved.
2. **Lab room:** seats, filter, details, keyboard and phone versions.
3. **Navigation and hero.**
4. **Privacy, alert views, setup, questions.** Take new screenshots from the demo data and copy setup output from a real run.
5. **Checks and docs:** update `docs/DESIGN.md` and `docs/DECISIONS.md` (new dependencies).

## 7. Done means

- The lab room is visible without scrolling at 1440 x 900 and starts on the first screen at 375 x 812.
- No sideways scrolling at 375, 768, 1440 and 1920 px.
- Every control works by keyboard with visible focus, and text contrast is at least 4.5:1.
- Every link leads somewhere a signed-out visitor can open.
- Console pages look the same as before.
- Type check, lint, build and the existing tests pass.

### Footer (built)

The image is gone. The footer now has a sign-in row, two headed link groups (Product, Help) and a closing line, on light grey.

## 8. Your decisions

1. **Libraries:** approve adding Tailwind and shadcn/ui and upgrading to React 19? Recommended: yes.
2. **Hero:** approve replacing the hero photo with the lab room, and moving the photo further down? Recommended: yes.
3. **Source code link:** the GitHub address returns "not found" to signed-out visitors, so it was removed from the page. If you make the repository public, it goes back in the footer.
