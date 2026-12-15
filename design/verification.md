# Verification Evidence — Water Wizard Simulator v3.0.0 (`design/verification.md`)

## 1. Core Simulation & Physics Test Suite (`npm test`)
Executed `node --experimental-strip-types tests/core.test.ts` — **100% PASSED**:
- **All 6 Guided Lessons (Primary-Source `wizard.talk` Curriculum)**:
  1. `classic_9v_bag` (Lesson 1 · 1-Vessel 9 V Classic Lift & Ground `#47`): `phase: "win"`, `OH-`, `-0.056 µC/L`, `0` shocks/arcs/backwash.
  2. `new_9v_dual` (Lesson 2 · 2-Vessel 9 V New Method `#555/#711`): `phase: "win"`, `OH-`, `-6.29 µC/L`, `0` shocks/arcs/backwash.
  3. `classic_zapper_glass` (Lesson 3 · 1-Vessel 1.5 kV Zapper + Diode/Flame Polarity + Lift & Ground `#47/#74`): `phase: "win"`, `OH-`, `-0.42 µC/L`, `0` shocks/arcs/backwash.
  4. `hypercharge_zapper` (Lesson 4 · 2-Vessel 1.5 kV Hypercharge + Copper CW + HV Gloves `#555/#562`): `phase: "win"`, `OH-`, `-1565.46 µC/L`, `0` shocks/arcs/backwash.
  5. `bdd_formate` (Lesson 5 · 2-Vessel CO₂ + Boron-Doped Diamond `HCOO⁻` `#448/#400`): `phase: "win"`, `HCOO-`, `-2567.85 µC/L`, `purity: 99%`, `cwBuried: true`.
  6. `super_zapper` (Lesson 6 · 12–20 kV Super-Zapper Overclock + Shoppe-Grade Format `#558/#560`): `phase: "win"`, `HCOO-`, `-10620.43 µC/L`, `cwBuried: true`.
- **Empty-Bench Free Workbench Sandbox (`sandbox`)**: Starts completely empty (`power: null`, `vesselA: null`, `vesselB: null`, `wires: []`), dynamically auto-detects 1-vessel vs 2-vessel topology, supports placing/removing any power source, vessel, electrode, or lab tool (`earth_plant`, `multimeter`, `dropper_bottle`).
- **All 12 Authentic Failure & Hazard Invariants**:
  - Universal Golden Rule (`#562`): turning HV zapper OFF while electrodes remain submerged triggers **2 MΩ output bleeder backwash** (~75% loss) unless inline `1N4148` HV blocking diodes are enabled.
  - Direct short circuit, 1.5 kV dielectric breakdown across 30 µm plastic bag, bare-hand HV shock without dry Class-0 gloves, premature lift while electrode dipped, humid-air uninsulated foil leakage, reversed polarity (`H+` Cursed Water), diode polarity verification (`silver stripe = +`), and CW frost-line burial enforcement.

## 2. TypeScript & Production Build (`npm run build`)
- `tsc --noEmit && vite build`: **0 TypeScript errors**, clean Vite bundle (`dist/assets/index-*.js`).
- **20/20 Matched Studio Sprites** verified in `public/sprites/` (`bench_bg`, `battery_9v`, `zapper`, `super_zapper`, `beaker_glass`, `beaker_foiled`, `beaker_sleeved`, `plastic_bag`, `bag_foiled`, `bag_sleeved`, `foil_wrap`, `electrode_spoon`, `electrode_copper`, `electrode_platinum`, `electrode_bdd`, `multimeter`, `earth_plant`, `vinolok_bottle`, `hdpe_cw_bottle`, `dropper_bottle`, `zapper_pcb_diode`).

## 3. End-to-End Headless Chrome Visual & Interactive Audit
Verified live against `http://127.0.0.1:4173/` at `1280×720`:
- `0` console errors, `0` page errors, `20/20` sprites loaded cleanly, `~60 FPS`.
- All 6 guided lessons played end-to-end via UI clicks (`#btn-step-assist`) to `phase: "win"` with `0` backwash events.
- Visually audited screenshots across Lesson 2 (2-vessel 9 V sleeved bags), Lesson 5 (CO₂ + BDD `HCOO⁻` + Copper CW + sleeved beakers), Zapper PCB Diode Polarity Inspector modal, and Empty-Bench Sandbox with zero scrollbars and crisp alignment.
