/**
 * Water Wizard Simulator — Deterministic A/B Experiment Compare Engine
 * Steps two authentic src/core/physics.ts WorldState rigs side-by-side so users
 * can change one parameter (vessel material, volume, foil height, humidity,
 * voltage, electrode, 1-vessel vs 2-vessel) and compare live charge curves.
 */

import * as engine from './engine.ts';
import type {
  ElectrodeId,
  LabAction,
  PowerId,
  VesselId,
  WaterId,
  WorldState,
} from './types.ts';

export interface CompareRigConfig {
  mode: 'classic' | 'hypercharge';
  power: PowerId;
  batteryCount: number; // 1..8 when power === 'battery_9v'
  overclock: boolean; // 20 kV when power === 'super_zapper'
  vesselA: VesselId;
  volumeA: number;
  foilHeightA: number;
  sleevedA: boolean;
  waterA: WaterId;
  electrodeA: ElectrodeId;
  vesselB: VesselId;
  volumeB: number;
  foilHeightB: number;
  sleevedB: boolean;
  humidity: 'dry' | 'humid';
}

export interface CompareSample {
  sec: number;
  bwUcL: number;
  cwUcL: number;
  meterMv: number;
  purity: number;
  vitality: number;
}

export interface CompareRunnerState {
  config: CompareRigConfig;
  world: WorldState;
  elapsedSec: number;
  samples: CompareSample[];
  hazardNote: string | null;
  lastClassicLiftSec: number;
}

export interface CompareBattlePreset {
  id: string;
  label: string;
  summary: string;
  durationSec: number;
  rigA: CompareRigConfig;
  rigB: CompareRigConfig;
}

export const COMPARE_BASE_PRESETS: Record<string, { label: string; config: CompareRigConfig }> = {
  hyper_oh: {
    label: 'Hypercharging OH⁻ (1.5 kV · 2 Beakers)',
    config: {
      mode: 'hypercharge',
      power: 'zapper',
      batteryCount: 1,
      overclock: false,
      vesselA: 'thin_beaker',
      volumeA: 350,
      foilHeightA: 65,
      sleevedA: true,
      waterA: 'distilled',
      electrodeA: 'platinum',
      vesselB: 'thin_beaker',
      volumeB: 350,
      foilHeightB: 65,
      sleevedB: true,
      humidity: 'dry',
    },
  },
  hyper_hcoo: {
    label: 'Hypercharging HCOO⁻ (20 kV · CO₂ + BDD)',
    config: {
      mode: 'hypercharge',
      power: 'super_zapper',
      batteryCount: 1,
      overclock: true,
      vesselA: 'thin_beaker',
      volumeA: 350,
      foilHeightA: 65,
      sleevedA: true,
      waterA: 'co2_distilled',
      electrodeA: 'bdd',
      vesselB: 'thin_beaker',
      volumeB: 350,
      foilHeightB: 65,
      sleevedB: true,
      humidity: 'dry',
    },
  },
  classic_grounded: {
    label: 'Classic Grounded (1.5 kV · 1 Beaker Lift)',
    config: {
      mode: 'classic',
      power: 'zapper',
      batteryCount: 1,
      overclock: false,
      vesselA: 'thin_beaker',
      volumeA: 350,
      foilHeightA: 65,
      sleevedA: true,
      waterA: 'distilled',
      electrodeA: 'platinum',
      vesselB: 'thin_beaker',
      volumeB: 350,
      foilHeightB: 65,
      sleevedB: true,
      humidity: 'dry',
    },
  },
  starter_9v_dual: {
    label: '9V Dual-Bag Starter (36 V · 2 Bags)',
    config: {
      mode: 'hypercharge',
      power: 'battery_9v',
      batteryCount: 4,
      overclock: false,
      vesselA: 'plastic_bag',
      volumeA: 350,
      foilHeightA: 65,
      sleevedA: true,
      waterA: 'distilled',
      electrodeA: 'spoon',
      vesselB: 'plastic_bag',
      volumeB: 350,
      foilHeightB: 65,
      sleevedB: true,
      humidity: 'dry',
    },
  },
};

export const COMPARE_BATTLES: CompareBattlePreset[] = [
  {
    id: 'cw_volume',
    label: '⚖️ Smaller CW Beaker (350 mL vs 150 mL)',
    summary: 'How shrinking the Cursed Water vessel changes series capacitance C_total.',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, volumeB: 150 },
  },
  {
    id: 'glass_thickness',
    label: '🧪 Thin 1 mm Beaker vs Thick 3 mm Glass',
    summary: 'Dielectric thickness controls capacitance (~3× stronger on 1 mm borosilicate).',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, vesselA: 'thick_glass', vesselB: 'thick_glass' },
  },
  {
    id: 'bag_vs_glass_hv',
    label: '⚡ Plastic Bag vs Glass on CW Side at 1.5 kV',
    summary: 'Tests what happens when a 30 µm bag meets 1,500 V (dielectric breakdown!).',
    durationSec: 120,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, vesselB: 'plastic_bag' },
  },
  {
    id: 'humid_bare_foil',
    label: '💧 Dry Air vs Humid Bare Foil',
    summary: 'Moisture bridge leakage across uninsulated foil in humid air (#400 / #560).',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config, humidity: 'dry', sleevedA: true, sleevedB: true },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, humidity: 'humid', sleevedA: false, sleevedB: false },
  },
  {
    id: 'foil_flashover',
    label: '🔥 20 kV Foil 65% Sleeved vs 90% Bare (Rim Flashover)',
    summary: 'At 20 kV, raising bare foil near the glass rim spikes |E| past 3.0 kV/mm (#560).',
    durationSec: 120,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_hcoo.config, foilHeightA: 65, foilHeightB: 65, sleevedA: true },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_hcoo.config, foilHeightA: 90, foilHeightB: 65, sleevedA: false },
  },
  {
    id: 'super_12_vs_20',
    label: '🚀 Super-Zapper 12 kV vs 20 kV Overclock',
    summary: 'Standard 12 kV vs 5V-overclocked 20 kV on CO₂ + BDD HCOO⁻ (#448).',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_hcoo.config, overclock: false },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_hcoo.config, overclock: true },
  },
  {
    id: 'classic_vs_hyper',
    label: '🔄 Classic 1-Vessel Lift vs 2-Vessel Hyper',
    summary: 'Why the Weekly Wizard #6 2-vessel loop outpaces 1-vessel lifting by >100× (#555).',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.classic_grounded.config },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config },
  },
  {
    id: 'spoon_vs_platinum',
    label: '✨ Stainless Spoon vs 99.95% Platinum Purity',
    summary: 'High-voltage ion leaching drops purity on steel spoons vs pure platinum.',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config, electrodeA: 'spoon' },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, electrodeA: 'platinum' },
  },
  {
    id: 'milk_9v_vs_hv',
    label: '🥛 Raw Milk: 9V Stack vs 1.5 kV Zapper (Buffer #363)',
    summary: 'Milk casein/citrate buffer absorbs low-voltage 9V; HV punches cleanly past the buffer.',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.starter_9v_dual.config, waterA: 'raw_milk', electrodeA: 'platinum' },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'raw_milk', electrodeA: 'platinum' },
  },
  {
    id: 'milk_raw_vs_past',
    label: '🥛 Raw Milk vs Pasteurized Milk (Buffer & Enzymes #209)',
    summary: 'Intact raw milk holds a heavier ~25 µC/L casein/mineral buffer vs ~18 µC/L pasteurized.',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'raw_milk', electrodeA: 'platinum' },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'pasteurized_milk', electrodeA: 'platinum' },
  },
  {
    id: 'oj_spoon_vs_pt',
    label: '🍊 Orange Juice: Steel Spoon vs Platinum (#71)',
    summary: 'Citric acid (pH 3.5) rapidly leaches steel/copper vs pure 99.95% platinum.',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'orange_juice', electrodeA: 'spoon' },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'orange_juice', electrodeA: 'platinum' },
  },
  {
    id: 'hot_tea_steam',
    label: '🍵 Hot Tea: Bare Foil (Steam Rim) vs Folded Sleeve (#487)',
    summary: 'Steaming hot tea condenses moisture on bare rims (~85% loss); a dry sleeve protects it.',
    durationSec: 180,
    rigA: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'tea', sleevedA: false },
    rigB: { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'tea', sleevedA: true },
  },
];

export function cloneCompareConfig(cfg: CompareRigConfig): CompareRigConfig {
  return { ...cfg };
}

export function getRigVoltage(cfg: CompareRigConfig): number {
  if (cfg.power === 'battery_9v') return 9 * Math.max(1, Math.min(8, cfg.batteryCount));
  if (cfg.power === 'zapper') return engine.POWER_SPECS.zapper.baseVoltage;
  return cfg.overclock
    ? engine.POWER_SPECS.super_zapper.overclockVoltage!
    : engine.POWER_SPECS.super_zapper.baseVoltage;
}

export function buildWorldFromCompareConfig(cfg: CompareRigConfig): WorldState {
  let w = engine.setup({}, { protocol: 'sandbox' });
  const run = (act: LabAction) => {
    w = engine.applyAction(w, 'player', act, {});
  };

  run({ type: 'set_mode', mode: cfg.mode });
  run({ type: 'set_power', power: cfg.power });
  if (cfg.power === 'battery_9v') {
    run({ type: 'set_battery_count', count: cfg.batteryCount });
  }
  if (cfg.power === 'super_zapper' && cfg.overclock) {
    run({ type: 'toggle_overclock' });
  }
  if (cfg.humidity === 'humid') {
    run({ type: 'toggle_humidity' });
  }
  // Safe lab posture for automated charging comparison
  run({ type: 'toggle_gloves' });
  if (cfg.power !== 'battery_9v') {
    w.power.polarityVerified = true;
    w.power.diodeChecked = true;
  }

  // Vessel A (Blessed water side)
  run({ type: 'set_vessel', target: 'A', vessel: cfg.vesselA });
  run({ type: 'set_volume', target: 'A', volumeMl: cfg.volumeA });
  run({ type: 'toggle_foil', target: 'A' });
  run({ type: 'set_foil_height', target: 'A', heightPct: cfg.foilHeightA });
  if (cfg.sleevedA) run({ type: 'toggle_insulation', target: 'A' });
  run({ type: 'fill_water', target: 'A', water: cfg.waterA });
  run({ type: 'set_electrode', target: 'A', electrode: cfg.electrodeA });
  run({ type: 'set_electrode_depth', target: 'A', depth: 'shallow' });

  if (cfg.mode === 'classic') {
    run({ type: 'place_tool', tool: 'meter' });
    run({ type: 'place_tool', tool: 'ground' });
  } else {
    // Vessel B (Cursed counter-vessel)
    run({ type: 'set_vessel', target: 'B', vessel: cfg.vesselB });
    run({ type: 'set_volume', target: 'B', volumeMl: cfg.volumeB });
    run({ type: 'toggle_foil', target: 'B' });
    run({ type: 'set_foil_height', target: 'B', heightPct: cfg.foilHeightB });
    if (cfg.sleevedB) run({ type: 'toggle_insulation', target: 'B' });
    run({ type: 'fill_water', target: 'B', water: 'tap' });
    run({ type: 'set_electrode', target: 'B', electrode: 'copper' });
    run({ type: 'set_electrode_depth', target: 'B', depth: 'shallow' });
  }

  run({ type: 'auto_wire_recommended' });
  return w;
}

export function extractCompareConfigFromWorld(world: WorldState): CompareRigConfig {
  const base = COMPARE_BASE_PRESETS.hyper_oh.config;
  const twoVessel =
    world.mode === 'hypercharge' || (world.protocol === 'sandbox' && world.vesselB.type !== null);
  return {
    mode: twoVessel ? 'hypercharge' : 'classic',
    power: world.power.type || base.power,
    batteryCount: world.power.batteryCount || 1,
    overclock: !!world.power.overclock,
    vesselA: world.vesselA.type || base.vesselA,
    volumeA: world.vesselA.volumeMl || 350,
    foilHeightA: world.vesselA.foilHeightPct || 65,
    sleevedA: world.vesselA.foilWrapped ? world.vesselA.plasticInsulated : true,
    waterA: world.vesselA.waterType || base.waterA,
    electrodeA: world.vesselA.electrode || base.electrodeA,
    vesselB: world.vesselB.type || base.vesselB,
    volumeB: world.vesselB.volumeMl || 350,
    foilHeightB: world.vesselB.foilHeightPct || 65,
    sleevedB: world.vesselB.foilWrapped ? world.vesselB.plasticInsulated : true,
    humidity: world.environment.humidity,
  };
}

function captureSample(world: WorldState, elapsedSec: number): CompareSample {
  const v = engine.viewFor(world);
  return {
    sec: elapsedSec,
    bwUcL: Math.abs(v.bwUcL),
    cwUcL: Math.abs(v.cwUcL),
    meterMv: Math.abs(world.vesselA.netChargeNc),
    purity: v.vesselA.purity,
    vitality: v.safety.vitality,
  };
}

export function createCompareRunner(config: CompareRigConfig): CompareRunnerState {
  const cfg = cloneCompareConfig(config);
  const world = buildWorldFromCompareConfig(cfg);
  return {
    config: cfg,
    world,
    elapsedSec: 0,
    samples: [captureSample(world, 0)],
    hazardNote: null,
    lastClassicLiftSec: 0,
  };
}

/**
 * Advances a runner by deltaSec of simulated charging time using the real
 * physics engine. Handles 1-vessel classic lift cycles cleanly every 5 s.
 */
export function stepCompareRunner(runner: CompareRunnerState, deltaSec: number): void {
  if (deltaSec <= 0) return;

  // Turn power ON on first step if not already tripped by a hazard
  if (runner.elapsedSec === 0 && !runner.world.power.isOn && !runner.hazardNote) {
    runner.world = engine.applyAction(runner.world, 'player', { type: 'toggle_power' }, {});
  }

  // Step in 1.0s simulated increments for crisp curves & deterministic hazard detection
  const stepSize = 1.0;
  let remaining = deltaSec;
  while (remaining > 1e-6) {
    const dt = Math.min(stepSize, remaining);
    remaining -= dt;

    if (!runner.hazardNote) {
      const prevArcs = runner.world.safety.arcs;
      runner.world = engine.applyAction(runner.world, 'player', { type: 'tick', dt }, {});
      runner.elapsedSec += dt;

      if (runner.world.safety.arcs > prevArcs) {
        const latestDanger = runner.world.logs.find((l) => l.level === 'danger');
        runner.hazardNote = latestDanger?.text || 'High-voltage arc / breakdown tripped power!';
      }

      // In 1-vessel Classic Lift mode, automatically perform a clean lift cycle every 5 sim-seconds
      if (
        runner.config.mode === 'classic' &&
        !runner.hazardNote &&
        runner.world.power.isOn &&
        runner.elapsedSec - runner.lastClassicLiftSec >= 5.0
      ) {
        runner.lastClassicLiftSec = runner.elapsedSec;
        // Clean sequence: withdraw electrode -> lift -> lower -> re-dip
        runner.world = engine.applyAction(runner.world, 'player', { type: 'toggle_dip_electrode', target: 'A' }, {});
        runner.world = engine.applyAction(runner.world, 'player', { type: 'lift_vessel' }, {});
        runner.world = engine.applyAction(runner.world, 'player', { type: 'lower_vessel' }, {});
        runner.world = engine.applyAction(runner.world, 'player', { type: 'toggle_dip_electrode', target: 'A' }, {});
      }
    } else {
      runner.elapsedSec += dt;
    }

    const last = runner.samples[runner.samples.length - 1];
    if (!last || runner.elapsedSec - last.sec >= 0.99) {
      runner.samples.push(captureSample(runner.world, runner.elapsedSec));
    }
  }
}

export function runFullCompare(
  cfgA: CompareRigConfig,
  cfgB: CompareRigConfig,
  durationSec = 180
): { runnerA: CompareRunnerState; runnerB: CompareRunnerState } {
  const runnerA = createCompareRunner(cfgA);
  const runnerB = createCompareRunner(cfgB);
  stepCompareRunner(runnerA, durationSec);
  stepCompareRunner(runnerB, durationSec);
  return { runnerA, runnerB };
}

export function getDiffKeys(a: CompareRigConfig, b: CompareRigConfig): Array<keyof CompareRigConfig> {
  const keys: Array<keyof CompareRigConfig> = [
    'mode',
    'power',
    'batteryCount',
    'overclock',
    'vesselA',
    'volumeA',
    'foilHeightA',
    'sleevedA',
    'waterA',
    'electrodeA',
    'vesselB',
    'volumeB',
    'foilHeightB',
    'sleevedB',
    'humidity',
  ];
  return keys.filter((k) => {
    if (k === 'batteryCount' && a.power !== 'battery_9v' && b.power !== 'battery_9v') return false;
    if (k === 'overclock' && a.power !== 'super_zapper' && b.power !== 'super_zapper') return false;
    if (
      (k === 'vesselB' || k === 'volumeB' || k === 'foilHeightB' || k === 'sleevedB') &&
      a.mode === 'classic' &&
      b.mode === 'classic'
    ) {
      return false;
    }
    return a[k] !== b[k];
  });
}

export function explainCompareDelta(
  runnerA: CompareRunnerState,
  runnerB: CompareRunnerState
): { headline: string; winner: 'A' | 'B' | 'tie'; reasons: string[] } {
  const a = runnerA.config;
  const b = runnerB.config;
  const qA = Math.abs(engine.viewFor(runnerA.world).bwUcL);
  const qB = Math.abs(engine.viewFor(runnerB.world).bwUcL);
  const pA = runnerA.world.vesselA.purity;
  const pB = runnerB.world.vesselA.purity;
  const diffs = getDiffKeys(a, b);
  const reasons: string[] = [];

  if (diffs.length === 0) {
    return {
      headline: 'Identical rigs — change any parameter on Rig B to test its effect!',
      winner: 'tie',
      reasons: ['Both benches share identical settings, so their charging curves overlap 1:1.'],
    };
  }

  let winner: 'A' | 'B' | 'tie' = 'tie';
  if (runnerA.hazardNote && !runnerB.hazardNote) winner = 'B';
  else if (runnerB.hazardNote && !runnerA.hazardNote) winner = 'A';
  else if (Math.abs(qA - qB) / Math.max(0.001, Math.max(qA, qB)) > 0.02) {
    winner = qB > qA ? 'B' : 'A';
  } else if (Math.abs(pA - pB) >= 2) {
    winner = pB > pA ? 'B' : 'A';
  }

  let headline = 'Tie — both rigs produced nearly identical charge.';
  if (runnerA.hazardNote && !runnerB.hazardNote) {
    headline = '🟡 Rig B wins safely — Rig A tripped an HV fault!';
  } else if (runnerB.hazardNote && !runnerA.hazardNote) {
    headline = '🔵 Rig A wins safely — Rig B tripped an HV fault!';
  } else if (runnerA.hazardNote && runnerB.hazardNote) {
    headline = '⚠️ Both rigs tripped an HV fault — fix dielectric/foil limits.';
  } else if (winner === 'B' && qA > 0.001) {
    const pct = Math.round(((qB - qA) / qA) * 100);
    headline = `🟡 Rig B reached ${pct >= 0 ? `+${pct}%` : `${pct}%`} higher charge concentration (${qB >= 1 ? `${qB.toFixed(1)} µC/L` : `${(qB * 1000).toFixed(1)} nC/L`}).`;
  } else if (winner === 'A' && qB > 0.001) {
    const pct = Math.round(((qA - qB) / qB) * 100);
    headline = `🔵 Rig A reached +${pct}% higher charge concentration (${qA >= 1 ? `${qA.toFixed(1)} µC/L` : `${(qA * 1000).toFixed(1)} nC/L`}).`;
  } else if (winner === 'B') {
    headline = `🟡 Rig B wins (${pB.toFixed(0)}% purity vs ${pA.toFixed(0)}%).`;
  } else if (winner === 'A') {
    headline = `🔵 Rig A wins (${pA.toFixed(0)}% purity vs ${pB.toFixed(0)}%).`;
  }

  if (runnerA.hazardNote) reasons.push(`Rig A fault: ${runnerA.hazardNote}`);
  if (runnerB.hazardNote) reasons.push(`Rig B fault: ${runnerB.hazardNote}`);

  if (a.mode !== b.mode) {
    reasons.push(
      '2-Vessel cross-wired hypercharging continuously pumps charge without manual lifting, easily outpacing 1-vessel lift cycles (#555).'
    );
  }
  if (getRigVoltage(a) !== getRigVoltage(b)) {
    reasons.push(
      `Higher voltage (${getRigVoltage(a).toLocaleString()} V vs ${getRigVoltage(b).toLocaleString()} V) drives proportionally faster current and a higher charge ceiling (#448).`
    );
  }
  if (a.vesselA !== b.vesselA || (a.mode === 'hypercharge' && b.mode === 'hypercharge' && a.vesselB !== b.vesselB)) {
    reasons.push(
      'Vessel wall thickness sets capacitance (C ∝ 1/d): 1 mm borosilicate holds ~3× more capacitance than 3 mm glass, while 30 µm plastic bags break down above ~650 V (#560).'
    );
  }
  if (a.volumeA !== b.volumeA) {
    reasons.push(
      `Changing Vessel A volume (${a.volumeA} mL vs ${b.volumeA} mL) trades surface capacitance against concentration (µC/L = Q / volume) — smaller BW volume concentrates charge faster.`
    );
  }
  if (a.mode === 'hypercharge' && b.mode === 'hypercharge' && a.volumeB !== b.volumeB) {
    reasons.push(
      `Shrinking Vessel B (${a.volumeB} mL vs ${b.volumeB} mL) reduces counter-vessel capacitance C_B, bottlenecking total series capacitance C_eff = (C_A·C_B)/(C_A+C_B) and slowing Vessel A charging!`
    );
  }
  if (a.foilHeightA !== b.foilHeightA || a.foilHeightB !== b.foilHeightB) {
    reasons.push(
      'Higher foil wrap increases capacitor plate area and charging speed, but exceeding the dry-rim limit (~85% at 1.5 kV, ~78% at 12–20 kV) causes HV rim flashover (#560).'
    );
  }
  if (a.humidity !== b.humidity || a.sleevedA !== b.sleevedA || a.sleevedB !== b.sleevedB) {
    reasons.push(
      'Humid air creates a surface moisture bridge across bare foil (~85% loss); folding a dry plastic sleeve over the foil restores most efficiency (#400 / #560).'
    );
  }
  if (a.electrodeA !== b.electrodeA || a.waterA !== b.waterA) {
    const wA = engine.WATER_SPECS[a.waterA];
    const wB = engine.WATER_SPECS[b.waterA];
    if (wA.isPotion || wB.isPotion) {
      reasons.push(
        `Beverage electrochemistry (${wA.shortName} pH ${wA.pH} vs ${wB.shortName} pH ${wB.pH}): buffered/acidic liquids absorb early charge before rising strongly (#363, #71) and accelerate metal leaching on non-noble electrodes (Purity: ${pA.toFixed(0)}% vs ${pB.toFixed(0)}%).`
      );
      if (wA.isHotSteam || wB.isHotSteam) {
        reasons.push(
          'Hot steaming beverages (Tea / Coffee) condense vapor onto bare glass rims like humid air — add a dry folded sleeve to stop rim leakage & flashover (#487).'
        );
      }
    } else {
      reasons.push(
        `Electrode & water choice governs purity and ion chemistry: Platinum/BDD prevent metal leaching (Purity: ${pA.toFixed(0)}% vs ${pB.toFixed(0)}%), and CO₂ + BDD generates HCOO⁻ formate (#149).`
      );
    }
  }

  return { headline, winner, reasons };
}
