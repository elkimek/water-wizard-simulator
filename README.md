<p align="center">
  <img src="assets/icon.svg" width="68" height="68" alt="Water Wizard Studio Icon">
</p>

<h1 align="center">Water Wizard Studio</h1>

<p align="center">
  <strong>Interactive browser-based electrostatic water-charging laboratory &amp; educational simulator</strong><br>
  Built faithfully from the primary guides, chemistry, safety protocols, and hardware documented on
  <a href="https://wizard.talk/">wizard.talk</a> &amp; <a href="https://wizard.talk/rabbithole.pdf">rabbithole.pdf</a>.
</p>

<p align="center">
  <a href="https://water-wizard-simulator.vercel.app"><strong>⚡ Live App (Vercel)</strong></a> ·
  <a href="https://wizard.talk/"><strong>wizard.talk Community</strong></a> ·
  <a href="https://wizard.talk/p/4-shoppe"><strong>Official Water Wizard Shoppe</strong></a> ·
  <a href="LICENSE"><strong>MIT License</strong></a>
</p>

<p align="center">
  <a href="https://water-wizard-simulator.vercel.app">
    <img src="docs/preview.png" alt="Water Wizard Studio — 20 kV Super-Zapper two-vessel setup with 1 µF multimeter and live charging curve" width="100%">
  </a>
</p>

---

## What Is This?

**Water Wizard Studio** is a zero-install, 100% client-side interactive simulator designed to teach complete beginners how electrostatic water charging works—from safe 9V starter setups all the way to 20 kV two-vessel hypercharging—while letting you safely explore mistakes (reversed polarity, bare-hand HV shocks, dielectric breakdown, rim flashover, humid leakage, and `2 MΩ` zapper backwash) before touching real hardware.

Every `#<thread>` citation and `rabbithole.pdf` reference inside the simulator is a **live clickable link** straight to the corresponding primary source on [wizard.talk](https://wizard.talk/).

---

## Curriculum: 6 Guided Lessons + Free Workbench Sandbox

| Mode | Method | Target & Key Concepts |
| --- | --- | --- |
| **Lesson 1** | **9V Plastic Bag (1-Vessel Classic Lift)** | Safe `9 V` starter · `30 µm` bag · aluminum foil + dry sleeve · `1 µF` series cap multimeter → Earth (`1 mV = 1 nC`) · withdraw spoon **first**, then lift (`~20 nC`). |
| **Lesson 2** | **9V Dual-Vessel Starter (New Method)** | Stacked `4× 9V` (`36 V`) · cross-wired 2-vessel loop (no lifting, no earth ground) · paired Blessed (`−`) & Cursed (`+`) water · `1 µF` Faraday foil-cup verification · frost-line CW burial. |
| **Lesson 3** | **Modded Zapper 1.5 kV + Glass (1-Vessel)** | Interactive **Zapper PCB Diode Polarity Inspector** (silver stripe = `+` Cursed) · `1 mm` borosilicate beaker · `99.95%` Platinum (`2 mm` shallow tip) · Class-0 HV gloves · stacked lift cycles. |
| **Lesson 4** | **Zapper Two-Vessel Hypercharge (1.5 kV)** | Continuous `−1,500 µC/L` hypercharging · Universal Golden Rule (**withdraw electrodes BEFORE power OFF** to prevent `2 MΩ` bleeder backwash) · `1 µF` meter verification · Vinolok & CW burial. |
| **Lesson 5** | **CO₂ Water + Boron Diamond (`HCOO⁻` Formate)** | SodaStreamed CO₂ distilled water + Si-substrate **Boron-Doped Diamond (BDD)** wafer (`15.3 × 7.8 × 0.8 mm`) synthesizing carbon-based `HCOO⁻` formate (`−2,500 µC/L`). |
| **Lesson 6** | **Super-Zapper Master (12–20 kV Overclock)** | Live 2-lead **Candle Flame Polarity Test** (flame bends toward `−`, away from `+`) · `5 V` overclock (`12 kV → 20 kV`) · wide cable spacing & dry glass rim (`< 78%` foil height) · Shoppe-grade `−10,000+ µC/L`. |
| **★ Sandbox** | **Free Workbench Sandbox** | Starts completely empty. Place any 1- or 2-vessel configuration, customize `250 / 350 / 600 mL` volumes, drag foil height (`40–95%`), swap/remove electrodes, save/load bench presets, or load the one-click `⚡ 20kV 2×600mL` rig. |

---

## Key Features

- **Hands-On Photorealistic 2.5D Studio Workbench** — Drag or click items from the Supply Shelf onto the cutting mat, rearrange hardware freely, scroll to zoom, and clip color-coded alligator leads (`Black −`, `Red +`, `Green ⏚ Earth`) directly between binding pins.
- **Integrated `1 µF` Capacitor Multimeter (`Q = C × V`)** — Built into every lesson:
  - `1 mV = 1 nC` and `1 V = 1 µC` across a non-polarized `1 µF` film capacitor.
  - Positive `+mV / +V` on foil discharge confirms **Negative (`−`) Blessed Water**; negative `−mV / −V` warns **Positive (`+`) Cursed Water**.
  - Models stray charging voltage while dipped (1-vessel) and post-charge Faraday Foil-Cup verification (2-vessel), paired with a live top-right **Charge & `1 µF` Curve**.
- **Authentic Physics & Real-Time Failure Modes**
  - **2 MΩ Zapper Bleeder Backwash** ([#562](https://wizard.talk/d/562-what-to-expect-from-new-method)): Turning power OFF while electrodes remain dipped visibly drains charge back through both electrodes into the zapper, crashing the live curve in real time (mitigated by withdrawing electrodes first or adding a `1N4148` blocking diode chain).
  - **HV Safety & Hazards**: Bare-hand HV shock warnings, dielectric breakdown when pairing `≥ 1,500 V` with `30 µm` plastic bags, HV rim flashover when foil wraps too high, tight-cable air-gap arcs, humid moisture-bridge leakage (`~85%` loss on uninsulated foil), deep-electrode droplet loss (`25 mm` vs `2 mm`), and reversed-polarity `H⁺` Cursed Water detection.
- **Polarity, Water Field Tests, Preservation & Ethical Disposal**
  - **Polarity checks**: Interactive Zapper PCB Diode Inspector ([#47](https://wizard.talk/d/47-lesson-2-making-the-fountain-of-youth)) and live 2-lead Candle Flame deflection ([#661](https://wizard.talk/d/661-which-side-is-negativepositive)).
  - **Field tests**: `1 µF` Coulomb Meter ([#74](https://wizard.talk/d/74-how-to-measure-charge)), Orange Juice smoothness ([#400](https://wizard.talk/d/400-frequently-asked-questions)), Spinjitzu vortex ([#593](https://wizard.talk/d/593-the-spinjitzu-test)), Red Cabbage pH, and 45° Laser Refraction.
  - **Bottling & CW burial**: Animated borosilicate funnel pour into a 350 mL Vinolok-sealed glass bottle ([#21](https://wizard.talk/d/21-storage)), 30 mL Blue Dropper & Mist Spray bottles, and frost-line Cursed Water containment (HDPE bottle → floating silicone oil → PTFE Teflon tape → deep underground burial cutaway, [#486](https://wizard.talk/d/486-disposing-cursed-water) / [#664](https://wizard.talk/d/664-storage-and-disposal-reagent-bottles-and-pvc-capsules)).
- **Direct Official Shoppe Basket (Zero Commission)** — Every official hardware item (`Super-Zapper`, `Zapper`, `Boron-Doped Diamond`, `99.95% Platinum Electrode`, `Alligator Cables`, `30 mL Dropper/Spray`, `350 mL Charged Water`, `Stickers`) links directly to **Ngolo's official Water Wizard Shoppe** ([wizard.talk/p/4-shoppe](https://wizard.talk/p/4-shoppe)) via direct Shopify cart checkout.
- **Real Acoustic Studio Soundtrack** — Switchable via the top bar (`🥁 Handpan` → `🪘 Hang Solo` → `🪷 Sound Bath` → `🎵 Off`) using genuine Creative Commons acoustic recordings with smooth crossfades plus tactile Web Audio lab SFX.
- **Full Undo & Keyboard Shortcuts** — `Space` (Power ON/OFF), `Ctrl+Z` (Undo up to 35 steps), `M` (Mute SFX), `Esc` (Close modals/selection), Mouse Wheel (Zoom).

---

## Quick Start (Local Development)

Requires **Node.js ≥ 22**.

```bash
git clone https://github.com/elkimek/water-wizard-simulator.git
cd water-wizard-simulator
npm install
npm run dev
```

Open **`http://localhost:4173`**.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on port `4173` |
| `npm test` | Run deterministic physics, 6-lesson guided coach, and 12 hazard invariant tests ([tests/core.test.ts](tests/core.test.ts)) |
| `npm run build` | Type-check (`tsc --noEmit`) and build production bundle to `dist/` |
| `npm run preview` | Preview the production `dist/` build locally |

---

## Project Structure

```text
├── index.html                  # Application shell, top telemetry bar, bottom dock, and modals
├── vercel.json                 # Vercel static Vite deployment & immutable asset caching
├── public/
│   ├── sprites/                # Photorealistic 2.5D laboratory hardware sprites (.webp)
│   └── audio/                  # Real Creative Commons acoustic Handpan, Hang & Sound Bath tracks (.mp3)
├── src/
│   ├── main.ts                 # UI composition root, event wiring, live graph, and __omGame hook
│   ├── styles.css              # Studio dark glassmorphism HUD and responsive layout
│   ├── audio.js / audio.d.ts   # Acoustic track crossfade player + tactile Web Audio lab SFX
│   ├── core/
│   │   ├── catalog.ts          # Hardware specs, protocol targets, and physical parameters
│   │   ├── circuit.ts          # Deterministic alligator-wire graph & polarity/ground-loop analyzer
│   │   ├── physics.ts          # Electrostatic charging, 2 MΩ backwash, hazards, tests & preservation
│   │   ├── lessons.ts          # 6-lesson monotonic guided coach + Sandbox live diagnostics
│   │   ├── engine.ts           # Pure deterministic state engine exports
│   │   └── types.ts            # Full TypeScript state & action definitions
│   ├── viewport/
│   │   └── studioViewport.ts   # High-DPI 2.5D canvas renderer, animations, drag/zoom & wire physics
│   └── ui/
│       ├── modals.ts           # Grade report & PCB diode modal controllers
│       ├── references.ts       # Verified wizard.talk thread & rabbithole.pdf auto-linkifier
│       └── shoppe.ts           # Official wizard.talk/p/4-shoppe basket & Shopify checkout builder
└── tests/
    └── core.test.ts            # Automated verification for all 6 lessons & safety invariants
```

---

## Credits & Attribution

- **Simulator Author**: Built by **Elkim** ([@ElkimXOC on X](https://x.com/ElkimXOC) · [GitHub](https://github.com/elkimek)).
- **Methodology, Research & Original Hardware**: Created in tribute to **Ngolo** ([@NgoloTesla](https://x.com/NgoloTesla)) and the [wizard.talk](https://wizard.talk/) community ([rabbithole.pdf](https://wizard.talk/rabbithole.pdf), [Official Shoppe](https://wizard.talk/p/4-shoppe)).
- **Acoustic Background Recordings (Creative Commons)** — The three `.mp3` files in `public/audio/` are used under their respective Creative Commons licenses (separate from the MIT code license):
  - *Calm Handpan Nature* by [Siarhei Korbut](https://archive.org/details/jamendo-548707) — CC BY-NC-ND 3.0
  - *Sirenity* (Hang & Halo) by [Aaron Ximm](https://archive.org/details/Handpans_and_the_Hang-12215) — CC BY-NC-SA 3.0 US
  - *Studio Sound Bath Meditation* by [Gordon Rosenberg](https://archive.org/details/g-studio-7-6-26) — CC BY 4.0

> **Educational Safety Disclaimer:** This application is an educational physics and workflow simulator. High-voltage circuits (`1.5 kV – 20 kV`) carry real electrical hazards—always follow proper electrical insulation, dry Class-0 PPE, one-hand-behind-back discipline, and local safety regulations if working with real hardware.

---

## License

All source code in this repository is licensed under the **[MIT License](LICENSE)** — Copyright © 2026 Elkim ([@ElkimXOC](https://x.com/ElkimXOC) / `elkimek`).
