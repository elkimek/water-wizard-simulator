import {
  ELECTRODE_SPECS,
  ENGINE_META,
  POWER_SPECS,
  PROTOCOLS,
  VALID_SOCKETS,
  VESSEL_SPECS,
  WATER_SPECS,
} from './catalog.ts';
import { analyzeCircuit, hasWireBetween } from './circuit.ts';
import { getCachedPoissonMetrics, type PoissonMetrics } from './poissonSolver.ts';
import type {
  LabAction,
  LabView,
  ProtocolId,
  SocketId,
  VesselState,
  WorldState,
} from './types.ts';

export function createVessel(isCounterVessel = false): VesselState {
  return {
    type: null,
    foilWrapped: false,
    foilHeightPct: 65,
    plasticInsulated: false,
    waterType: null,
    volumeMl: 350,
    electrode: null,
    electrodeDepth: 'shallow',
    electrodeDipped: false,
    lifted: false,
    boundChargeNc: 0,
    foilResidualNc: 0,
    netChargeNc: 0,
    ionSpecies: 'neutral',
    purity: 100,
    electretMemory: 0,
    isCounterVessel,
  };
}

export function getEffectiveVoltage(state: WorldState): number {
  const p = state.power;
  if (!p.type) return 0;
  if (p.type === 'battery_9v') return 9 * Math.max(1, Math.min(8, p.batteryCount));
  if (p.type === 'zapper') return POWER_SPECS.zapper.baseVoltage;
  if (p.type === 'super_zapper') {
    return p.overclock
      ? POWER_SPECS.super_zapper.overclockVoltage!
      : POWER_SPECS.super_zapper.baseVoltage;
  }
  return 0;
}

export function getUcPerLiter(netChargeNc: number, volumeMl: number): number {
  if (!volumeMl || volumeMl <= 0) return 0;
  return netChargeNc / volumeMl;
}

function logEvent(state: WorldState, level: 'info' | 'success' | 'warn' | 'danger', text: string) {
  state.logSeq += 1;
  state.logs.unshift({ id: state.logSeq, tick: state.tick, level, text });
  if (state.logs.length > 30) state.logs.length = 30;
}

function triggerHazard(
  state: WorldState,
  kind: 'shock' | 'arc' | 'cw_exposure' | 'backwash',
  damage: number,
  message: string
) {
  state.safety.vitality = Math.max(0, state.safety.vitality - damage);
  state.safety.lastEvent = kind;
  state.safety.lastEventTick = state.tick;
  if (kind === 'shock') state.safety.shocks += 1;
  if (kind === 'arc') state.safety.arcs += 1;
  if (kind === 'cw_exposure') state.safety.cwExposures += 1;
  if (kind === 'backwash') state.safety.backwashEvents += 1;
  logEvent(state, kind === 'backwash' ? 'warn' : 'danger', message);
  if (state.safety.vitality <= 0) {
    state.phase = 'loss';
    state.power.isOn = false;
  }
}

function updateSpecies(vessel: VesselState) {
  if (Math.abs(vessel.netChargeNc) < 0.8) {
    vessel.ionSpecies = 'neutral';
    return;
  }
  if (vessel.netChargeNc > 0) {
    vessel.ionSpecies = 'H+';
    return;
  }
  vessel.ionSpecies =
    vessel.waterType === 'co2_distilled' && vessel.electrode === 'bdd' ? 'HCOO-' : 'OH-';
}

export function setup(_ctx: Record<string, unknown> = {}, options: { protocol?: ProtocolId } = {}): WorldState {
  const protocolId: ProtocolId =
    options.protocol && PROTOCOLS[options.protocol] ? options.protocol : 'classic_9v_bag';
  const proto = PROTOCOLS[protocolId];
  const isSandbox = protocolId === 'sandbox';

  const state: WorldState = {
    tick: 0,
    phase: 'playing',
    protocol: protocolId,
    mode: proto.mode,
    timeScale: 1,
    environment: {
      humidity: 'dry',
      glovesOn: false,
      wizardVision: true,
    },
    power: {
      type: null,
      batteryCount: protocolId === 'new_9v_dual' ? 4 : 1,
      overclock: false,
      isOn: false,
      polarityVerified: false,
      diodeChecked: false,
      blockingDiode: false,
      leadSpacing: 'wide',
    },
    vesselA: createVessel(false),
    vesselB: createVessel(true),
    benchTools: {
      meter: !isSandbox && proto.mode === 'classic',
      ground: !isSandbox && proto.mode === 'classic',
      preserve: !isSandbox,
    },
    wires: [],
    wireSeq: 0,
    positions: {
      power: { x: -2.65, z: 0.45 },
      vesselA: { x: -0.65, z: 0.2 },
      vesselB: { x: 1.3, z: 0.2 },
      meter: { x: 0.75, z: -1.12 },
      ground: { x: 2.15, z: -1.12 },
      preserve: { x: 3.45, z: 0.65 },
    },
    cyclesCompleted: 0,
    chargeDurationSec: 0,
    measurement: {
      meterMv: 0,
      lastDischargeMv: 0,
      meterMode: 'idle',
      coulombTestResult: null,
      flameTestTarget: null,
      flameDeflection: 0,
      spinTestResult: null,
      ojTestResult: null,
      cabbageTestResult: null,
      refractionResult: null,
      lastTestVerdict: null,
    },
    preservation: {
      bwBottled: false,
      vinolokSealed: false,
      dropperFilled: false,
      sprayFilled: false,
      bwShelfLifeMonths: 0,
      bwStoredChargeUcL: 0,
      bwStoredSpecies: 'neutral',
      cwBottled: false,
      cwSiliconeOil: false,
      cwTeflonSealed: false,
      cwBuried: false,
      cwStoredChargeUcL: 0,
    },
    safety: {
      vitality: 100,
      shocks: 0,
      arcs: 0,
      cwExposures: 0,
      backwashEvents: 0,
      ozoneLevel: 0,
      lastEvent: null,
      lastEventTick: -100,
    },
    completedProtocols: [],
    grade: null,
    logSeq: 0,
    logs: [],
  };

  logEvent(state, 'info', `Loaded ${proto.shortName} (${proto.subtitle}).`);
  return state;
}

export function validateAction(
  _state: WorldState,
  _playerId: string,
  action: unknown
): { ok: boolean; error?: string } {
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    return { ok: false, error: 'Action must have a string type.' };
  }
  const a = action as LabAction;
  if (a.type === 'connect_wire') {
    if (!VALID_SOCKETS.includes(a.from) || !VALID_SOCKETS.includes(a.to) || a.from === a.to) {
      return { ok: false, error: 'Invalid wire sockets.' };
    }
  }
  return { ok: true };
}

function stepPhysics(state: WorldState, dtSec: number) {
  const dt = Math.max(0.02, Math.min(2.0, dtSec)) * state.timeScale;
  state.tick += 1;

  const circuit = analyzeCircuit(state);
  const volts = getEffectiveVoltage(state);
  const humid = state.environment.humidity === 'humid';

  // 1 µF film capacitor holds its measured voltage (10 MΩ DMM τ ≈ 10 s); only stray reading decays quickly
  if (state.measurement.meterMode === 'stray' || state.measurement.meterMode === 'idle') {
    state.measurement.meterMv *= Math.pow(0.82, Math.max(0.02, Math.min(0.25, dtSec)));
    if (Math.abs(state.measurement.meterMv) < 0.05) state.measurement.meterMv = 0;
  }

  // Passive air neutralization in open vessel (#21)
  const airLeak = humid ? 0.00035 : 0.000012;
  if (state.vesselA.waterType && Math.abs(state.vesselA.netChargeNc) > 0.1) {
    state.vesselA.netChargeNc *= Math.max(0, 1 - airLeak * dt);
  }
  if (state.vesselB.waterType && Math.abs(state.vesselB.netChargeNc) > 0.1) {
    state.vesselB.netChargeNc *= Math.max(0, 1 - airLeak * dt);
  }

  // Ozone dissipation when HV off
  if (!state.power.isOn || volts < 3000) {
    state.safety.ozoneLevel = Math.max(0, state.safety.ozoneLevel - 3 * dt);
  }

  // Power OFF physics: bound charge drains & 2 MΩ zapper output bleeder causes backwash (#562)!
  if (!state.power.isOn || volts <= 0) {
    if (state.vesselA.electrodeDipped && Math.abs(state.vesselA.boundChargeNc) > 0.1) {
      state.vesselA.boundChargeNc *= Math.max(0, 1 - 1.8 * dt);
    }
    const pSpec = state.power.type ? POWER_SPECS[state.power.type] : null;
    if (
      pSpec?.hasBleederResistor &&
      !state.power.blockingDiode &&
      circuit.hyperReady &&
      Math.abs(state.vesselA.netChargeNc) > 2
    ) {
      // Real 2 MΩ output bleeder drains & neutralizes Vessel A and B against each other!
      const bleed = Math.exp(-dt * 0.45);
      state.vesselA.netChargeNc *= bleed;
      state.vesselB.netChargeNc *= bleed;
      updateSpecies(state.vesselA);
      updateSpecies(state.vesselB);
    }
    return;
  }

  // Hazard 1: Direct Short Circuit
  if (circuit.directShort) {
    state.power.isOn = false;
    triggerHazard(
      state,
      'arc',
      volts >= 1500 ? 12 : 2,
      'SHORT CIRCUIT! Negative (−) and Positive (+) leads are wired directly together — power tripped!'
    );
    return;
  }

  // Hazard 2: Tight HV Cable Spacing Arc (>= 1,500 V)
  if (volts >= 1500 && state.power.leadSpacing === 'tight' && state.wires.length >= 2) {
    state.power.isOn = false;
    triggerHazard(
      state,
      'arc',
      10,
      `HV AIR-GAP ARC! Cables are too close at ${volts.toLocaleString()} V — switch to Wide Spacing or spread items apart.`
    );
    return;
  }

  // Hazard 3: Unified 2D Axisymmetric Poisson Solver — Wall Dielectric Breakdown, HV Rim Flashover & Corona Loss!
  const topology: 'single' | 'dual' = circuit.hyperReady ? 'dual' : 'single';
  const poissonMetrics: { A: PoissonMetrics | null; B: PoissonMetrics | null } = { A: null, B: null };

  for (const [tag, label, v] of [
    ['A', 'Vessel A', state.vesselA],
    ['B', 'Vessel B', state.vesselB],
  ] as const) {
    if (!v.type || !v.foilWrapped || !v.electrodeDipped) continue;
    const spec = VESSEL_SPECS[v.type];
    const wSpec = v.waterType ? WATER_SPECS[v.waterType] : null;
    const effHumid: 'dry' | 'humid' = humid || wSpec?.isHotSteam ? 'humid' : 'dry';
    const pm = getCachedPoissonMetrics({
      vessel: v.type,
      volumeMl: v.volumeMl,
      foilHeightPct: v.foilHeightPct,
      sleeved: v.plasticInsulated,
      voltageV: volts,
      topology,
      humidity: effHumid,
      electrodeDepth: v.electrodeDepth,
    });
    poissonMetrics[tag] = pm;

    if (pm.wallBreakdown) {
      state.power.isOn = false;
      v.boundChargeNc = 0;
      triggerHazard(
        state,
        'arc',
        14,
        `DIELECTRIC BREAKDOWN on ${label}! Wall stress reached ${pm.wallFieldKvMm.toFixed(1)} kV/mm (exceeds ${spec.name} ${pm.wallBreakdownLimitKvMm} kV/mm limit). Switch to Thin Borosilicate Glass!`
      );
      return;
    }
    if (pm.rimCoronaRisk === 'flashover') {
      state.power.isOn = false;
      v.boundChargeNc = 0;
      const steamCause = wSpec?.isHotSteam && !v.plasticInsulated ? ' Hot steam condensed on the bare glass rim!' : '';
      triggerHazard(
        state,
        'arc',
        10,
        `HV RIM FLASHOVER on ${label}!${steamCause} 2D E-Field hit ${pm.peakAirFieldKvMm.toFixed(2)} kV/mm at ${v.foilHeightPct}% foil (limit ${pm.airBreakdownThresholdKvMm.toFixed(1)} kV/mm, dry creepage ${pm.dryCreepageMm} mm) — lower foil height or add a dry folded sleeve!`
      );
      return;
    }
  }

  const coronaActive =
    poissonMetrics.A?.rimCoronaRisk === 'corona' || poissonMetrics.B?.rimCoronaRisk === 'corona';

  // Ozone buildup above 3 kV (#448), accelerated when corona discharge is active at the foil rim
  if ((volts >= 3000 || coronaActive) && state.power.type) {
    const baseOzone = POWER_SPECS[state.power.type].ozoneRate * dt * 8;
    const coronaOzone = coronaActive ? dt * 0.45 : 0;
    state.safety.ozoneLevel = Math.min(100, state.safety.ozoneLevel + baseOzone + coronaOzone);
  }

  // Humidity & hot-steam moisture bridge leakage over bare foil (#400, #560) + middle corona air-loss zone
  const wSpecA = state.vesselA.waterType ? WATER_SPECS[state.vesselA.waterType] : null;
  const wSpecB = state.vesselB.waterType ? WATER_SPECS[state.vesselB.waterType] : null;
  const humidA = humid || Boolean(wSpecA?.isHotSteam);
  const humidB = humid || Boolean(wSpecB?.isHotSteam);
  const leakA = humidA && !state.vesselA.plasticInsulated ? 0.85 : humidA ? 0.22 : 0.02;
  const coronaEff = coronaActive ? 0.65 : 1.0;

  // Mode A: 2-Vessel Cross-Wired Hypercharging (Weekly Wizard #6 — works at 9V, 1.5kV, 12-20kV!)
  if (circuit.hyperReady) {
    const eSpecA = ELECTRODE_SPECS[state.vesselA.electrode!];
    const leakB = humidB && !state.vesselB.plasticInsulated ? 0.85 : humidB ? 0.22 : 0.02;
    const groundLoopFactor = circuit.directGroundLoop ? 0.3 : 1.0;
    const curUcL = Math.abs(getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl));
    const inBuffer = Boolean(wSpecA && wSpecA.bufferUcL > 0 && curUcL < wSpecA.bufferUcL);
    const bufferEff = inBuffer ? (volts < 500 ? 0.14 : 0.46) : 1.0;
    const insulationEff = Math.max(0.06, (1 - Math.max(leakA, leakB)) * groundLoopFactor * coronaEff * bufferEff);

    // Geometry-true cylindrical + fringing capacitance directly from 2D axisymmetric Poisson solver!
    const capA =
      poissonMetrics.A?.capacitanceNf ??
      VESSEL_SPECS[state.vesselA.type!].capacitanceNf;
    const capB =
      poissonMetrics.B?.capacitanceNf ??
      VESSEL_SPECS[state.vesselB.type!].capacitanceNf;
    const cEffNf = (capA * capB) / (capA + capB);
    const rateNcPerSec = volts * cEffNf * 1.42 * insulationEff;
    const maxCapUcL =
      volts >= 20000
        ? 25000
        : volts >= 12000
        ? 16500
        : volts >= 1500
        ? 4500
        : volts * 4.5;
    const maxChargeNc = maxCapUcL * state.vesselA.volumeMl;
    const headroom = Math.max(0.04, 1 - Math.abs(state.vesselA.netChargeNc) / Math.max(1, maxChargeNc));
    const deltaNc = rateNcPerSec * headroom * dt;

    state.vesselA.netChargeNc += circuit.elecAPol * deltaNc;
    state.vesselB.netChargeNc += circuit.elecBPol * deltaNc;
    state.vesselA.boundChargeNc = circuit.elecAPol * volts * cEffNf;
    state.vesselB.boundChargeNc = circuit.elecBPol * volts * cEffNf;
    state.vesselA.electretMemory = Math.min(1, state.vesselA.electretMemory + dt * 0.01);
    state.chargeDurationSec += dt;

    updateSpecies(state.vesselA);
    updateSpecies(state.vesselB);

    if (eSpecA.leachRate > 0) {
      const leachMult = wSpecA?.leachMultiplier ?? 1.0;
      state.vesselA.purity = Math.max(
        30,
        state.vesselA.purity - eSpecA.leachRate * leachMult * dt * (volts > 100 ? 0.42 : 0.08)
      );
    }

    if (circuit.directGroundLoop && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        'GROUND-LOOP LEAK: Direct earth wire on foil during 2-vessel mode bleeds ~70% charge! Unclip earth wire (or put 1 µF cap in series).'
      );
    } else if (coronaActive && state.tick % 40 === 0) {
      const peakE = Math.max(poissonMetrics.A?.peakAirFieldKvMm ?? 0, poissonMetrics.B?.peakAirFieldKvMm ?? 0);
      logEvent(
        state,
        'warn',
        `RIM CORONA LOSS (${peakE.toFixed(2)} kV/mm near air breakdown): air ionization at the foil edge is bleeding ~35% current & generating ozone. Lower foil height or add a folded sleeve!`
      );
    } else if (wSpecA?.isHotSteam && !state.vesselA.plasticInsulated && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        `STEAM MOISTURE BRIDGE: Hot ${wSpecA.shortName} vapor is condensing across the bare glass rim (~85% loss)! Add a Folded Plastic Sleeve.`
      );
    } else if (inBuffer && volts < 500 && state.tick % 40 === 0 && wSpecA) {
      logEvent(
        state,
        'warn',
        `${wSpecA.shortName} (pH ${wSpecA.pH}) has a strong chemical buffer (~${wSpecA.bufferUcL} µC/L) — low-voltage 9V barely moves the needle (#363)! Step up to 1.5–20 kV HV.`
      );
    } else if (humid && (!state.vesselA.plasticInsulated || !state.vesselB.plasticInsulated) && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        'Humid air is forming a moisture bridge across bare foil (~85% loss)! Add Plastic Wrap or switch to Dry air.'
      );
    }
    return;
  }

  // Mode B: 1-Vessel Classic Capacitor Loading (Lift & Ground)
  if (circuit.classicReady) {
    const eSpec = ELECTRODE_SPECS[state.vesselA.electrode!];
    const capA =
      poissonMetrics.A?.capacitanceNf ??
      VESSEL_SPECS[state.vesselA.type!].capacitanceNf;
    const bufferDamp =
      wSpecA && wSpecA.bufferUcL > 0 ? (volts < 500 ? 0.16 : 0.78) : 1.0;
    const targetBound = circuit.elecAPol * volts * capA * (1 - leakA) * coronaEff * bufferDamp;
    const alpha = 1 - Math.exp(-dt * 2.6);
    state.vesselA.boundChargeNc += (targetBound - state.vesselA.boundChargeNc) * alpha;
    state.chargeDurationSec += dt;

    if (eSpec.leachRate > 0) {
      const leachMult = wSpecA?.leachMultiplier ?? 1.0;
      state.vesselA.purity = Math.max(
        30,
        state.vesselA.purity - eSpec.leachRate * leachMult * dt * (volts > 100 ? 0.55 : 0.14)
      );
    }

    if (circuit.meterInSeries) {
      // #547 Post #2: While charging with electrode dipped, series 1 µF cap shows transient stray/charging voltage;
      // true locked charge is only revealed by the signed pulse when lifting the vessel off the foil!
      state.measurement.meterMv = -state.vesselA.boundChargeNc * 0.65;
      state.measurement.meterMode = 'stray';
    }

    if (coronaActive && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        `RIM CORONA LOSS (${(poissonMetrics.A?.peakAirFieldKvMm ?? 0).toFixed(2)} kV/mm): lower foil height or add a dry folded plastic sleeve!`
      );
    } else if (wSpecA?.isHotSteam && !state.vesselA.plasticInsulated && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        `Hot ${wSpecA.shortName} steam is dampening the bare glass rim (~85% leakage)! Add a Folded Plastic Sleeve.`
      );
    } else if (wSpecA && wSpecA.bufferUcL > 0 && volts < 500 && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        `${wSpecA.shortName} is heavily buffered (~${wSpecA.bufferUcL} µC/L) — 9V barely registers (#363). Try a 1.5 kV Zapper or Super-Zapper!`
      );
    } else if (humid && !state.vesselA.plasticInsulated && state.tick % 40 === 0) {
      logEvent(
        state,
        'warn',
        'Humid air is forming a moisture bridge over bare aluminum foil! Add Plastic Wrap or switch to Dry air.'
      );
    }
  }
}

export function applyAction(
  state: WorldState,
  playerId: string,
  action: LabAction,
  ctx: Record<string, unknown> = {}
): WorldState {
  if (!validateAction(state, playerId, action).ok) return state;

  switch (action.type) {
    case 'tick':
      stepPhysics(state, typeof action.dt === 'number' ? action.dt : 1 / ENGINE_META.tickRate);
      break;

    case 'reset': {
      const fresh = setup(ctx, { protocol: action.protocol || state.protocol });
      fresh.completedProtocols = [...state.completedProtocols];
      return fresh;
    }

    case 'set_protocol': {
      const pid = PROTOCOLS[action.protocol] ? action.protocol : 'classic_9v_bag';
      const fresh = setup(ctx, { protocol: pid });
      fresh.completedProtocols = [...state.completedProtocols];
      return fresh;
    }

    case 'set_mode': {
      state.mode = action.mode;
      state.power.isOn = false;
      state.wires = [];
      state.vesselA.lifted = false;
      if (state.protocol !== 'sandbox') {
        state.benchTools.meter = action.mode === 'classic';
        state.benchTools.ground = action.mode === 'classic';
      }
      logEvent(
        state,
        'info',
        action.mode === 'hypercharge'
          ? 'Switched to Two-Vessel Hypercharging (New Method).'
          : 'Switched to 1-Vessel Classic Lift & Ground.'
      );
      break;
    }

    case 'set_time_scale':
      state.timeScale = action.scale;
      logEvent(state, 'info', `Simulation time-warp set to ${action.scale}×.`);
      break;

    case 'toggle_humidity':
      state.environment.humidity = state.environment.humidity === 'dry' ? 'humid' : 'dry';
      logEvent(
        state,
        state.environment.humidity === 'dry' ? 'success' : 'warn',
        state.environment.humidity === 'dry'
          ? 'Dehumidifier ON (28% RH) — dry bench prevents surface moisture bridges.'
          : 'Room air is HUMID (74% RH) — bare aluminum foil loses ~85% charge!'
      );
      break;

    case 'toggle_gloves':
      state.environment.glovesOn = !state.environment.glovesOn;
      logEvent(
        state,
        state.environment.glovesOn ? 'success' : 'info',
        state.environment.glovesOn
          ? 'Dry Class-0 electrical gloves ON — safe to withdraw live HV electrodes & handle CW.'
          : 'Electrical gloves removed.'
      );
      break;

    case 'toggle_wizard_vision':
      state.environment.wizardVision = !state.environment.wizardVision;
      break;

    case 'toggle_lead_spacing':
      state.power.leadSpacing = state.power.leadSpacing === 'wide' ? 'tight' : 'wide';
      logEvent(
        state,
        state.power.leadSpacing === 'wide' ? 'success' : 'warn',
        state.power.leadSpacing === 'wide'
          ? 'Alligator leads spaced wide & taped down (safe HV air gap).'
          : 'Warning: leads bunched closely together — HV may arc!'
      );
      break;

    case 'toggle_blocking_diode':
      state.power.blockingDiode = !state.power.blockingDiode;
      logEvent(
        state,
        state.power.blockingDiode ? 'success' : 'info',
        state.power.blockingDiode
          ? 'Added inline 1N4148 HV blocking diode chain (#562) — prevents 2 MΩ zapper backwash!'
          : 'Removed inline HV blocking diode chain.'
      );
      break;

    case 'set_power': {
      state.power.type = action.power;
      state.power.isOn = false;
      state.power.polarityVerified = action.power === 'battery_9v';
      state.power.diodeChecked = action.power === 'battery_9v';
      state.power.overclock = false;
      logEvent(
        state,
        'info',
        `Placed ${POWER_SPECS[action.power].name} (${getEffectiveVoltage(state).toLocaleString()} V) on workbench.`
      );
      break;
    }

    case 'set_battery_count': {
      const c = Math.max(1, Math.min(8, Math.round(action.count || 1)));
      state.power.batteryCount = c;
      logEvent(state, 'info', `Stacked ${c}× 9V batteries in series (${c * 9} V DC).`);
      break;
    }

    case 'toggle_overclock':
      if (state.power.type === 'super_zapper') {
        state.power.overclock = !state.power.overclock;
        logEvent(
          state,
          state.power.overclock ? 'warn' : 'info',
          state.power.overclock
            ? 'Super-Zapper OVERCLOCKED at 5 V → 20,000 V! (Never exceed 5 V; keep cables wide & watch ozone.)'
            : 'Super-Zapper returned to standard 3 V (2×AA) → 12,000 V.'
        );
      }
      break;

    case 'verify_diode_polarity': {
      const correct =
        (action.side === 'stripe' && action.polarity === 'pos') ||
        (action.side === 'plain' && action.polarity === 'neg');
      if (correct) {
        state.power.diodeChecked = true;
        state.power.polarityVerified = true;
        logEvent(
          state,
          'success',
          'PCB DIODE VERIFIED! The diode stripe/line side connects to POSITIVE (+) Cursed; the plain side is NEGATIVE (−) Blessed. Leads labeled!'
        );
      } else {
        logEvent(
          state,
          'danger',
          'INCORRECT POLARITY! Remember Lesson 2 (#47): the silver stripe ("line") on the diode ALWAYS points to POSITIVE (+) Cursed/BAD!'
        );
      }
      break;
    }

    case 'toggle_power': {
      const nextOn = typeof action.on === 'boolean' ? action.on : !state.power.isOn;
      if (nextOn) {
        if (!state.power.type) {
          logEvent(state, 'warn', 'Place a power source first (9V, Zapper, or Super-Zapper).');
          break;
        }
        state.power.isOn = true;
        const v = getEffectiveVoltage(state);
        if (state.measurement.flameTestTarget && v >= 500) {
          state.measurement.flameDeflection = state.measurement.flameTestTarget === 'pwr_neg' ? -1 : 1;
          state.power.polarityVerified = true;
          logEvent(
            state,
            'success',
            `Power LIVE (${v.toLocaleString()} V) — Candle flame bent TOWARD (−) and AWAY from (+) → Polarity Verified (#661)! Switch Power OFF before wiring.`
          );
        } else {
          logEvent(state, v >= 1500 ? 'warn' : 'info', `Power ENERGIZED at ${v.toLocaleString()} V DC.`);
        }
      } else {
        // GOLDEN RULE (#562): Turning off power while electrodes are still dipped!
        const circuit = analyzeCircuit(state);
        const pSpec = state.power.type ? POWER_SPECS[state.power.type] : null;
        let loggedOffReason = false;
        if (
          pSpec?.hasBleederResistor &&
          !state.power.blockingDiode &&
          circuit.hyperReady &&
          Math.abs(state.vesselA.netChargeNc) > 10
        ) {
          // Immediate 2 MΩ output bleeder backwash shock loss (#562 Post #2 & #5)!
          state.vesselA.netChargeNc *= 0.25;
          state.vesselB.netChargeNc *= 0.25;
          updateSpecies(state.vesselA);
          updateSpecies(state.vesselB);
          triggerHazard(
            state,
            'backwash',
            0,
            '2 MΩ ZAPPER BACKWASH! You turned power OFF while electrodes were still dipped — the internal 2 MΩ resistor neutralized ~75% of your charge! Always withdraw electrodes BEFORE turning power off (#562)!'
          );
          loggedOffReason = true;
        } else if (
          circuit.classicReady &&
          state.vesselA.electrodeDipped &&
          Math.abs(state.vesselA.boundChargeNc) > 2 &&
          !state.vesselA.lifted
        ) {
          logEvent(
            state,
            'warn',
            'Power turned OFF while electrode was still dipped — bound charges are draining back! Withdraw electrode FIRST!'
          );
          loggedOffReason = true;
        }
        state.power.isOn = false;
        if (state.measurement.flameTestTarget) {
          state.measurement.flameDeflection = 0;
        }
        if (!loggedOffReason) {
          logEvent(state, 'info', 'Power switched OFF.');
        }
      }
      break;
    }

    case 'move_item': {
      const x = Math.max(-4.8, Math.min(4.8, Number(action.x) || 0));
      const z = Math.max(-1.85, Math.min(1.85, Number(action.z) || 0));
      state.positions[action.item] = { x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) };
      if (action.item === 'power' || action.item === 'vesselA') {
        const dist = Math.hypot(
          state.positions.power.x - state.positions.vesselA.x,
          state.positions.power.z - state.positions.vesselA.z
        );
        if (dist < 1.05 && getEffectiveVoltage(state) >= 1500) {
          state.power.leadSpacing = 'tight';
        } else if (dist >= 1.35 && state.power.leadSpacing === 'tight') {
          state.power.leadSpacing = 'wide';
        }
      }
      break;
    }

    case 'set_vessel': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      v.type = action.vessel;
      v.foilWrapped = false;
      v.plasticInsulated = false;
      v.lifted = false;
      v.boundChargeNc = 0;
      v.foilResidualNc = 0;
      v.netChargeNc = 0;
      v.ionSpecies = 'neutral';
      v.purity = v.waterType ? WATER_SPECS[v.waterType].basePurity : 100;
      logEvent(state, 'info', `Placed ${VESSEL_SPECS[action.vessel].name} in Vessel ${target}.`);
      break;
    }

    case 'place_tool': {
      const nextVal = typeof action.placed === 'boolean' ? action.placed : true;
      state.benchTools[action.tool] = nextVal;
      if (!nextVal) {
        const sock: SocketId | null =
          action.tool === 'meter' ? 'meter_in' : action.tool === 'ground' ? 'ground' : null;
        if (sock) state.wires = state.wires.filter((w) => w.from !== sock && w.to !== sock);
      }
      const names = {
        meter: '1 µF Series Cap Multimeter',
        ground: 'Earth Ground Potted Plant (⏚)',
        preserve: 'Bottling & Burial Tray',
      };
      logEvent(state, 'info', `${nextVal ? 'Placed' : 'Removed'} ${names[action.tool]}.`);
      break;
    }

    case 'remove_item': {
      const id = action.item;
      if (id === 'power') {
        state.power.type = null;
        state.power.isOn = false;
        state.wires = state.wires.filter(
          (w) => w.from !== 'pwr_neg' && w.to !== 'pwr_neg' && w.from !== 'pwr_pos' && w.to !== 'pwr_pos'
        );
      } else if (id === 'vesselA') {
        state.power.isOn = false;
        state.vesselA = createVessel(false);
        state.wires = state.wires.filter(
          (w) => w.from !== 'elec_a' && w.to !== 'elec_a' && w.from !== 'foil_a' && w.to !== 'foil_a'
        );
      } else if (id === 'vesselB') {
        state.power.isOn = false;
        state.vesselB = createVessel(true);
        state.wires = state.wires.filter(
          (w) => w.from !== 'elec_b' && w.to !== 'elec_b' && w.from !== 'foil_b' && w.to !== 'foil_b'
        );
      } else {
        state.benchTools[id] = false;
        const sock: SocketId | null = id === 'meter' ? 'meter_in' : id === 'ground' ? 'ground' : null;
        if (sock) state.wires = state.wires.filter((w) => w.from !== sock && w.to !== sock);
      }
      logEvent(state, 'info', `Removed ${id} from workbench.`);
      break;
    }

    case 'load_snapshot': {
      // Restore deep-cloned WorldState snapshot cleanly (for Undo & Save/Load Sandbox presets!)
      return structuredClone(action.snapshot);
    }

    case 'toggle_foil': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.type) {
        logEvent(state, 'warn', `Place Vessel ${target} first before wrapping aluminum foil.`);
        break;
      }
      v.foilWrapped = !v.foilWrapped;
      if (v.foilWrapped) {
        v.foilHeightPct = 65;
      } else {
        v.plasticInsulated = false;
        const fSock: SocketId = target === 'B' ? 'foil_b' : 'foil_a';
        state.wires = state.wires.filter((w) => w.from !== fSock && w.to !== fSock);
      }
      logEvent(
        state,
        v.foilWrapped ? 'success' : 'info',
        v.foilWrapped
          ? `Wrapped Vessel ${target} snugly in crinkled aluminum foil (${v.foilHeightPct}% height — tall dry rim above).`
          : `Removed aluminum foil from Vessel ${target}.`
      );
      break;
    }

    case 'set_foil_height': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.foilWrapped || !v.type) break;
      const pct = Math.max(40, Math.min(95, Math.round(action.heightPct || 65)));
      v.foilHeightPct = pct;
      const volts = getEffectiveVoltage(state);
      const pm = getCachedPoissonMetrics({
        vessel: v.type,
        volumeMl: v.volumeMl,
        foilHeightPct: pct,
        sleeved: v.plasticInsulated,
        voltageV: volts,
        topology: state.mode === 'hypercharge' || state.vesselB.type !== null ? 'dual' : 'single',
        humidity: state.environment.humidity,
        electrodeDepth: v.electrodeDepth,
      });
      logEvent(
        state,
        pm.rimCoronaRisk !== 'safe' ? 'warn' : 'info',
        pm.rimCoronaRisk === 'flashover'
          ? `Vessel ${target} foil set to ${pct}% — FLASHOVER RISK (${pm.peakAirFieldKvMm.toFixed(2)} kV/mm > ${pm.airBreakdownThresholdKvMm.toFixed(1)} kV/mm)!`
          : pm.rimCoronaRisk === 'corona'
          ? `Vessel ${target} foil set to ${pct}% — Corona onset (${pm.peakAirFieldKvMm.toFixed(2)} kV/mm; add sleeve or lower foil).`
          : `Vessel ${target} foil set to ${pct}% (C = ${pm.capacitancePf >= 1000 ? `${pm.capacitanceNf.toFixed(2)} nF` : `${pm.capacitancePf.toFixed(0)} pF`}, Rim |E| = ${pm.peakAirFieldKvMm.toFixed(2)} kV/mm).`
      );
      break;
    }

    case 'toggle_insulation': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.foilWrapped) {
        logEvent(state, 'warn', 'Wrap aluminum foil first before adding the dry plastic wrap sleeve.');
        break;
      }
      v.plasticInsulated = !v.plasticInsulated;
      logEvent(
        state,
        v.plasticInsulated ? 'success' : 'info',
        v.plasticInsulated
          ? `Sheathed Vessel ${target} foil in dry plastic wrap/Waxfilm to lengthen dry surface path & block moisture bridges.`
          : `Removed plastic wrap sleeve from Vessel ${target}.`
      );
      break;
    }

    case 'fill_water': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.type) {
        logEvent(state, 'warn', `Place Vessel ${target} before pouring water.`);
        break;
      }
      const wSpec = WATER_SPECS[action.water];
      const vSpec = VESSEL_SPECS[v.type];
      v.waterType = action.water;
      v.netChargeNc = 0;
      v.boundChargeNc = 0;
      v.ionSpecies = 'neutral';
      v.purity = Math.round(wSpec.basePurity * vSpec.purityFactor);
      logEvent(
        state,
        target === 'A' && wSpec.hasFluorideRisk ? 'warn' : wSpec.isPotion ? 'info' : 'info',
        target === 'A' && wSpec.hasFluorideRisk
          ? `Filled Vessel A (${v.volumeMl} mL) with Tap Water (purity ${v.purity}%). Note (#400): avoid fluoridated tap water in Vessel A — use Distilled or CO₂ Distilled!`
          : wSpec.isPotion
          ? `Poured ${wSpec.name} (${v.volumeMl} mL, pH ${wSpec.pH}) into Vessel ${target}. ${wSpec.note}`
          : `Filled Vessel ${target} (${v.volumeMl} mL) with ${wSpec.name}.`
      );
      break;
    }

    case 'empty_water': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      v.waterType = null;
      v.netChargeNc = 0;
      v.boundChargeNc = 0;
      v.ionSpecies = 'neutral';
      v.purity = 100;
      logEvent(state, 'info', `Emptied water from Vessel ${target}.`);
      break;
    }

    case 'set_volume': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      const raw = Math.round(Number(action.volumeMl) || 350);
      const vol = Math.max(100, Math.min(1000, raw));
      v.volumeMl = vol;
      logEvent(state, 'info', `Set Vessel ${target} batch size to ${vol} mL.`);
      break;
    }

    case 'set_electrode': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.type) {
        logEvent(state, 'warn', `Place Vessel ${target} before mounting an electrode.`);
        break;
      }
      v.electrode = action.electrode;
      v.electrodeDipped = true;
      logEvent(
        state,
        'info',
        `Mounted ${ELECTRODE_SPECS[action.electrode].name} on Vessel ${target} (2 mm tip dipped).`
      );
      break;
    }

    case 'remove_electrode': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.electrode) break;
      const volts = getEffectiveVoltage(state);
      if (state.power.isOn && volts >= 1500 && v.electrodeDipped && !state.environment.glovesOn) {
        triggerHazard(
          state,
          'shock',
          POWER_SPECS[state.power.type!].shockDamage,
          `ZAP!! Removed live ${volts.toLocaleString()} V electrode bare-handed! Put on dry Class-0 gloves first!`
        );
      }
      const prevName = ELECTRODE_SPECS[v.electrode].name;
      v.electrode = null;
      v.electrodeDipped = false;
      const eSock: SocketId = target === 'B' ? 'elec_b' : 'elec_a';
      state.wires = state.wires.filter((w) => w.from !== eSock && w.to !== eSock);
      logEvent(state, 'info', `Removed ${prevName} from Vessel ${target}.`);
      break;
    }

    case 'swap_electrodes': {
      if (!state.vesselA.type || !state.vesselB.type) {
        logEvent(state, 'warn', 'Both Vessel A and Vessel B must be placed to swap electrodes.');
        break;
      }
      if (state.power.isOn) {
        logEvent(state, 'warn', 'Switch power OFF before swapping electrodes between Vessel A and B.');
        break;
      }
      const tmpE = state.vesselA.electrode;
      const tmpDip = state.vesselA.electrodeDipped;
      state.vesselA.electrode = state.vesselB.electrode;
      state.vesselA.electrodeDipped = state.vesselB.electrodeDipped;
      state.vesselB.electrode = tmpE;
      state.vesselB.electrodeDipped = tmpDip;
      logEvent(state, 'success', 'Swapped electrodes cleanly between Vessel A and Vessel B!');
      break;
    }

    case 'set_electrode_depth': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      v.electrodeDepth = action.depth;
      logEvent(
        state,
        action.depth === 'shallow' ? 'success' : 'warn',
        action.depth === 'shallow'
          ? 'Electrode set to Shallow Tip (2 mm) — minimal droplet charge loss on withdrawal.'
          : 'Electrode set Deep (25 mm) — clinging droplets steal ~18% charge when withdrawn (#49)!'
      );
      break;
    }

    case 'toggle_dip_electrode': {
      const target = action.target || 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.electrode) {
        logEvent(state, 'warn', `Mount an electrode on Vessel ${target} first.`);
        break;
      }
      const volts = getEffectiveVoltage(state);
      if (state.power.isOn && volts >= 1500 && !state.environment.glovesOn && !action.safe) {
        triggerHazard(
          state,
          'shock',
          POWER_SPECS[state.power.type!].shockDamage,
          `ZAP!! Touched live ${volts.toLocaleString()} V electrode bare-handed! Put on dry Class-0 gloves first!`
        );
      }
      v.electrodeDipped = !v.electrodeDipped;
      if (!v.electrodeDipped) {
        if (v.electrodeDepth === 'deep' && Math.abs(v.boundChargeNc) > 1) {
          v.boundChargeNc *= 0.82;
          logEvent(
            state,
            'warn',
            `Withdrew deep electrode from Vessel ${target} — clinging droplets stole ~18% charge! Use Shallow Tip (2 mm).`
          );
        } else {
          logEvent(state, 'success', `Cleanly withdrew Electrode ${target} while trapping charge inside water.`);
        }
      } else {
        logEvent(state, 'info', `Dipped Electrode ${target} tip into water.`);
      }
      break;
    }

    case 'connect_wire': {
      const color = action.color || 'black';
      if (hasWireBetween(state.wires, action.from, action.to)) break;
      state.wireSeq += 1;
      state.wires.push({ id: `w_${state.wireSeq}`, color, from: action.from, to: action.to });
      state.measurement.flameTestTarget = null;
      state.measurement.flameDeflection = 0;
      logEvent(state, 'info', `Clipped ${color.toUpperCase()} alligator lead: ${action.from} ↔ ${action.to}.`);
      break;
    }

    case 'disconnect_wire':
      state.wires = state.wires.filter((w) => w.id !== action.wireId);
      logEvent(state, 'info', 'Unclipped alligator lead.');
      break;

    case 'clear_wires':
      state.power.isOn = false;
      state.wires = [];
      logEvent(state, 'info', 'Removed all alligator cables.');
      break;

    case 'auto_wire_recommended': {
      state.power.isOn = false;
      state.wires = [];
      state.measurement.flameTestTarget = null;
      state.measurement.flameDeflection = 0;
      const twoVessel =
        state.mode === 'hypercharge' || (state.protocol === 'sandbox' && state.vesselB.type !== null);
      if (!twoVessel) {
        state.wires = [
          { id: 'w_1', color: 'black', from: 'pwr_neg', to: 'elec_a' },
          { id: 'w_2', color: 'red', from: 'pwr_pos', to: 'foil_a' },
        ];
        state.wireSeq = 2;
        if (state.benchTools.meter && state.benchTools.ground) {
          state.wires.push(
            { id: 'w_3', color: 'green', from: 'foil_a', to: 'meter_in' },
            { id: 'w_4', color: 'green', from: 'meter_in', to: 'ground' }
          );
          state.wireSeq = 4;
        } else if (state.benchTools.ground) {
          state.wires.push({ id: 'w_3', color: 'green', from: 'foil_a', to: 'ground' });
          state.wireSeq = 3;
        }
        logEvent(state, 'success', 'Auto-clipped 1-Vessel Classic Lift & Ground circuit.');
      } else {
        state.wires = [
          { id: 'w_1', color: 'black', from: 'pwr_neg', to: 'elec_a' },
          { id: 'w_2', color: 'black', from: 'pwr_neg', to: 'foil_b' },
          { id: 'w_3', color: 'red', from: 'pwr_pos', to: 'elec_b' },
          { id: 'w_4', color: 'red', from: 'pwr_pos', to: 'foil_a' },
        ];
        state.wireSeq = 4;
        logEvent(state, 'success', 'Auto-clipped 2-Vessel Cross-Wired Hypercharging loop.');
      }
      break;
    }

    case 'lift_vessel': {
      const cNow = analyzeCircuit(state);
      if (cNow.hyperReady) {
        logEvent(state, 'info', 'Two-Vessel Hypercharging cycles continuously — no lifting needed!');
        break;
      }
      if (!state.vesselA.type || !state.vesselA.waterType || state.vesselA.lifted) break;
      if (state.vesselA.electrodeDipped) {
        state.vesselA.lifted = true;
        state.vesselA.boundChargeNc *= 0.08;
        logEvent(
          state,
          'warn',
          'Lifted vessel while electrode was STILL DIPPED! Charge drained back up the wire — withdraw electrode FIRST!'
        );
        break;
      }
      state.vesselA.lifted = true;
      const trapped = state.vesselA.boundChargeNc;
      state.vesselA.boundChargeNc = 0;
      if (Math.abs(trapped) >= 0.5) {
        const volts = getEffectiveVoltage(state);
        const softCap = Math.max(40, volts * 0.45);
        const eff = Math.max(0.18, 1 / (1 + Math.abs(state.vesselA.netChargeNc) / softCap));
        const added = trapped * eff;
        state.vesselA.netChargeNc += added;
        state.vesselA.electretMemory = Math.min(1, state.vesselA.electretMemory + 0.08);
        state.cyclesCompleted += 1;
        updateSpecies(state.vesselA);

        if (cNow.foilAGrounded) {
          state.vesselA.foilResidualNc = 0;
          if (cNow.meterInSeries) {
            // #74 & #547: Signed 1 µF series cap pulse (1 mV = 1 nC).
            // Positive +mV = foil released (+) charge -> confirms NEGATIVE (−) Blessed Water!
            // Negative −mV = foil released (−) charge -> warns POSITIVE (+) Cursed Water!
            const signedMv = -added;
            state.measurement.meterMv = signedMv;
            state.measurement.lastDischargeMv = signedMv;
            state.measurement.meterMode = 'lift_pulse';
          }
        } else {
          state.vesselA.foilResidualNc = -added;
        }
        const signedPulse = -added;
        const pulseSign = signedPulse >= 0 ? '+' : '−';
        logEvent(
          state,
          added < 0 ? 'success' : 'warn',
          added < 0
            ? `LIFT #${state.cyclesCompleted}! Locked ${added.toFixed(1)} nC into Vessel A (Total: ${getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl).toFixed(3)} µC/L).${cNow.meterInSeries ? ` 1 µF Meter pulsed ${pulseSign}${Math.abs(signedPulse).toFixed(1)} mV (confirms −BW)!` : ''}`
            : `WARNING! Polarity was reversed — locked +${added.toFixed(1)} nC POSITIVE (Cursed) charge into Vessel A!${cNow.meterInSeries ? ` 1 µF Meter pulsed ${pulseSign}${Math.abs(signedPulse).toFixed(1)} mV (INVERTED!).` : ''}`
        );
      } else {
        logEvent(state, 'warn', 'Lifted with no bound charge — energize power while electrode is dipped, withdraw electrode, THEN lift!');
      }
      break;
    }

    case 'lower_vessel':
      state.vesselA.lifted = false;
      state.vesselA.boundChargeNc = 0;
      logEvent(state, 'info', 'Lowered Vessel A back onto aluminum foil plate.');
      break;

    case 'ground_foil': {
      if (state.protocol === 'sandbox' && !state.benchTools.ground) {
        logEvent(state, 'warn', 'Place the Earth Ground Plant (⏚) on the workbench first!');
        break;
      }
      const signedResidual =
        Math.abs(state.vesselA.foilResidualNc) >= 0.2
          ? state.vesselA.foilResidualNc
          : -state.vesselA.boundChargeNc;
      if (Math.abs(signedResidual) < 0.2) {
        logEvent(state, 'info', 'Aluminum foil is already neutral.');
        break;
      }
      state.measurement.meterMv = signedResidual;
      state.measurement.lastDischargeMv = signedResidual;
      state.measurement.meterMode = 'lift_pulse';
      state.vesselA.foilResidualNc = 0;
      if (state.vesselA.lifted) state.vesselA.boundChargeNc = 0;
      const sign = signedResidual >= 0 ? '+' : '−';
      logEvent(
        state,
        signedResidual >= 0 ? 'success' : 'warn',
        `Grounded aluminum foil to earth soil! 1 µF Cap Meter pulsed ${sign}${Math.abs(signedResidual).toFixed(1)} mV (= ${signedResidual >= 0 ? '−' : '+'}${Math.abs(signedResidual).toFixed(1)} nC locked in water).`
      );
      break;
    }

    case 'measure_charge_cup': {
      const target: 'A' | 'B' = action.target === 'B' ? 'B' : 'A';
      const v = target === 'B' ? state.vesselB : state.vesselA;
      if (!v.type || !v.waterType) {
        logEvent(state, 'warn', `Place and fill Vessel ${target} first before measuring coulombs.`);
        break;
      }
      if (state.power.isOn && v.electrodeDipped) {
        logEvent(
          state,
          'warn',
          `Withdraw Electrode ${target} before Faraday-cup measurement — live HV leads swamp the 1 µF meter (#547)!`
        );
        break;
      }
      if (!state.benchTools.meter && state.vesselB.type !== null) {
        state.positions.meter = { x: 0.35, z: 1.25 };
      }
      state.benchTools.meter = true;
      const qNc = v.netChargeNc;
      const ucL = getUcPerLiter(qNc, v.volumeMl);
      // Equal & opposite charge induced on foil cup drains across reference 1 µF capacitor:
      // V = Q / C -> 1 mV = 1 nC (1 V = 1 µC). Positive +mV/+V confirms NEGATIVE (−) Blessed Water!
      const voltageMv = -qNc;
      state.measurement.meterMv = voltageMv;
      state.measurement.lastDischargeMv = voltageMv;
      state.measurement.meterMode = 'faraday_cup';

      const absMv = Math.abs(voltageMv);
      const signV = voltageMv > 0.05 ? '+' : voltageMv < -0.05 ? '−' : '';
      const signQ = qNc < -0.05 ? '−' : qNc > 0.05 ? '+' : '';
      const vStr =
        absMv >= 1000
          ? `${signV}${(absMv / 1000).toFixed(2)} V`
          : `${signV}${absMv.toFixed(1)} mV`;
      const qStr =
        Math.abs(qNc) >= 1000
          ? `${signQ}${(Math.abs(qNc) / 1000).toFixed(2)} µC`
          : `${signQ}${Math.abs(qNc).toFixed(1)} nC`;
      const ucLStr =
        Math.abs(ucL) >= 1
          ? `${signQ}${Math.abs(ucL).toFixed(2)} µC/L`
          : `${signQ}${(Math.abs(ucL) * 1000).toFixed(1)} nC/L`;

      const polarity: 'negative' | 'positive' | 'neutral' =
        qNc < -0.5 ? 'negative' : qNc > 0.5 ? 'positive' : 'neutral';

      const verdict =
        polarity === 'negative'
          ? `1 µF Foil-Cup (Vessel ${target}, #74): ${vStr} → Q = C·V = ${qStr} (${ucLStr}) · NEGATIVE (−) ${v.ionSpecies} Blessed Water confirmed!`
          : polarity === 'positive'
          ? `1 µF Foil-Cup (Vessel ${target}, #74): ${vStr} → Q = C·V = ${qStr} (${ucLStr}) · POSITIVE (+) H⁺ Cursed Water detected!`
          : `1 µF Foil-Cup (Vessel ${target}): 0.0 mV → 0.0 nC (Neutral water — charge vessel first).`;

      state.measurement.coulombTestResult = {
        target,
        voltageMv: Number(voltageMv.toFixed(2)),
        chargeNc: Number(qNc.toFixed(2)),
        chargeUcL: Number(ucL.toFixed(3)),
        polarity,
        verdict,
      };
      state.measurement.lastTestVerdict = verdict;
      logEvent(state, polarity === 'negative' ? 'success' : polarity === 'positive' ? 'warn' : 'info', verdict);
      break;
    }

    case 'run_flame_test': {
      const target = action.target === 'pwr_pos' ? 'pwr_pos' : 'pwr_neg';
      if (!state.power.type || getEffectiveVoltage(state) < 500) {
        state.measurement.flameTestTarget = target;
        state.measurement.flameDeflection = 0;
        logEvent(state, 'info', 'Candle Flame Test needs High Voltage (Zapper/Super-Zapper). For 9V batteries, read the −/+ stamp.');
        break;
      }
      state.measurement.flameTestTarget = target;
      if (!state.power.isOn) {
        state.measurement.flameDeflection = 0;
        logEvent(
          state,
          'warn',
          'Candle placed between HV probes — Power is OFF! Switch Power ON momentarily so the HV field bends the flame (#661).'
        );
        break;
      }
      state.measurement.flameDeflection = target === 'pwr_neg' ? -1 : 1;
      state.power.polarityVerified = true;
      logEvent(
        state,
        'success',
        target === 'pwr_neg'
          ? 'FLAME TEST (#661): With HV LIVE, flame bent TOWARD (−) and AWAY from (+) → Polarity Verified! Turn Power OFF before wiring.'
          : 'FLAME TEST (#661): Swapped probes — with HV LIVE, flame flipped AWAY from (+) and TOWARD (−) → Polarity Verified!'
      );
      break;
    }

    case 'run_spin_test': {
      const ucL = getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl);
      if (Math.abs(ucL) < 0.02) {
        state.measurement.spinTestResult = {
          cwSmoothness: 50,
          ccwResistance: 50,
          verdict: 'Neutral water — symmetric swirl.',
        };
      } else if (ucL < 0) {
        const mag = Math.min(48, Math.log10(1 + Math.abs(ucL) * 40) * 18);
        state.measurement.spinTestResult = {
          cwSmoothness: Math.round(52 + mag),
          ccwResistance: Math.round(50 - mag * 0.6),
          verdict: `BLESSED WATER (${state.vesselA.ionSpecies}): Asymmetric smooth swirl, crystal-clear low surface foaming!`,
        };
      } else {
        state.measurement.spinTestResult = {
          cwSmoothness: 25,
          ccwResistance: 88,
          verdict: 'CURSED WATER (+): Inverted swirl resistance — DO NOT USE!',
        };
      }
      state.measurement.lastTestVerdict = state.measurement.spinTestResult.verdict;
      logEvent(state, 'info', `Spinjitzu Test (#593): ${state.measurement.spinTestResult.verdict}`);
      break;
    }

    case 'run_oj_test': {
      const ucL = getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl);
      const wSpec = state.vesselA.waterType ? WATER_SPECS[state.vesselA.waterType] : null;
      const volts = getEffectiveVoltage(state);

      if (wSpec && wSpec.isPotion) {
        const absUcL = Math.abs(ucL);
        const purity = Math.round(state.vesselA.purity);
        const elecName = state.vesselA.electrode
          ? ELECTRODE_SPECS[state.vesselA.electrode].name
          : 'electrode';

        if (ucL >= 0.02) {
          const msg =
            wSpec.id === 'raw_milk' || wSpec.id === 'pasteurized_milk'
              ? `SOUR / CURDLING WARNING (+${ucL.toFixed(1)} µC/L): Polarity was inverted! Positive (+) charge pushes ${wSpec.shortName} toward souring & harsh off-notes — verify polarity and DO NOT drink!`
              : wSpec.id === 'orange_juice'
              ? `SHARPLY SOUR / BITTER (+${ucL.toFixed(1)} µC/L): Polarity was inverted! Positive (+) charge amplifies citric sharpness — verify HV polarity and DO NOT drink!`
              : `HARSH / ASTRINGENT (+${ucL.toFixed(1)} µC/L): Polarity was inverted! Positive (+) charge sharpens tannin bitterness in ${wSpec.shortName} — DO NOT drink!`;
          state.measurement.ojTestResult = { smoothness: 8, verdict: msg };
          logEvent(state, 'danger', `Taste Check (${wSpec.shortName}): ${msg}`);
        } else if (purity < 80 && absUcL > 0.05) {
          const msg = `METALLIC OFF-TASTE (Purity ${purity}%): ${wSpec.shortName} (pH ${wSpec.pH}) leached metal ions from your ${elecName} (#71 / #355)! Switch to 99.95% Platinum or BDD for a clean taste.`;
          state.measurement.ojTestResult = {
            smoothness: Math.max(15, Math.round(purity * 0.45)),
            verdict: msg,
          };
          logEvent(state, 'warn', `Taste Check (${wSpec.shortName}): ${msg}`);
        } else if (absUcL < wSpec.bufferUcL) {
          let msg: string;
          if (wSpec.isHotSteam && !state.vesselA.plasticInsulated) {
            msg = `FLAT / UNCHANGED (${ucL.toFixed(1)} vs ~${wSpec.bufferUcL} µC/L buffer): Steam from hot ${wSpec.shortName} condensed on the bare foil rim and leaked ~85% of your charge (#487)! Add a Folded Plastic Sleeve and recharge.`;
          } else if (volts < 500) {
            msg = `FLAT / UNCHANGED (${ucL.toFixed(1)} vs ~${wSpec.bufferUcL} µC/L buffer): ${wSpec.shortName}'s natural chemical buffer absorbed the low-voltage ${volts}V charge (#363). Step up to a 1.5 kV Zapper or 20 kV Super-Zapper to taste a shift!`;
          } else {
            msg = `SUBTLE / PARTIAL (${ucL.toFixed(1)} / ${wSpec.bufferUcL} µC/L buffer): Charge hasn't fully cleared ${wSpec.shortName}'s chemical buffer yet — charge a bit longer (or add a dry sleeve) to reach the full shift.`;
          }
          state.measurement.ojTestResult = {
            smoothness: Math.round(30 + (absUcL / Math.max(1, wSpec.bufferUcL)) * 22),
            verdict: msg,
          };
          logEvent(state, 'info', `Taste Check (${wSpec.shortName}): ${msg}`);
        } else {
          const smooth = Math.min(
            100,
            Math.round(72 + Math.log10(1 + Math.max(0, absUcL - wSpec.bufferUcL) * 0.45) * 14)
          );
          const msg =
            wSpec.id === 'raw_milk'
              ? `SMOOTH & CREAMY SHIFT (${ucL.toFixed(1)} µC/L · Purity ${purity}%): Cleared the ~25 µC/L casein/citrate buffer! Intact raw enzymes + negative charge yield a noticeably sweeter, silkier mouthfeel (#363 / #209).`
              : wSpec.id === 'pasteurized_milk'
              ? `MILD SMOOTHING (${ucL.toFixed(1)} µC/L · Purity ${purity}%): Cleared the ~18 µC/L buffer! Noticeably smoother than uncharged, though heat-denatured proteins respond less dramatically than raw milk (#209).`
              : wSpec.id === 'orange_juice'
              ? `THICK MANGO / PEACH SHIFT (${ucL.toFixed(1)} µC/L · Purity ${purity}%): Cleared the ~15 µC/L citric buffer cleanly with zero metallic leaching! Sharp acidity smoothed into a richer, sweeter tropical note (#71).`
              : wSpec.id === 'tea'
              ? `MELLOW, LOW-ASTRINGENCY CUP (${ucL.toFixed(1)} µC/L · Purity ${purity}%): Cleared the ~6 µC/L tannin buffer cleanly! Harsh tea tannins rounded off into a smoother brew (#487).`
              : `VELVETY, LOW-BITTERNESS BREW (${ucL.toFixed(1)} µC/L · Purity ${purity}%): Cleared the ~8 µC/L chlorogenic/tannin buffer cleanly! Sharp roasted bite softened into a smoother cup (#246).`;
          state.measurement.ojTestResult = { smoothness: smooth, verdict: msg };
          logEvent(state, 'success', `Taste Check (${wSpec.shortName}): ${msg}`);
        }
        state.measurement.lastTestVerdict = state.measurement.ojTestResult.verdict;
        break;
      }

      if (ucL <= -0.02) {
        state.measurement.ojTestResult = {
          smoothness: Math.min(100, Math.round(65 + Math.log10(1 + Math.abs(ucL) * 50) * 14)),
          verdict: 'Harsh acidic store-bought Orange Juice transformed into mild "sunshine" taste — BW confirmed (#400)!',
        };
        logEvent(state, 'success', `Orange Juice Test: ${state.measurement.ojTestResult.verdict}`);
      } else if (ucL >= 0.02) {
        state.measurement.ojTestResult = {
          smoothness: 10,
          verdict: 'Juice turned sharply sour & metallic — POSITIVE (Cursed Water) warning!',
        };
        logEvent(state, 'danger', `Orange Juice Test: ${state.measurement.ojTestResult.verdict}`);
      } else {
        state.measurement.ojTestResult = { smoothness: 32, verdict: 'No taste change — water is neutral.' };
        logEvent(state, 'info', 'Orange Juice Test: No taste change.');
      }
      state.measurement.lastTestVerdict = state.measurement.ojTestResult.verdict;
      break;
    }

    case 'run_cabbage_test': {
      const ucL = getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl);
      if (ucL <= -0.02) {
        state.measurement.cabbageTestResult = {
          color: state.vesselA.ionSpecies === 'HCOO-' ? '#10f5c4' : '#22d3aa',
          verdict:
            state.vesselA.ionSpecies === 'HCOO-'
              ? 'Emerald-cyan alkaline shift + mild effervescence — HCOO⁻ Formate BW confirmed!'
              : 'Red cabbage shifted purple → green & odor neutralized — OH⁻ BW confirmed (#593)!',
        };
      } else if (ucL >= 0.02) {
        state.measurement.cabbageTestResult = {
          color: '#ff3b6b',
          verdict: 'Shifted sharply pink-red (acidic H⁺ / Cursed Water)!',
        };
      } else {
        state.measurement.cabbageTestResult = { color: '#8b5cf6', verdict: 'Remained neutral violet.' };
      }
      state.measurement.lastTestVerdict = state.measurement.cabbageTestResult.verdict;
      logEvent(state, 'info', `Cabbage Indicator: ${state.measurement.cabbageTestResult.verdict}`);
      break;
    }

    case 'run_refraction_test': {
      const ucL = getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl);
      if (ucL <= -0.02) {
        const shift = Math.min(0.032, 0.008 + Math.log10(1 + Math.abs(ucL)) * 0.006);
        const n = Number((1.333 + shift).toFixed(3));
        state.measurement.refractionResult = {
          indexN: n,
          verdict: `45° Laser Refraction (#453): Refractive index shifted to n = ${n} (vs 1.333 neutral) — dense BW confirmed!`,
        };
      } else if (ucL >= 0.02) {
        state.measurement.refractionResult = {
          indexN: 1.318,
          verdict: '45° Laser Refraction: Lower refractive index n = 1.318 — Cursed Water (+) signature!',
        };
      } else {
        state.measurement.refractionResult = {
          indexN: 1.333,
          verdict: '45° Laser Refraction: Standard neutral water n = 1.333.',
        };
      }
      state.measurement.lastTestVerdict = state.measurement.refractionResult.verdict;
      logEvent(state, 'info', state.measurement.refractionResult.verdict);
      break;
    }

    case 'bottle_bw': {
      if (state.power.isOn) {
        logEvent(state, 'warn', 'Withdraw electrodes & switch Power OFF before pouring!');
        break;
      }
      if (state.vesselA.electrodeDipped) {
        logEvent(state, 'warn', 'Withdraw Electrode A before pouring.');
        break;
      }
      const ucL = getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl);
      if (ucL >= -0.01) {
        logEvent(
          state,
          'warn',
          ucL > 0.01
            ? 'Vessel A contains POSITIVE (Cursed) water — do NOT bottle as Blessed Water!'
            : 'Vessel A is not negatively charged yet!'
        );
        break;
      }
      state.benchTools.preserve = true;
      state.preservation.bwBottled = true;
      state.preservation.bwStoredChargeUcL = Number(ucL.toFixed(3));
      state.preservation.bwStoredSpecies = state.vesselA.ionSpecies;
      state.preservation.bwShelfLifeMonths = 0.25;
      logEvent(
        state,
        'success',
        `Poured 350 mL ${state.vesselA.ionSpecies} BW (${ucL.toFixed(2)} µC/L) into borosilicate bottle. Seal with Vinolok glass cork!`
      );
      break;
    }

    case 'seal_vinolok':
      if (!state.preservation.bwBottled) {
        logEvent(state, 'warn', 'Pour Blessed Water into the glass bottle first.');
        break;
      }
      state.preservation.vinolokSealed = true;
      state.preservation.bwShelfLifeMonths = 6;
      logEvent(state, 'success', 'Sealed airtight with Vinolok Glass Cork (#21) — 6+ months shelf life!');
      break;

    case 'fill_dropper': {
      if (!state.preservation.bwBottled) {
        logEvent(state, 'warn', 'Bottle your Blessed Water batch first.');
        break;
      }
      state.preservation.dropperFilled = true;
      const eDrop = (Math.abs(state.preservation.bwStoredChargeUcL) * 1e-6 * 5e-5) / 1.602176634e-19;
      const txt = eDrop >= 1e9 ? `${(eDrop / 1e9).toFixed(1)}B` : `${(eDrop / 1e6).toFixed(1)}M`;
      logEvent(
        state,
        'success',
        `Filled 30 mL Blue Pocket Dropper (~${txt} e⁻/drop). Lesson 3 tip: apply topically or to a warm bath rather than heavy drinking!`
      );
      break;
    }

    case 'fill_spray':
      if (!state.preservation.bwBottled) {
        logEvent(state, 'warn', 'Bottle your Blessed Water batch first.');
        break;
      }
      state.preservation.sprayFilled = true;
      logEvent(state, 'success', 'Filled 30 mL Fine-Mist Spray Bottle for topical skin/back absorption.');
      break;

    case 'bottle_cw': {
      if (state.power.isOn || state.vesselB.electrodeDipped) {
        logEvent(state, 'warn', 'Withdraw Electrode B & switch Power OFF before handling Cursed Water!');
        break;
      }
      const cwUcL = getUcPerLiter(state.vesselB.netChargeNc, state.vesselB.volumeMl);
      if (cwUcL <= 0.01) {
        logEvent(state, 'info', 'No significant Cursed Water in Vessel B.');
        break;
      }
      if (!state.environment.glovesOn) {
        triggerHazard(
          state,
          'cw_exposure',
          cwUcL > 500 ? 25 : 12,
          'CW EXPOSURE (#486)! Handled Cursed Water bare-handed — causes fatigue & hand nerve loss. Put on dry Class-0 gloves!'
        );
      }
      state.benchTools.preserve = true;
      state.preservation.cwBottled = true;
      state.preservation.cwStoredChargeUcL = Number(cwUcL.toFixed(2));
      logEvent(state, 'success', `Poured +${cwUcL.toFixed(1)} µC/L CW into thick frost-proof HDPE Reagent Bottle.`);
      break;
    }

    case 'add_silicone_oil':
      if (!state.preservation.cwBottled) {
        logEvent(state, 'warn', 'Pour Cursed Water into the HDPE bottle first.');
        break;
      }
      state.preservation.cwSiliconeOil = true;
      logEvent(state, 'success', 'Floated insulating Silicone Oil layer atop CW inside HDPE bottle (#664).');
      break;

    case 'seal_cw_teflon':
      if (!state.preservation.cwBottled) {
        logEvent(state, 'warn', 'Pour Cursed Water into the HDPE bottle first.');
        break;
      }
      if (!state.environment.glovesOn) {
        triggerHazard(state, 'cw_exposure', 10, 'CW Exposure while capping HDPE bottle bare-handed! Put on dry gloves.');
      }
      state.preservation.cwTeflonSealed = true;
      logEvent(state, 'success', 'Wrapped HDPE cap threads with Teflon + self-fusing silicone tape (#664).');
      break;

    case 'bury_cw':
      if (!state.preservation.cwTeflonSealed) {
        logEvent(state, 'warn', 'Seal the HDPE CW bottle with Teflon tape before underground burial!');
        break;
      }
      state.preservation.cwBuried = true;
      logEvent(state, 'success', 'Buried sealed HDPE Cursed Water deep below the frost line (#486/#664) — ethical duty fulfilled!');
      break;

    case 'finish_session': {
      const proto = PROTOCOLS[state.protocol];
      const bwUcL = state.preservation.bwBottled
        ? state.preservation.bwStoredChargeUcL
        : getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl);
      const cwProduced =
        getUcPerLiter(state.vesselB.netChargeNc, state.vesselB.volumeMl) > 0.5 ||
        state.preservation.cwStoredChargeUcL > 0.5;

      const metCharge = bwUcL <= proto.targetUcPerL;
      const metSpecies =
        !proto.requireSpecies ||
        state.preservation.bwStoredSpecies === proto.requireSpecies ||
        state.vesselA.ionSpecies === proto.requireSpecies;
      const metPreservation = state.preservation.bwBottled && state.preservation.vinolokSealed;
      const metCwDisposal = !cwProduced || state.preservation.cwBuried;

      let score = 0;
      if (metCharge) score += 35;
      else if (bwUcL < 0) score += Math.min(30, Math.round((Math.abs(bwUcL) / Math.max(0.01, Math.abs(proto.targetUcPerL))) * 30));
      if (metSpecies) score += 15;
      if (metPreservation) score += 20;
      if (state.preservation.dropperFilled || state.preservation.sprayFilled) score += 5;
      if (metCwDisposal) score += 15;
      if (state.safety.shocks === 0 && state.safety.arcs === 0 && state.safety.cwExposures === 0 && state.safety.backwashEvents === 0) {
        score += 10;
      }
      score = Math.max(
        0,
        Math.min(100, Math.round(score * (state.vesselA.purity / 100) + (100 - state.vesselA.purity) * 0.2))
      );
      const letter =
        score >= 92 ? 'S — Archwizard' : score >= 80 ? 'A — Adept Wizard' : score >= 65 ? 'B — Apprentice' : 'C — Needs Practice';

      state.grade = {
        score,
        letter,
        metCharge,
        metSpecies,
        metPreservation,
        metCwDisposal,
        bwUcL,
        species:
          state.preservation.bwStoredSpecies !== 'neutral'
            ? state.preservation.bwStoredSpecies
            : state.vesselA.ionSpecies,
        purity: Math.round(state.vesselA.purity),
        shelfLifeMonths: state.preservation.bwShelfLifeMonths,
        shocks: state.safety.shocks,
        arcs: state.safety.arcs,
        cwExposures: state.safety.cwExposures,
        backwashEvents: state.safety.backwashEvents,
      };

      if (metCharge && metSpecies && metPreservation && metCwDisposal) {
        state.phase = 'win';
        if (!state.completedProtocols.includes(state.protocol)) {
          state.completedProtocols.push(state.protocol);
        }
        logEvent(state, 'success', `LESSON MASTERED! Rank: ${letter} (${score}/100).`);
      } else {
        const missing: string[] = [];
        if (!metCharge) missing.push(`reach ${proto.targetUcPerL} µC/L`);
        if (!metSpecies) missing.push(`produce ${proto.requireSpecies}`);
        if (!metPreservation) missing.push('bottle BW & seal Vinolok cork');
        if (!metCwDisposal) missing.push('seal & bury Cursed Water');
        logEvent(state, 'warn', `Audit (${score}/100): Still needed — ${missing.join(', ')}.`);
      }
      break;
    }
  }

  return state;
}

export function isGameOver(state: WorldState) {
  if (state.phase === 'win') return { over: true, winners: ['player'], reason: 'protocol_mastered' };
  if (state.phase === 'loss') return { over: true, winners: [], reason: 'vitality_depleted' };
  return { over: false, winners: [], reason: null };
}

export function viewFor(state: WorldState): LabView {
  return {
    tick: state.tick,
    phase: state.phase,
    protocol: state.protocol,
    protocolInfo: PROTOCOLS[state.protocol],
    mode: state.mode,
    timeScale: state.timeScale,
    volts: getEffectiveVoltage(state),
    bwUcL: getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl),
    cwUcL: getUcPerLiter(state.vesselB.netChargeNc, state.vesselB.volumeMl),
    circuit: analyzeCircuit(state),
    environment: state.environment,
    power: state.power,
    vesselA: state.vesselA,
    vesselB: state.vesselB,
    benchTools: state.benchTools,
    wires: state.wires,
    positions: state.positions,
    cyclesCompleted: state.cyclesCompleted,
    chargeDurationSec: state.chargeDurationSec,
    measurement: state.measurement,
    preservation: state.preservation,
    safety: state.safety,
    grade: state.grade,
    completedProtocols: state.completedProtocols,
    logs: state.logs,
  };
}

export function summarize(state: WorldState) {
  return {
    tick: state.tick,
    phase: state.phase,
    protocol: state.protocol,
    volts: getEffectiveVoltage(state),
    bwUcL: Number(getUcPerLiter(state.vesselA.netChargeNc, state.vesselA.volumeMl).toFixed(3)),
    cwUcL: Number(getUcPerLiter(state.vesselB.netChargeNc, state.vesselB.volumeMl).toFixed(3)),
    species: state.vesselA.ionSpecies,
    purity: Math.round(state.vesselA.purity),
    vitality: state.safety.vitality,
    bwSealed: state.preservation.vinolokSealed,
    cwBuried: state.preservation.cwBuried,
    backwashEvents: state.safety.backwashEvents,
    grade: state.grade ? state.grade.score : null,
  };
}
