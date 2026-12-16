# Changelog

All notable changes to **Water Wizard Studio** are documented in this file.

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
