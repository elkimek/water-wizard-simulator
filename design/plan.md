# Water Wizard Simulator — OpenGame Design Plan

## First-Glance Identity
A tactile, glowing dark-alchemical 3D electrostatic laboratory workbench built on Three.js (OpenGame 3D kit). The player sits directly in front of a wooden-and-slate wizard's bench illuminated by warm amber overhead light, crisp cyan (`#00d1ff`) negative-charge plasma fields, alchemical gold (`#ffde32`) highlights, and crimson (`#ff3b5c`) positive-charge hazard cues.

## Native Fun Engine
Hands-on physical mastery of real-world hardware assembly, high-voltage discipline, and electrostatic charge separation — turning subtle, mistake-prone steps from `wizard.talk` (electrode depth, moisture bridges, dielectric breakdown, lift-before-ground sequencing, polarity checking, gloved CW containment) into unmistakable, visceral visual & audio feedback before touching real hardware.

## Native Outcome Model
End-to-end completion of a full charging run from empty bench to preserved Blessed Water (Vinolok-sealed 350 ml glass bottle + 30 ml dropper/spray decant) and responsibly contained/buried Cursed Water (gloved HDPE + silicone oil + Teflon seal + underground burial), graded on Potency (`µC/L`), Purity (`%`), Safety, and Responsible Disposal across 5 authentic protocols plus Free Sandbox.

## Signature Twist & Peak Moment
- **Signature Twist**: Toggleable **Wizard Vision** reveals real-time electrostatic physics — cyan `e⁻`/`OH⁻`/`HCOO⁻` ions migrating across the dielectric wall, crimson `+` counter-charges clinging to the foil, moisture-bridge leakage paths in humid air, and dielectric breakdown arcs if you pair high voltage with thin plastic bags.
- **Peak Moment**: Energizing the 12 kV (or 20 kV overclocked) **Super-Zapper** on CO₂-carbonated distilled water with a **Boron-Doped Diamond (BDD)** electrode, watching the foil electrostatically cling, verifying polarity via the **Candle Flame Test** and **Spinjitzu Clockwise Vortex**, sealing glowing cyan `HCOO⁻` water with a **Vinolok Glass Cork**, and lowering the sealed HDPE Cursed Water capsule safely underground.

## Protocols Supported (from `wizard.talk`)
1. **Beginner 9V Plastic Bag (Lesson 2 Classic)** — 9V battery (stackable 1×–8×), 30 µm food-safe plastic bag, foil + insulating wrap, stainless spoon/copper, earth ground, manual lift-and-separate cycles (~20 nC/lift).
2. **Zapper 1.5 kV + Borosilicate Glass** — Repurposed mosquito zapper (1,500 V), 1.0 mm borosilicate beaker, 99.95% pure platinum wire (shallow tip dip), 1 µF series capacitor multimeter, lift & ground cycles.
3. **Two-Vessel Hypercharging (Weekly Wizard #6 / New Method)** — Dual foil-wrapped & bag-sheathed beakers, cross-coupled black/red alligator clips, continuous simultaneous BW (`-`) and CW (`+`) generation with zero earth ground.
4. **HCOO⁻ Formate Frontier (CO₂ + Boron-Doped Diamond)** — SodaStreamed CO₂ distilled water + Si-substrate BDD gemstone electrode (`15.3×7.8×0.8 mm`) producing carbon-bearing formate negative charge.
5. **Super-Zapper 12 kV / 20 kV Overclock** — Cockcroft-Walton 8× multiplier HV generator reaching `-15,000 µC/L`, requiring dry low-humidity discipline, thin borosilicate glass, wide lead spacing, and Class-0 electrical gloves.

## Hard-Fail Invariants
1. **Order of Operations**: In Classic Lift mode, turning off power or failing to withdraw the electrode before lifting recombines bound charge (0 net transfer).
2. **Dielectric Breakdown**: Applying ≥1,500 V across a 30 µm plastic bag causes instant arcing and short-circuit failure.
3. **Polarity Integrity**: Swapping Black (`-`) and Red (`+`) leads charges Vessel A positively (CW instead of BW) — detectable via the Flame Test.
4. **Gloved CW Responsibility**: Handling high-charge Cursed Water without electrical gloves triggers vitality penalty; completing a Two-Vessel run requires sealing and burying the CW bottle.
5. **Deterministic Engine**: `logic.js` has zero external dependencies, deterministic RNG/ticks, and validates cleanly under OpenGame's `validateAction`/`applyAction`/`referenceRoute` contract.
