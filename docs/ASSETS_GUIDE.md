# LabGuard Landing Page Visual Assets Guide

> **What the page uses now:** `lab-monitor.webp`, `lab-desk.webp`, `privacy.webp` and `questions.webp`. They are cut-outs with transparent backgrounds. `lab-monitor.webp` comes from the original PNG file of asset 1 below. The other three were generated with Gemini from the prompts in the next section. The older specifications below are kept for reference.

## Cut-outs for the privacy and questions sections

Export as PNG at the highest resolution. Convert to WebP, save as `privacy.webp` and `questions.webp`, and update `width` and `height` in `app/page.tsx`. If the tool paints a grey checkerboard instead of real transparency, ask for a plain, flat white background and remove it afterwards.

### "It watches machines, not people."

```
Ultra-realistic studio product photograph of one object group: a slim silver aluminium desktop monitor on a flat metal stand, with a small matte aluminium privacy shutter closed over its webcam at the top edge. The dark screen shows only three simple rounded horizontal bars in soft green, like hardware levels. In front of the stand sits a small solid aluminium padlock with one tiny blue status light (#0066cc). The idea: the machine is measured, the person stays private.

Style: premium minimal industrial design, bead-blasted matte aluminium, dark glass and a small touch of light oak, precise edges, clean and calm. Soft diffused studio light from the upper left, gentle highlights, natural colours, 85mm lens, everything in sharp focus. Three-quarter view from slightly above, turned a little to the right.

Background: fully transparent (PNG with alpha channel). Isolated cut-out only: no backdrop, no floor, no table, no wall, no cast shadow, no reflection, no glow around the object. Clean, crisp edges that look right on both a white page and a near-black page.

Composition: landscape 3:2, whole object visible, centred, with a small even margin, nothing cropped. Highest resolution, 4K.

Do not include: people, faces, hands, eyes, any text, letters, numbers, logos, brand marks, watermark, checkerboard pattern, neon, holograms, cartoon or plastic toy look.
```

### "Common questions."

```
Ultra-realistic studio product photograph of one object group: three thick rounded cards standing at a slight angle in a small light oak holder, like index cards. The two back cards are matte aluminium. The front card is frosted glass with one raised question mark in its centre, softly lit from inside in blue (#0066cc). One blue network cable with a clear connector curls neatly against the base. The idea: clear, simple answers about lab computers.

Style: premium minimal industrial design, bead-blasted matte aluminium, dark glass and a small touch of light oak, precise edges, clean and calm. Soft diffused studio light from the upper left, gentle highlights, natural colours, 85mm lens, everything in sharp focus. Three-quarter view from slightly above, turned a little to the right.

Background: fully transparent (PNG with alpha channel). Isolated cut-out only: no backdrop, no floor, no table, no wall, no cast shadow, no reflection, no glow around the object. Clean, crisp edges that look right on both a white page and a near-black page.

Composition: landscape 3:2, whole object visible, centred, with a small even margin, nothing cropped. Highest resolution, 4K.

Do not include: people, hands, speech bubbles, any words, letters or numbers other than the single question mark, logos, brand marks, watermark, checkerboard pattern, neon, holograms, cartoon or plastic toy look.
```

This guide defines the 5 primary visual assets and the OpenGraph social card for the LabGuard landing page, strictly adhering to the **Apple Design System** specified in [docs/DESIGN.md](file:///C:/Users/nisha/Desktop/LabGuard-OpenCode-Starter/docs/DESIGN.md).

### "At home on Windows and Ubuntu."

Made and in use as `lab-desk.webp` on the landing page and `/setup`.

```
Ultra-realistic studio product photograph: two identical slim aluminium desktop monitors side by side on one long light oak desk, seen straight from the front at eye level. The left screen shows a calm blue abstract wallpaper of soft folded ribbons, with a thin light taskbar of small plain icons centred at the bottom. The right screen shows an abstract wallpaper of large flat shapes in deep purple and warm orange, with a thin dark dock of small plain icons down its left edge. Each screen has one small white rounded card in the middle with a green tick and three simple green bars. Between the two stands sits a small aluminium network switch, with one blue network cable running neatly from it to each monitor. The idea: two different systems, one lab, both connected.

Style: premium minimal industrial design, bead-blasted matte aluminium, dark glass and light oak, precise edges, clean and calm. Soft diffused studio light from the upper left, gentle highlights, natural colours, 85mm lens, everything in sharp focus.

Background: fully transparent (PNG with alpha channel). Isolated cut-out only: no backdrop, no wall, no floor, no cast shadow behind the desk, no glow. Clean, crisp edges that look right on both a white page and a near-black page.

Composition: very wide 2:1 landscape. The desk top runs the full width and touches both the left and right edges of the image. The monitors are large and centred, fill most of the height and are not cropped. Only the desk top and its front edge are visible at the bottom, no legs. Highest resolution, 4K.

Do not include: people, hands, keyboards, mice, any text, letters, numbers, logos, brand marks, watermark, checkerboard pattern, neon, holograms, cartoon or plastic toy look.
```

### GitHub README banner

Made and in use as `docs/images/banner.webp`. The logo and text were added on top.

```
Ultra-realistic wide studio photograph of a small, tidy college computer lab in the evening: two rows of slim aluminium monitors on light oak desks, receding gently into the distance on the right side of the image. Most screens glow softly with three simple green horizontal bars. One screen in the front row glows amber with a simple clock symbol, so the eye goes to it. The idea: you can see at a glance which PC needs help.

Style: premium minimal industrial design, bead-blasted matte aluminium, dark glass and light oak, precise edges, clean and calm. Soft diffused studio light from the upper left, gentle highlights, natural colours, 85mm lens, everything in sharp focus.

Background: one flat, solid dark colour, exactly #1D1D20, filling the whole image and the entire left side, with no gradient and no vignette. The desks fade softly into that colour at the edges.

Composition: very wide 2:1 landscape. The left 45 percent is completely empty flat background, reserved for a logo and title added later. All objects stay in the right 55 percent. Highest resolution, 4K.

Do not include: people, any text, letters, numbers, logos, brand marks, watermark, windows, posters, neon, holograms, cartoon or plastic toy look.
```

### GitHub README "How it works" picture

Made and in use as `docs/images/how-it-works.webp`. The labels were added on top.

```
Ultra-realistic studio product photograph of three objects in one straight line, evenly spaced, joined from left to right by one blue network cable. Left: a small group of three slim aluminium lab monitors, each screen showing three simple green bars. Middle: one compact aluminium server box with a single small blue status light (#0066cc). Right: an open aluminium laptop whose screen shows a neat grid of small rounded squares, all green except one amber. The idea: lab PCs send readings to one server, and staff see them in one place.

Style: premium minimal industrial design, bead-blasted matte aluminium, dark glass and light oak, precise edges, clean and calm. Soft diffused studio light from the upper left, gentle highlights, natural colours, 85mm lens, everything in sharp focus.

Background: one flat, solid dark colour, exactly #1D1D20, filling the whole image, with no gradient and no vignette. Only a very soft contact shadow under each object.

Composition: very wide 21:9 landscape, straight front view from slightly above, all objects the same visual size, generous empty space above and below, nothing cropped. Highest resolution, 4K.

Do not include: people, hands, arrows, any text, letters, numbers, logos, brand marks, watermark, neon, holograms, cartoon or plastic toy look.
```

---

## 1. Unified Art Direction & Color Palette

All assets must feel like they belong in the same Apple museum exhibition:
- **Materials**: Matte anodized Space Grey aluminum, bead-blasted natural titanium, optical glass with subtle anti-reflective coating, frosted acrylic with warm sub-surface scattering.
- **Lighting**: Diffused gallery softbox studio lighting, clean rim light, soft ambient morning sunlight (5000K-5500K daylight), no harsh lens flares.
- **Color Harmony**:
  - Core Canvas: Pure White (`#ffffff`), Parchment (`#f5f5f7`), Near-Black Dark Tiles (`#272729` / `#2a2a2c`).
  - Action & Signal: Action Blue (`#0066cc`), Dark Blue Accent (`#2997ff`), Emerald Status Green (`#16a34a`).
  - Ambient Grain Glow: Deep Charcoal (`#120f17`), Espresso Rust (`#2a0f0a`), Burnt Amber (`#9a3412`), Warm Orange (`#f97316`), Soft Peach (`#fed7aa`).
- **Composition & Perspective**: Orthographic or straight-on 1-point / 2-point perspective, 50mm or 85mm lens, f/4 aperture for crisp edge-to-edge clarity, signature Apple soft contact shadow (`rgba(0, 0, 0, 0.22) 3px 5px 30px`).
- **Strict Exclusions**: No cartoonish 3D elements, no cheesy smiling stock actors, no neon cyberpunk holograms, no clip-art icons, no fake matrix code rain.

---

## 2. Asset Specifications & AI Prompts

### Asset 1: Hero Fleet Command Display
- **Target File**: `apps/web/public/images/hero-fleet-display.webp`
- **Location**: Section `#overview` (Hero canvas `#ffffff`)
- **Aspect Ratio**: 16:9 (`--ar 16:9`) or 21:9 (`--ar 21:9`)
- **Concept**: A high-end 32-inch studio display resting on a solid brushed aluminum pedestal on a pure white gallery desk. The screen displays the LabGuard fleet management matrix with dark glassmorphic cards, live CPU/RAM sparklines, green health badges, and an architecture diagram. Soft diffused studio lighting with a subtle floor contact drop shadow.

#### Midjourney v6.1 Prompt:
```
Apple product photography of an ultra-thin 32-inch studio display monitor on a minimalist anodized aluminum stand resting on a pure white studio surface. The screen showcases a clean, elegant dark-mode computer lab fleet monitoring dashboard with real-time hardware telemetry graphs, green status badges, and typography reminiscent of SF Pro Display. Diffused gallery studio lighting, soft natural contact shadow underneath, immaculate industrial design, 85mm lens, shot on Hasselblad, pristine museum quality, ultra-detailed, photorealistic --ar 16:9 --style raw --v 6.1
```

#### Flux.1 / Stable Diffusion Prompt:
```
Photorealistic commercial product render of an Apple Studio Display on a minimalist brushed titanium stand, centered on an immaculate pure white studio surface. On the screen is a sophisticated dark-mode collegiate workstation fleet dashboard named LabGuard, featuring dark graphite cards, subtle glowing green telemetry indicators, and clean telemetry graphs. Soft ambient gallery lighting, delicate contact shadow beneath the base, no reflections, 8k resolution, crisp industrial design.
```

---

### Asset 2: Sub-Second Telemetry Hardware Pulse
- **Target File**: `apps/web/public/images/telemetry-pulse.webp` (with `telemetry-pulse.png` optimized fallback)
- **Location**: Section `#telemetry` (Dark tile `#272729`)
- **Aspect Ratio**: 16:9 (`--ar 16:9`)
- **Concept**: Extreme macro photograph of a custom microchip and telemetry processor board. Matte black silicon circuit board with glowing warm copper and amber traces (`#f97316`, `#9a3412`), under a frosted optical glass heat spreader. Represents zero-overhead, sub-second native hardware metrics.

#### Midjourney v6.1 Prompt:
```
Macro architectural photography of a custom matte-black semiconductor hardware module resting on dark basalt stone. Finely etched copper and warm amber circuit traces glowing subtly with soft warmth (hex #f97316 and #9a3412), covered by a frosted optical glass enclosure with laser-engraved typography "10s PULSE ENGINE". Moody low-key studio lighting with warm amber rim light, shallow depth of field, high-precision industrial engineering, Hasselblad H6D-100c, 100mm macro lens --ar 16:9 --style raw --v 6.1
```

#### Flux.1 / Stable Diffusion Prompt:
```
Extreme macro shot of a sleek matte black microprocessor PCB on a dark granite pedestal. Fine micro-circuitry illuminates with deep amber and burnt orange light conduits, dissipating through a smoky semi-transparent quartz glass lid. Elegant, whisper-quiet computing architecture, cinematic ambient lighting matching dark amber grain, ultra-sharp focus on central chip, zero noise, master industrial photography.
```

---

### Asset 3: Zero-Surveillance Privacy Enclave
- **Target File**: `apps/web/public/images/privacy-enclave.webp`
- **Location**: Section `#privacy` (Parchment canvas `#f5f5f7`)
- **Aspect Ratio**: 16:9 (`--ar 16:9`) or 4:3 (`--ar 4:3`)
- **Concept**: A precision-milled solid aerospace titanium token and optical crystal hardware key resting on an off-white architectural pedestal. Features an engraved minimalist cryptographic shield and a single tiny Action Blue LED (`#0066cc`). Communicates mathematical privacy, token-based authorization, and FERPA compliance.

#### Midjourney v6.1 Prompt:
```
Museum product photography of a precision-machined solid titanium hardware security enclave token resting on an off-white limestone pedestal. Minimalist geometric shield emblem laser-etched into bead-blasted metal surface, a discreet pinpoint sapphire blue LED indicator (hex #0066cc) glowing softly. Clean parchment background (hex #f5f5f7), soft diffused window light from the upper left, subtle contact shadow, Braun and Apple industrial design ethos, pristine, tactile, high-end security hardware --ar 16:9 --style raw --v 6.1
```

#### Flux.1 / Stable Diffusion Prompt:
```
Close-up product shot of a luxury hardware cryptographic module made of matte space-grey titanium and chamfered optical glass, positioned on a smooth off-white travertine plinth. The module features an etched zero-surveillance shield motif and a single quiet blue LED indicator. Clean architectural parchment background, soft morning ambient light, Dieter Rams aesthetic, 8k resolution, razor-sharp textures.
```

---

### Asset 4: 9 AM Lab Readiness & Autonomous Triage
- **Target File**: `apps/web/public/images/lab-readiness.webp`
- **Location**: Section `#alerts` (Dark tile `#2a2a2c`)
- **Aspect Ratio**: 21:9 (`--ar 21:9`) or 16:9 (`--ar 16:9`)
- **Concept**: A cinematic architectural interior photograph of a university computer lab at 6:30 AM before students arrive. Warm golden dawn sunlight streams through floor-to-ceiling glass windows across rows of workstations. Every monitor displays a calm green "All Systems Verified • Ready for 9 AM Lab" status. Pristine, tranquil, perfectly orderly, zero people.

#### Midjourney v6.1 Prompt:
```
Architectural photograph of a modern collegiate computer science lab at dawn. Rows of high-end minimalist student workstations with dark ash wood desks and sleek monitors. Soft warm morning sunlight streaming horizontally through large architectural windows, casting warm amber highlights across the floor. On every screen, a clean dashboard softly glows with green operational status badges. Calm, serene, pristine, no humans, perfectly organized, captured on 35mm architectural tilt-shift lens, cinematic atmospheric lighting --ar 21:9 --style raw --v 6.1
```

#### Flux.1 / Stable Diffusion Prompt:
```
Wide-angle interior architectural photo of a state-of-the-art university computer laboratory at sunrise. Golden hour dawn light filtering through tall glass facade onto organized rows of desktop workstations. All screens display a minimalist green health confirmation interface. Impeccable order, tranquil campus atmosphere, warm amber sun beams interacting with cool studio shadows, high dynamic range, editorial architectural magazine quality.
```

---

### Asset 5: Dual-OS Campus Infrastructure Matrix
- **Target File**: `apps/web/public/images/dual-os-specs.webp`
- **Location**: Section `#specs` (Light canvas `#ffffff`)
- **Aspect Ratio**: 16:9 (`--ar 16:9`)
- **Concept**: Dual precision displays arranged side-by-side on an architectural aluminum desk. The left display shows a clean Windows 11 enterprise desktop running the LabGuard service; the right display shows Ubuntu 24.04 LTS terminal output verifying the lightweight stdlib agent. A single braided royal-blue Ethernet cable joins them into a discrete brushed metal switch rack.

#### Midjourney v6.1 Prompt:
```
Studio product photography of two matching ultra-thin borderless monitors positioned side by side on a light oak architectural desk. The left monitor displays Windows 11 enterprise interface with a clean fleet agent card; the right monitor displays Ubuntu Linux 24.04 with a minimalist terminal verifying sub-15MB RAM telemetry daemon. Single clean blue Ethernet cable neatly routed into a brushed metal desktop switch. Crisp white studio background, diffused daylighting, pristine tech setup, Apple hardware aesthetic --ar 16:9 --style raw --v 6.1
```

---

### Asset 6: OpenGraph Social Banner
- **Target File**: `apps/web/public/og-image.png`
- **Location**: Metadata (`/og-image.png`, 1200 × 630 px)
- **Concept**: Official social card featuring the deep charcoal canvas, warm amber Grainient ambient glow in the top-right corner, crisp SF Pro headline "LabGuard • Fleet Clarity. Total Privacy.", and a floating glassmorphic telemetry card.

#### Midjourney v6.1 Prompt:
```
A minimalist graphic banner, dark obsidian background (hex #120f17) with a soft ambient warm amber and burnt orange light bloom in the upper right corner (hex #f97316, #9a3412). In the center floats a frosted glassmorphic card with clean white typography "LabGuard" and a glowing cyan heartbeat telemetry wave. Ultra-clean Apple keynote presentation aesthetic, 1200x630 composition, modern, premium enterprise security --ar 16:9 --style raw --v 6.1
```

---

## 3. How to Integrate into the Web App

Save your generated `.webp` or `.png` images in `apps/web/public/images/`:
```
apps/web/public/images/
├── hero-fleet-display.webp
├── telemetry-pulse.webp
├── privacy-enclave.webp
├── lab-readiness.webp
├── dual-os-specs.webp
└── og-image.png
```

Then in [apps/web/app/page.tsx](file:///C:/Users/nisha/Desktop/LabGuard-OpenCode-Starter/apps/web/app/page.tsx), use Next.js `Image` or standard responsive `<img>` tags inside the respective product frames with the system shadow:
```tsx
<div className="apple-product-frame apple-product-shadow">
  <img
    src="/images/hero-fleet-display.webp"
    alt="LabGuard Fleet Intelligence Console on 32-inch Studio Display"
    className="apple-product-image"
    loading="eager"
  />
</div>
```
