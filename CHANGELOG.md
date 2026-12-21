# Changelog

All notable changes to **Water Wizard Studio** are documented in this file.

## [3.4.0] - 2026-12-21
### Added
- **🧲 2D Axisymmetric Electrostatic Poisson/Laplace Solver & E-Field Lab** (`src/core/poissonSolver.ts`, `src/ui/efieldModal.ts`):
  - Solves cylindrical `∇ · (ε(r, z) ∇φ) = 0` on a `68×92` conservative finite-volume grid via Red-Black SOR in `~3–5 ms`.
  - Interactive mirrored beaker cutaway showing `|E|` (kV/mm) and Potential `φ` (V) heatmaps, marching-squares equipotential contours, electric field arrows, folded dry sleeve & humid rim moisture layers, peak corona/flashover marker, and a live `(r, z)` hover/touch probe.
- **Unified Physics Wiring (`src/core/physics.ts`, `src/core/compare.ts`):**
  - Replaced hardcoded foil `%` cutoffs and heuristic capacitance scaling with memoized `getCachedPoissonMetrics()` directly powering the main workbench and `⚖️ Compare` lab — including real middle-zone **Corona Loss** (air ionization bleed + extra ozone before full flashover).
- **Studio UI Polish (`index.html`, `src/styles.css`, `src/main.ts`):**
  - Decluttered the top-right bar from 13 pills into 3 clean groups + a floating `⚙️ View & Audio` popover (Graph, Music, SFX, Labels, Zoom) with zero overflow on phones and desktops.
  - Redesigned the Vessel Selection Bar into clean labeled groups (`Foil & Sleeve`, `Batch Volume`, `Water`, `Electrode`) with live `1%` Foil dragging (`C`, `|E|`, `SAFE/CORONA/FLASHOVER` updating in real time) and a direct `🧲 E-Field` shortcut.
  - Scaled the bottom Supply Shelf evenly across wide (`>= 1600px`) and ultrawide (`>= 2200px`) displays with larger hardware icons.

## [3.3.0] - 2026-12-20
### Added
- **Full Mobile & Tablet Touch Optimization (`index.html`, `src/styles.css`, `src/main.ts`, `src/viewport/studioViewport.ts`):**
  - Clean 2-row responsive top bar on tablets & smartphones with icon-only mode on phones so all controls stay accessible without hunting.
  - Always-visible sticky action strip (`⚡ Turn Power ON`, `60× Fast`, `Elec A/B`, `Lift`) at the top of the bottom dock on screens `<= 1024px`.
  - Auto-collapsing 1-line Coach Bar on phones & short landscape screens (with quick `✨ Do` button and 1-tap expand) + auto-hidden Live Graph (mutual exclusion with Step Card on narrow phones so cards never overlap).
  - Touch-first workbench canvas: `touch-action: none`, two-finger pinch-to-zoom, 1-finger pan on empty mat, finger-friendly socket/wire/electrode hitboxes, and dynamic safe-area portrait/landscape framing.
  - Mobile-clean `⚖️ Compare`, `🛒 Basket`, and `📖 Guide` modals + installable PWA `public/manifest.webmanifest` for full-screen Home Screen play.

## [3.2.0] - 2026-12-20
### Added
- **⚖️ A/B Experiment Compare Lab** (`src/core/compare.ts` + `src/ui/compareModal.ts`, inspired by *ihopethiswillfi* on [wizard.talk #762](https://wizard.talk/d/762-water-wizard-simulator)):
  - Open directly from the top bar (`⚖️ Compare`) to run two setups side-by-side in sync using the real deterministic physics engine.
  - Includes 8 curated single-variable battles (e.g., Smaller CW Beaker 350 mL vs 150 mL, Thin 1 mm vs Thick 3 mm Glass, Plastic Bag vs Glass at 1.5 kV, Dry vs Humid Bare Foil, Foil Rim Flashover Limit, 12 kV vs 20 kV Overclock, Classic 1-Vessel vs 2-Vessel Hyper, Spoon vs Platinum Purity) plus `📥 From Bench` import.
  - Highlights changed parameters on Rig B, renders live animated vessel schematics for both rigs, plots a synced dual charge curve, explains the physics delta with clickable `wizard.talk` links, and loads either rig straight onto the main workbench in 1 click.

### Fixed
- **GPU Canvas Resilience (`src/viewport/studioViewport.ts`):** Caps the full-screen `<canvas>` backing store to a safe ~2.8M pixel (~11 MB RGBA) budget on ultrawide/4K HiDPI displays and listens for `contextlost` / `contextrestored` + tab visibility recovery so the workbench survives Chromium GPU process resets under heavy system GPU load.

## [3.1.0] - 2026-12-16
### Added
- **1-Click Ready-to-Run Presets** (`Classic ⏚`, `Hyper OH⁻`, `Hyper HCOO⁻`) accessible right inside the left panel on any screen (requested by *ihopethiswillfi* on [wizard.talk #762](https://wizard.talk/d/762-water-wizard-simulator)).
- **⚡ Auto-Build Full Rig (Skip Setup)** button inside every guided lesson directly below *Show / Do This Step For Me* so experienced users can assemble and wire the entire lesson rig in one click and jump straight to charging & testing.
- **In-App Changelog Modal (`v3.1`)** linked from the bottom-right credit pill, plus this `CHANGELOG.md`.
- **Service Worker & One-Click Update Banner** (`public/sw.js` + `src/ui/pwaUpdate.ts`) with build-stamped versioned caches so repeat visits consume near-zero bandwidth and users get a live *Update Now* prompt on new deploys.

### Fixed
- **Symmetric 2-Vessel Hypercharging & Deliberate Cursed Water in Sandbox** (feedback from *Ædmin'golo* on [wizard.talk #762](https://wizard.talk/d/762-water-wizard-simulator)): Wiring Cursed Water (`+`) on Vessel A and Blessed Water (`−`) on Vessel B in Free Sandbox now works seamlessly with accurate particle polarity colors and zero false polarity warnings.

## [3.0.2] - 2026-12-15
### Changed
- **>10× Hosting Bandwidth Reduction:** Re-encoded all 3 real studio acoustic tracks to 64 kbps stereo AAC (`.m4a`, ~1 MB each), optimized all 21 WebP sprites (−58%), lazy-loaded the PCB diode modal diagram, and added immutable CDN caching headers for both Vercel (`vercel.json`) and Cloudflare Pages (`public/_headers`). Cold load reduced to `413 KB`.
- **Direct Official Shoppe Basket & Live Links:** Added zero-commission Shopify cart checkout directly to Ngolo's official Water Wizard Shoppe (`wizard.talk/p/4-shoppe`), and converted all `#<thread>` citations and `rabbithole.pdf` mentions into clickable links.
- **Creator & GitHub Attribution:** Added subtle bottom-right `@ElkimXOC · GitHub ↗` credit pill and Guide credits.

## [3.0.0] - 2026-12-11
### Added
- Clean-room TypeScript + Vite photorealistic 2.5D studio simulator with **6 Guided Lessons + Empty Free Workbench Sandbox**.
- Integrated `1 µF` Capacitor Multimeter (`1 mV = 1 nC`, `1 V = 1 µC`), live top-right charging curve, interactive Zapper PCB Diode Inspector, live 2-lead Candle Flame polarity check, real-time `2 MΩ` bleeder backwash drain animation, animated Vinolok bottling, frost-line Cursed Water burial cutaway, full Undo (`Ctrl+Z`), and real Creative Commons acoustic soundtrack.
