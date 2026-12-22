import assert from 'node:assert/strict';
import * as engine from '../src/core/engine.ts';
import {
  COMPARE_BASE_PRESETS,
  COMPARE_BATTLES,
  explainCompareDelta,
  extractCompareConfigFromWorld,
  getDiffKeys,
  runFullCompare,
} from '../src/core/compare.ts';
import { solveAxisymmetricPoisson } from '../src/core/poissonSolver.ts';
import type { LabAction, ProtocolId } from '../src/core/types.ts';

function run(actions: LabAction[], protocol: ProtocolId = 'classic_9v_bag') {
  let s = engine.setup({}, { protocol });
  for (const act of actions) {
    const chk = engine.validateAction(s, 'player', act);
    assert.equal(chk.ok, true, `Validation failed for ${JSON.stringify(act)}: ${chk.error}`);
    s = engine.applyAction(s, 'player', act, {});
  }
  return s;
}

console.log('=== Phase 1: Core Engine, 6 Lessons, Sandbox & 12 Hazard Invariants ===');

// 1. All 6 guided lessons pass cleanly via referenceRoute
for (const pid of [
  'classic_9v_bag',
  'new_9v_dual',
  'classic_zapper_glass',
  'hypercharge_zapper',
  'bdd_formate',
  'super_zapper',
] as ProtocolId[]) {
  const s = run(engine.referenceRoute(pid), pid);
  const sum = engine.summarize(s);
  assert.equal(sum.phase, 'win', `Lesson ${pid} failed to win: ${JSON.stringify(sum)}`);
  assert.equal(s.safety.shocks, 0, `Lesson ${pid} had shocks`);
  assert.equal(s.safety.arcs, 0, `Lesson ${pid} had arcs`);
  assert.equal(s.safety.backwashEvents, 0, `Lesson ${pid} had backwash`);
  assert.equal(s.preservation.vinolokSealed, true, `Lesson ${pid} not Vinolok sealed`);
  if (pid === 'bdd_formate') assert.equal(sum.species, 'HCOO-');
  if (pid === 'super_zapper') assert.ok(sum.bwUcL <= -14000, `Expected Shoppe grade, got ${sum.bwUcL}`);
  console.log(`[PASS] Lesson ${pid}:`, sum);
}

// 2. Empty-Bench Sandbox + auto 2-vessel detection + place_tool / remove_item
{
  let s = engine.setup({}, { protocol: 'sandbox' });
  let v = engine.viewFor(s);
  assert.equal(v.power.type, null);
  assert.equal(v.vesselA.type, null);
  assert.equal(v.vesselB.type, null);
  assert.equal(v.benchTools.meter, false);
  assert.equal(v.benchTools.ground, false);
  assert.equal(v.benchTools.preserve, false);
  assert.equal(engine.getGuidedStep(v).isSandbox, true);

  s = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'co2_distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'bdd' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'B' },
    { type: 'toggle_insulation', target: 'B' },
    { type: 'fill_water', target: 'B', water: 'tap' },
    { type: 'set_electrode', target: 'B', electrode: 'copper' },
    { type: 'auto_wire_recommended' },
    { type: 'set_time_scale', scale: 60 },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 30 }, (): LabAction => ({ type: 'tick', dt: 0.25 })),
  ], 'sandbox');
  v = engine.viewFor(s);
  assert.equal(v.circuit.hyperReady, true);
  assert.ok(v.bwUcL < -500 && v.cwUcL > 500);
  assert.equal(v.vesselA.ionSpecies, 'HCOO-');

  // Test 2 MΩ Zapper Backwash when turning OFF while dipped!
  const beforeBw = v.bwUcL;
  s = engine.applyAction(s, 'player', { type: 'toggle_power', on: false });
  v = engine.viewFor(s);
  assert.equal(v.safety.backwashEvents, 1, 'Expected 2 MΩ backwash event');
  assert.ok(Math.abs(v.bwUcL) < Math.abs(beforeBw) * 0.4, 'Expected heavy charge neutralization from 2 MΩ backwash');

  // Test remove_item & place_tool
  s = engine.applyAction(s, 'player', { type: 'remove_item', item: 'vesselB' });
  s = engine.applyAction(s, 'player', { type: 'place_tool', tool: 'meter', placed: true });
  v = engine.viewFor(s);
  assert.equal(v.vesselB.type, null);
  assert.equal(v.benchTools.meter, true);
  console.log('[PASS] Empty-Bench Sandbox + Auto 2-Vessel + 2 MΩ Zapper Backwash + Tool/Remove');
}

// 3. Blocking Diode (1N4148 chain) prevents 2 MΩ backwash
{
  let s = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'toggle_blocking_diode' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'platinum' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'B' },
    { type: 'toggle_insulation', target: 'B' },
    { type: 'fill_water', target: 'B', water: 'tap' },
    { type: 'set_electrode', target: 'B', electrode: 'copper' },
    { type: 'auto_wire_recommended' },
    { type: 'set_time_scale', scale: 60 },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 20 }, (): LabAction => ({ type: 'tick', dt: 0.25 })),
    { type: 'toggle_power', on: false },
  ], 'sandbox');
  assert.equal(s.safety.backwashEvents, 0, 'Blocking diode should prevent backwash');
  console.log('[PASS] 1N4148 Blocking Diode prevents 2 MΩ backwash');
}

// 4. All remaining failure & hazard invariants
{
  // Direct short circuit
  const sShort = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'connect_wire', from: 'pwr_neg', to: 'pwr_pos', color: 'red' },
    { type: 'toggle_power', on: true },
    { type: 'tick', dt: 0.05 },
  ], 'sandbox');
  assert.equal(sShort.safety.arcs, 1);
  assert.equal(sShort.power.isOn, false);

  // Dielectric breakdown (1500 V through 30 µm bag)
  const sBreak = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'platinum' },
    { type: 'auto_wire_recommended' },
    { type: 'toggle_power', on: true },
    { type: 'tick', dt: 0.05 },
  ], 'sandbox');
  assert.equal(sBreak.safety.arcs, 1);

  // Bare-hand HV shock
  const sShock = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'set_electrode', target: 'A', electrode: 'platinum' },
    { type: 'toggle_power', on: true },
    { type: 'toggle_dip_electrode', target: 'A' },
  ], 'sandbox');
  assert.equal(sShock.safety.shocks, 1);

  // Reversed polarity -> H+ Cursed Water in Vessel A & SIGNED negative −mV pulse on 1 µF meter (#74/#547)
  const sRev = run([
    { type: 'set_power', power: 'battery_9v' },
    { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'spoon' },
    { type: 'place_tool', tool: 'meter', placed: true },
    { type: 'place_tool', tool: 'ground', placed: true },
    { type: 'connect_wire', from: 'pwr_pos', to: 'elec_a', color: 'red' },
    { type: 'connect_wire', from: 'pwr_neg', to: 'foil_a', color: 'black' },
    { type: 'connect_wire', from: 'foil_a', to: 'meter_in', color: 'green' },
    { type: 'connect_wire', from: 'meter_in', to: 'ground', color: 'green' },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 25 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
    { type: 'toggle_dip_electrode', target: 'A', safe: true },
    { type: 'lift_vessel' },
  ], 'sandbox');
  assert.equal(sRev.vesselA.ionSpecies, 'H+');
  assert.ok(sRev.vesselA.netChargeNc > 15);
  assert.equal(sRev.measurement.meterMode, 'lift_pulse');
  assert.ok(sRev.measurement.lastDischargeMv < -15, `Expected negative −mV pulse for Cursed Water, got ${sRev.measurement.lastDischargeMv}`);

  // 1 µF Foil-Cup Charge Meter on 2-Vessel Hypercharge (Vessel A = +V -> BW−, Vessel B = −V -> CW+)
  const sCup = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'platinum' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'B' },
    { type: 'toggle_insulation', target: 'B' },
    { type: 'fill_water', target: 'B', water: 'tap' },
    { type: 'set_electrode', target: 'B', electrode: 'copper' },
    { type: 'auto_wire_recommended' },
    { type: 'toggle_gloves' },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 40 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
    { type: 'toggle_dip_electrode', target: 'A' },
    { type: 'toggle_dip_electrode', target: 'B' },
    { type: 'toggle_power', on: false },
    { type: 'measure_charge_cup', target: 'A' },
  ], 'sandbox');
  assert.equal(sCup.benchTools.meter, true);
  assert.equal(sCup.measurement.meterMode, 'faraday_cup');
  assert.equal(sCup.measurement.coulombTestResult?.polarity, 'negative');
  assert.ok((sCup.measurement.coulombTestResult?.voltageMv ?? 0) > 1000, 'Expected > +1V (+1 µC) on 1 µF meter for Vessel A');
  const sCupB = engine.applyAction(sCup, 'player', { type: 'measure_charge_cup', target: 'B' });
  assert.equal(sCupB.measurement.coulombTestResult?.polarity, 'positive');
  assert.ok((sCupB.measurement.coulombTestResult?.voltageMv ?? 0) < -1000, 'Expected < -1V (-1 µC) on 1 µF meter for Vessel B (CW+)');

  // PCB Diode verification wrong vs right
  let sD = run([{ type: 'set_power', power: 'zapper' }], 'classic_zapper_glass');
  sD = engine.applyAction(sD, 'player', { type: 'verify_diode_polarity', side: 'stripe', polarity: 'neg' });
  assert.equal(sD.power.polarityVerified, false);
  sD = engine.applyAction(sD, 'player', { type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' });
  assert.equal(sD.power.polarityVerified, true);

  // Humid bare foil loses ~85% vs dry
  const sHumid = run([
    { type: 'toggle_humidity' },
    { type: 'set_power', power: 'battery_9v' },
    { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'spoon' },
    { type: 'auto_wire_recommended' },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 30 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
  ], 'sandbox');
  assert.ok(Math.abs(sHumid.vesselA.boundChargeNc) < 4, `Expected ~85% humid leak (<4 nC), got ${sHumid.vesselA.boundChargeNc}`);

  // CO2 + Platinum stays OH- (only BDD makes HCOO-)
  const sPt = run([
    { type: 'set_power', power: 'battery_9v' },
    { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'co2_distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'platinum' },
    { type: 'auto_wire_recommended' },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 25 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
    { type: 'toggle_dip_electrode', target: 'A', safe: true },
    { type: 'lift_vessel' },
  ], 'sandbox');
  assert.equal(sPt.vesselA.ionSpecies, 'OH-');

  // Audit Fix 1: Wrong power in Lesson 6 prompts swap (no soft-lock!)
  const sWrongPwr = run([{ type: 'set_power', power: 'battery_9v' }], 'super_zapper');
  const stepWrongPwr = engine.getGuidedStep(engine.viewFor(sWrongPwr));
  assert.equal(stepWrongPwr.shelfHighlight, 'power:super_zapper');

  // Audit Fix 2: Withdrawing Electrode B mid-charge in Lesson 4 prompts re-dip
  let sMid = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'platinum' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'B' },
    { type: 'toggle_insulation', target: 'B' },
    { type: 'fill_water', target: 'B', water: 'tap' },
    { type: 'set_electrode', target: 'B', electrode: 'copper' },
    { type: 'auto_wire_recommended' },
    { type: 'toggle_gloves' },
    { type: 'toggle_power', on: true },
    { type: 'toggle_dip_electrode', target: 'B' },
  ], 'hypercharge_zapper');
  const stepDipB = engine.getGuidedStep(engine.viewFor(sMid));
  assert.equal(stepDipB.assistAction?.type, 'toggle_dip_electrode');

  // Audit Fix 3: Plastic bag in HV Lesson 3 warns & prompts Thin Beaker swap
  const sBagHv = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' },
    { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
  ], 'classic_zapper_glass');
  const stepBagHv = engine.getGuidedStep(engine.viewFor(sBagHv));
  assert.equal(stepBagHv.shelfHighlight, 'vesselA:thin_beaker');

  // Edit controls: remove_electrode, swap_electrodes, empty_water, set_volume, HV rim flashover
  let sEdit = run([
    { type: 'set_power', power: 'super_zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'set_volume', target: 'A', volumeMl: 600 },
    { type: 'set_electrode', target: 'A', electrode: 'copper' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'set_electrode', target: 'B', electrode: 'bdd' },
    { type: 'swap_electrodes' },
  ], 'sandbox');
  assert.equal(sEdit.vesselA.volumeMl, 600);
  assert.equal(sEdit.vesselA.electrode, 'bdd');
  assert.equal(sEdit.vesselB.electrode, 'copper');
  sEdit = engine.applyAction(sEdit, 'player', { type: 'remove_electrode', target: 'B' });
  assert.equal(sEdit.vesselB.electrode, null);
  sEdit = engine.applyAction(sEdit, 'player', { type: 'fill_water', target: 'A', water: 'distilled' });
  sEdit = engine.applyAction(sEdit, 'player', { type: 'empty_water', target: 'A' });
  assert.equal(sEdit.vesselA.waterType, null);

  // Foil height >= 78% at 12kV triggers HV Rim Flashover arc!
  const sRim = run([
    { type: 'set_power', power: 'super_zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'set_foil_height', target: 'A', heightPct: 84 },
    { type: 'fill_water', target: 'A', water: 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: 'bdd' },
    { type: 'toggle_power', on: true },
    { type: 'tick', dt: 0.05 },
  ], 'sandbox');
  assert.equal(sRim.safety.arcs, 1);
  assert.equal(sRim.power.isOn, false);

  // Strict monotonic guided step progression + mandatory 1 µF multimeter step in all 2-vessel lessons!
  for (const pid of [
    'classic_9v_bag',
    'new_9v_dual',
    'classic_zapper_glass',
    'hypercharge_zapper',
    'bdd_formate',
    'super_zapper',
  ] as ProtocolId[]) {
    let st = engine.setup({}, { protocol: pid });
    let lastStep = 0;
    let sawMeasureStep = false;
    for (let guard = 0; guard < 120; guard++) {
      const v = engine.viewFor(st);
      const step = engine.getGuidedStep(v);
      assert.ok(
        step.stepNum >= lastStep,
        `Step jumped backwards in ${pid}: ${lastStep} -> ${step.stepNum} (${step.title})`
      );
      lastStep = step.stepNum;
      if (step.assistAction?.type === 'measure_charge_cup') sawMeasureStep = true;
      if (step.complete) {
        st = engine.applyAction(st, 'player', { type: 'finish_session' });
        break;
      }
      if (step.assistAction) {
        st = engine.applyAction(st, 'player', step.assistAction);
      } else if (step.shelfHighlight) {
        const [cat, val] = step.shelfHighlight.split(':');
        if (cat === 'power') st = engine.applyAction(st, 'player', { type: 'set_power', power: val as any });
        else if (cat === 'vesselA') st = engine.applyAction(st, 'player', { type: 'set_vessel', target: 'A', vessel: val as any });
        else if (cat === 'vesselB') st = engine.applyAction(st, 'player', { type: 'set_vessel', target: 'B', vessel: val as any });
        else if (cat === 'prep' && val === 'foilA') st = engine.applyAction(st, 'player', { type: 'toggle_foil', target: 'A' });
        else if (cat === 'prep' && val === 'foilB') st = engine.applyAction(st, 'player', { type: 'toggle_foil', target: 'B' });
        else if (cat === 'prep' && val === 'sleeveA') st = engine.applyAction(st, 'player', { type: 'toggle_insulation', target: 'A' });
        else if (cat === 'prep' && val === 'sleeveB') st = engine.applyAction(st, 'player', { type: 'toggle_insulation', target: 'B' });
        else if (cat === 'waterA') st = engine.applyAction(st, 'player', { type: 'fill_water', target: 'A', water: val as any });
        else if (cat === 'waterB') st = engine.applyAction(st, 'player', { type: 'fill_water', target: 'B', water: val as any });
        else if (cat === 'elecA') st = engine.applyAction(st, 'player', { type: 'set_electrode', target: 'A', electrode: val as any });
        else if (cat === 'elecB') st = engine.applyAction(st, 'player', { type: 'set_electrode', target: 'B', electrode: val as any });
      } else if (step.guideWire) {
        st = engine.applyAction(st, 'player', {
          type: 'connect_wire',
          from: step.guideWire.from,
          to: step.guideWire.to,
          color: step.guideWire.color,
        });
      } else {
        st = engine.applyAction(st, 'player', { type: 'set_time_scale', scale: 60 });
        if (!st.power.isOn) st = engine.applyAction(st, 'player', { type: 'toggle_power', on: true });
      }
      // Advance physics ticks whenever power is ON
      if (st.power.isOn) {
        for (let t = 0; t < 35; t++) st = engine.applyAction(st, 'player', { type: 'tick', dt: 0.1 });
      }
    }
    assert.equal(st.phase, 'win', `Guided coach playthrough failed to win ${pid}`);
    if (st.mode === 'hypercharge') {
      assert.equal(sawMeasureStep, true, `2-vessel lesson ${pid} missed the 1 µF Multimeter step!`);
    }
  }

  // Symmetric 2-Vessel Hypercharging in Sandbox (Vessel A = CW +, Vessel B = BW −) produces ZERO polarity warnings!
  const sSym = run([
    { type: 'set_power', power: 'zapper' },
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: 'tap' },
    { type: 'set_electrode', target: 'A', electrode: 'copper' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'B' },
    { type: 'toggle_insulation', target: 'B' },
    { type: 'fill_water', target: 'B', water: 'co2_distilled' },
    { type: 'set_electrode', target: 'B', electrode: 'bdd' },
    { type: 'connect_wire', from: 'pwr_pos', to: 'elec_a', color: 'red' },
    { type: 'connect_wire', from: 'pwr_neg', to: 'foil_a', color: 'black' },
    { type: 'connect_wire', from: 'pwr_neg', to: 'elec_b', color: 'black' },
    { type: 'connect_wire', from: 'pwr_pos', to: 'foil_b', color: 'red' },
    { type: 'toggle_gloves' },
    { type: 'set_time_scale', scale: 60 },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 20 }, (): LabAction => ({ type: 'tick', dt: 0.25 })),
  ], 'sandbox');
  const vSym = engine.viewFor(sSym);
  const symDiag = engine.getGuidedStep(vSym);
  assert.equal(vSym.circuit.hyperReady, true);
  assert.equal(symDiag.warnings?.length ?? 0, 0, `Expected 0 warnings for symmetric hypercharging, got: ${JSON.stringify(symDiag.warnings)}`);
  assert.equal(vSym.vesselA.ionSpecies, 'H+');
  assert.equal(vSym.vesselB.ionSpecies, 'HCOO-');

  // A/B Compare Lab Engine Tests (v3.2.0)
  {
    const base = COMPARE_BASE_PRESETS.hyper_oh.config;

    // 1. Smaller CW beaker (150 mL vs 350 mL) reduces series capacitance C_eff and lowers Rig B charge
    const cwBattle = runFullCompare(base, { ...base, volumeB: 150 }, 180);
    assert.deepEqual(getDiffKeys(base, { ...base, volumeB: 150 }), ['volumeB']);
    const qA1 = Math.abs(engine.viewFor(cwBattle.runnerA.world).bwUcL);
    const qB1 = Math.abs(engine.viewFor(cwBattle.runnerB.world).bwUcL);
    assert.ok(qA1 > qB1, `Expected 350mL CW beaker (${qA1}) > 150mL CW beaker (${qB1})`);
    assert.equal(explainCompareDelta(cwBattle.runnerA, cwBattle.runnerB).winner, 'A');

    // 2. Plastic bag on CW side at 1.5 kV trips dielectric breakdown safely on Rig B
    const bagBattle = runFullCompare(base, { ...base, vesselB: 'plastic_bag' }, 60);
    assert.equal(bagBattle.runnerA.hazardNote, null);
    assert.ok(bagBattle.runnerB.hazardNote?.includes('DIELECTRIC BREAKDOWN'));
    assert.equal(explainCompareDelta(bagBattle.runnerA, bagBattle.runnerB).winner, 'A');

    // 3. Dry sleeved beats Humid bare foil decisively
    const humBattle = runFullCompare(base, { ...base, humidity: 'humid', sleevedA: false, sleevedB: false }, 180);
    const qDry = Math.abs(engine.viewFor(humBattle.runnerA.world).bwUcL);
    const qHum = Math.abs(engine.viewFor(humBattle.runnerB.world).bwUcL);
    assert.ok(qDry > qHum * 3, `Expected dry (${qDry}) > 3x humid bare (${qHum})`);

    // 4. All curated battles execute cleanly without exceptions
    for (const battle of COMPARE_BATTLES) {
      const res = runFullCompare(battle.rigA, battle.rigB, 60);
      assert.ok(res.runnerA.samples.length >= 2);
      assert.ok(res.runnerB.samples.length >= 2);
      const exp = explainCompareDelta(res.runnerA, res.runnerB);
      assert.ok(exp.headline.length > 0 && exp.reasons.length > 0);
    }

    // 5. Extract current bench round-trip
    const extracted = extractCompareConfigFromWorld(sSym);
    assert.equal(extracted.mode, 'hypercharge');
    assert.equal(extracted.power, 'zapper');
  }

  // 2D Axisymmetric Poisson Electrostatic Field Solver Tests
  {
    const sThin = solveAxisymmetricPoisson({
      vessel: 'thin_beaker',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 20000,
      topology: 'dual',
      humidity: 'dry',
    });
    const sThick = solveAxisymmetricPoisson({
      vessel: 'thick_glass',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 20000,
      topology: 'dual',
      humidity: 'dry',
    });
    const sFlash = solveAxisymmetricPoisson({
      vessel: 'thin_beaker',
      volumeMl: 350,
      foilHeightPct: 90,
      sleeved: false,
      voltageV: 20000,
      topology: 'dual',
      humidity: 'dry',
    });
    const sBagHv = solveAxisymmetricPoisson({
      vessel: 'plastic_bag',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 1500,
      topology: 'dual',
      humidity: 'dry',
    });

    // Thin 1 mm borosilicate has ~2.8x higher capacitance than 3 mm thick glass
    assert.ok(sThin.capacitancePf > sThick.capacitancePf * 2.5, `Expected thin (${sThin.capacitancePf}pF) > 2.5x thick (${sThick.capacitancePf}pF)`);
    assert.equal(sThin.rimCoronaRisk, 'safe');
    assert.equal(sThin.wallBreakdown, false);
    // 90% bare foil at 20 kV triggers real rim flashover (> 3.0 kV/mm)
    assert.equal(sFlash.rimCoronaRisk, 'flashover');
    assert.ok(sFlash.peakAirFieldKvMm > 3.0);
    // 30 µm LDPE plastic bag breaks down at 1.5 kV
    assert.equal(sBagHv.wallBreakdown, true);
    assert.ok(sBagHv.wallFieldKvMm > sBagHv.wallBreakdownLimitKvMm);

    // Regression test for wizard.talk #762 Post #16 (12 kV Thick 600 mL Bare Humid):
    // Risk severity must be strictly non-decreasing as foil wraps higher (40%..95%) — never
    // flashing over at 50% only to relax to corona at 80%!
    const riskRank = { safe: 0, corona: 1, flashover: 2 } as const;
    for (const cfg of [
      { vessel: 'thick_glass' as const, volumeMl: 600, sleeved: false, voltageV: 12000, topology: 'dual' as const, humidity: 'humid' as const },
      { vessel: 'thin_beaker' as const, volumeMl: 350, sleeved: false, voltageV: 20000, topology: 'dual' as const, humidity: 'dry' as const },
      { vessel: 'thin_beaker' as const, volumeMl: 350, sleeved: true, voltageV: 20000, topology: 'dual' as const, humidity: 'dry' as const },
    ]) {
      let prevRank = 0;
      for (let f = 40; f <= 95; f += 5) {
        const sol = solveAxisymmetricPoisson({ ...cfg, foilHeightPct: f });
        const curRank = riskRank[sol.rimCoronaRisk];
        assert.ok(
          curRank >= prevRank,
          `Non-monotonic rim risk at foil=${f}% (${sol.rimCoronaRisk}) after rank ${prevRank} for ${JSON.stringify(cfg)}`
        );
        prevRank = curRank;
      }
    }
    // Specifically verify 50% foil on 12 kV Thick 600 mL Bare Humid is NOT flashover (~97 mm creepage)
    const sPost16Low = solveAxisymmetricPoisson({
      vessel: 'thick_glass', volumeMl: 600, foilHeightPct: 50,
      sleeved: false, voltageV: 12000, topology: 'dual', humidity: 'humid',
    });
    assert.equal(sPost16Low.rimCoronaRisk, 'safe');
  }

  // Potions / Other Liquids Physics Tests (#355, #363, #71, #487, #209)
  {
    // 1. Raw Milk buffer: 9V barely moves the needle vs 1.5 kV Zapper
    const milkBattle = runFullCompare(
      { ...COMPARE_BASE_PRESETS.starter_9v_dual.config, waterA: 'raw_milk', electrodeA: 'platinum' },
      { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'raw_milk', electrodeA: 'platinum' },
      180
    );
    const qMilk9v = Math.abs(engine.viewFor(milkBattle.runnerA.world).bwUcL);
    const qMilkHv = Math.abs(engine.viewFor(milkBattle.runnerB.world).bwUcL);
    assert.ok(qMilkHv > qMilk9v * 20, `Expected 1.5kV raw milk (${qMilkHv}) >> 9V raw milk (${qMilk9v})`);

    // 2. Orange Juice (pH 3.5) rapidly leaches steel spoon vs Platinum
    const ojBattle = runFullCompare(
      { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'orange_juice', electrodeA: 'spoon' },
      { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'orange_juice', electrodeA: 'platinum' },
      180
    );
    assert.ok(
      ojBattle.runnerB.world.vesselA.purity > ojBattle.runnerA.world.vesselA.purity + 15,
      `Expected Platinum OJ purity (${ojBattle.runnerB.world.vesselA.purity}) >> Steel Spoon (${ojBattle.runnerA.world.vesselA.purity})`
    );

    // 3. Hot Tea steam rim: folded dry sleeve massively beats bare foil!
    const teaBattle = runFullCompare(
      { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'tea', sleevedA: false },
      { ...COMPARE_BASE_PRESETS.hyper_oh.config, waterA: 'tea', sleevedA: true },
      180
    );
    const qTeaBare = Math.abs(engine.viewFor(teaBattle.runnerA.world).bwUcL);
    const qTeaSleeved = Math.abs(engine.viewFor(teaBattle.runnerB.world).bwUcL);
    assert.ok(qTeaSleeved > qTeaBare * 3, `Expected sleeved Hot Tea (${qTeaSleeved}) > 3x bare (${qTeaBare})`);

    // 4. Potion-Aware Diagnostic Taste Check verdicts
    const tMilk9v = engine.applyAction(milkBattle.runnerA.world, 'player', { type: 'run_oj_test' }, {});
    assert.ok(tMilk9v.measurement.ojTestResult?.verdict.includes('FLAT / UNCHANGED'), `Expected flat 9V milk verdict, got: ${tMilk9v.measurement.ojTestResult?.verdict}`);

    const tOjSpoon = engine.applyAction(ojBattle.runnerA.world, 'player', { type: 'run_oj_test' }, {});
    assert.ok(tOjSpoon.measurement.ojTestResult?.verdict.includes('METALLIC OFF-TASTE'), `Expected metallic spoon OJ verdict, got: ${tOjSpoon.measurement.ojTestResult?.verdict}`);

    const tOjPt = engine.applyAction(ojBattle.runnerB.world, 'player', { type: 'run_oj_test' }, {});
    assert.ok(tOjPt.measurement.ojTestResult?.verdict.includes('MANGO / PEACH SHIFT'), `Expected clean mango OJ verdict, got: ${tOjPt.measurement.ojTestResult?.verdict}`);

    const tMilkHv = engine.applyAction(milkBattle.runnerB.world, 'player', { type: 'run_oj_test' }, {});
    assert.ok(tMilkHv.measurement.ojTestResult?.verdict.includes('SMOOTH & CREAMY SHIFT'), `Expected smooth raw milk verdict, got: ${tMilkHv.measurement.ojTestResult?.verdict}`);
  }

  console.log('[PASS] All 12 failure & hazard invariants + 5 audit fixes + symmetric hypercharging + monotonic 6-lesson guided coach + A/B Compare + 2D Poisson E-Field Solver + Potions verified!');
}

console.log('ALL PHASE 1 TESTS PASSED.');
