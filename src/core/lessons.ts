import { hasWireBetween } from './circuit.ts';
import type { GuidedStep, LabAction, LabView, ProtocolId, SocketId } from './types.ts';

/**
 * Clean stage-to-step-number table so EVERY lesson advances strictly monotonically
 * from STEP 1 to STEP N with zero repeated or backwards-jumping step numbers.
 */
type LessonStage =
  | 'power'
  | 'flame_on'
  | 'polarity'
  | 'flame_off'
  | 'overclock'
  | 'vesselA'
  | 'foilA'
  | 'sleeveA'
  | 'waterA'
  | 'elecA'
  | 'vesselB'
  | 'wire_neg'
  | 'wire_pos'
  | 'wire_meter'
  | 'wire_hyper'
  | 'gloves'
  | 'charge'
  | 'harvest'
  | 'measure_cup'
  | 'bottle_bw'
  | 'bury_cw';

const LESSON_STAGES: Record<Exclude<ProtocolId, 'sandbox'>, LessonStage[]> = {
  classic_9v_bag: [
    'power',
    'vesselA',
    'foilA',
    'sleeveA',
    'waterA',
    'elecA',
    'wire_neg',
    'wire_pos',
    'wire_meter',
    'charge',
    'harvest',
    'bottle_bw',
  ],
  new_9v_dual: [
    'power',
    'vesselA',
    'foilA',
    'sleeveA',
    'waterA',
    'elecA',
    'vesselB',
    'wire_hyper',
    'charge',
    'harvest',
    'measure_cup',
    'bottle_bw',
    'bury_cw',
  ],
  classic_zapper_glass: [
    'power',
    'polarity',
    'vesselA',
    'foilA',
    'sleeveA',
    'waterA',
    'elecA',
    'wire_neg',
    'wire_pos',
    'wire_meter',
    'gloves',
    'charge',
    'harvest',
    'bottle_bw',
  ],
  hypercharge_zapper: [
    'power',
    'polarity',
    'vesselA',
    'foilA',
    'sleeveA',
    'waterA',
    'elecA',
    'vesselB',
    'wire_hyper',
    'gloves',
    'charge',
    'harvest',
    'measure_cup',
    'bottle_bw',
    'bury_cw',
  ],
  bdd_formate: [
    'power',
    'polarity',
    'vesselA',
    'foilA',
    'sleeveA',
    'waterA',
    'elecA',
    'vesselB',
    'wire_hyper',
    'gloves',
    'charge',
    'harvest',
    'measure_cup',
    'bottle_bw',
    'bury_cw',
  ],
  super_zapper: [
    'power',
    'flame_on',
    'polarity',
    'flame_off',
    'overclock',
    'vesselA',
    'foilA',
    'sleeveA',
    'waterA',
    'elecA',
    'vesselB',
    'wire_hyper',
    'gloves',
    'charge',
    'harvest',
    'measure_cup',
    'bottle_bw',
    'bury_cw',
  ],
};

function stepNums(protocol: Exclude<ProtocolId, 'sandbox'>, stage: LessonStage): { stepNum: number; totalSteps: number } {
  const list = LESSON_STAGES[protocol];
  const idx = list.indexOf(stage);
  return { stepNum: idx >= 0 ? idx + 1 : list.length, totalSteps: list.length };
}

/**
 * 6-Lesson wizard.talk Guided Coach & Unguided Empty-Bench Sandbox Diagnostics.
 * Grounded in wizard.talk + pinned rabbithole.pdf (@NgoloTesla):
 *  - Plain-English beginner teaching across all 6 methods
 *  - Integrated 1 µF Film-Cap Multimeter measurement in EVERY lesson
 *  - Universal Golden Rule (#562): WITHDRAW ELECTRODES BEFORE TURNING POWER OFF
 */
export function getGuidedStep(view: LabView): GuidedStep {
  const proto = view.protocolInfo;
  const hasEdge = (a: SocketId, b: SocketId) => hasWireBetween(view.wires, a, b);

  // ── FREE WORKBENCH SANDBOX (100% unguided, honest live diagnostics!) ──
  if (view.protocol === 'sandbox') {
    const warnings: string[] = [];
    const symmetricHyper = view.circuit.hyperReady && view.circuit.elecAPol === 1 && view.circuit.elecBPol === -1;
    if (view.circuit.directShort) {
      warnings.push('SHORT CIRCUIT: Power (−) and (+) are wired directly together!');
    }
    if (view.volts >= 1500 && (view.vesselA.type === 'plastic_bag' || view.vesselB.type === 'plastic_bag')) {
      warnings.push(`DIELECTRIC RISK: ${view.volts.toLocaleString()} V will punch through a 30 µm plastic bag! Use Thin Borosilicate Glass.`);
    }
    if (view.volts >= 1500 && view.power.leadSpacing === 'tight') {
      warnings.push('HV ARC RISK: Cables are too close for high voltage — switch to Wide Spacing or spread items apart.');
    }
    if (
      view.environment.humidity === 'humid' &&
      ((view.vesselA.foilWrapped && !view.vesselA.plasticInsulated) ||
        (view.vesselB.type && view.vesselB.foilWrapped && !view.vesselB.plasticInsulated))
    ) {
      warnings.push('HUMID MOISTURE BRIDGE: Bare foil in 74% RH leaks ~85% of charge! Add Plastic Wrap or switch to Dry air.');
    }
    if (view.circuit.directGroundLoop) {
      warnings.push('GROUND-LOOP LEAK: Foil is wired directly to Earth Ground during 2-vessel mode — unclip the direct earth wire (or measure with 1 µF cap afterward).');
    }
    const maxSafeFoil = view.volts >= 12000 ? 78 : view.volts >= 1500 ? 85 : 96;
    if (
      (view.vesselA.foilWrapped && view.vesselA.foilHeightPct >= maxSafeFoil) ||
      (view.vesselB.foilWrapped && view.vesselB.foilHeightPct >= maxSafeFoil)
    ) {
      warnings.push(`HV RIM FLASHOVER RISK: Foil height is ≥ ${maxSafeFoil}% at ${view.volts.toLocaleString()} V — lower Foil Height below ${maxSafeFoil}% to leave a safe dry glass rim!`);
    }
    if (view.volts >= 1500 && view.power.isOn && !view.environment.glovesOn) {
      warnings.push('HV SAFETY: Put on Class-0 Gloves (and keep one hand behind your back) before touching live HV electrodes.');
    }
    const bwVessel = symmetricHyper ? view.vesselB : view.vesselA;
    if (bwVessel.waterType === 'co2_distilled' && bwVessel.electrode && bwVessel.electrode !== 'bdd') {
      warnings.push('TIP (#149): CO₂ water needs a Boron-Doped Diamond (BDD) wafer to synthesize HCOO⁻ Formate (otherwise stays OH⁻).');
    }
    if (!symmetricHyper && view.vesselA.waterType === 'tap' && !view.circuit.polarityInvertedOnA) {
      warnings.push('PURITY TIP (#400): Tap water lowers Vessel A purity (fluoride risk) — use Distilled or CO₂ Distilled for Blessed Water.');
    }

    const emptyBench =
      !view.power.type &&
      !view.vesselA.type &&
      !view.vesselB.type &&
      !view.benchTools.meter &&
      !view.benchTools.ground &&
      !view.benchTools.preserve;
    const twoVessel = view.vesselB.type !== null;

    let title = emptyBench ? 'Empty Workbench — Build Freely' : 'Free Workbench Sandbox';
    let instruction = emptyBench
      ? 'Drag or click items from the Supply Shelf, or pick a 1-Click Rig below (Classic Grounded, Hypercharge OH⁻, or Hypercharge HCOO⁻) to jump right in!'
      : twoVessel
      ? 'Two vessels placed! Cross-wire (− → one Elec + opposite Foil; + → other Elec + opposite Foil). Remember: withdraw BOTH electrodes BEFORE turning power OFF (#562)!'
      : 'Single-vessel bench! Place a 2nd vessel anytime for 2-vessel Hypercharging, or wire & lift Vessel A through the 1 µF Meter to Earth Ground.';

    if (warnings.length > 0) {
      title = '⚠ Setup Issue Detected';
      instruction = warnings[0];
    } else if (view.power.isOn && view.circuit.hyperReady) {
      const negUc = symmetricHyper ? view.cwUcL : view.bwUcL;
      const posUc = symmetricHyper ? view.bwUcL : view.cwUcL;
      title = `⚡ Hypercharging (${negUc.toFixed(1)} µC/L)`;
      instruction = symmetricHyper
        ? `Symmetric 2-Vessel Hypercharging active! Vessel A = Cursed (+${Math.abs(posUc).toFixed(1)} µC/L), Vessel B = Blessed (${negUc.toFixed(1)} µC/L). Golden Rule: withdraw BOTH electrodes BEFORE power OFF (#562)!`
        : `Simultaneously charging Blessed (${negUc.toFixed(1)} µC/L) in Vessel A and Cursed (+${Math.abs(posUc).toFixed(1)} µC/L) in Vessel B. Golden Rule: withdraw BOTH electrodes BEFORE power OFF (#562)!`;
    } else if (view.power.isOn && view.circuit.classicReady) {
      const makingCw = view.circuit.polarityInvertedOnA;
      title = makingCw
        ? `⚡ Charging Positive (+) Cursed Water (${Math.abs(view.vesselA.boundChargeNc).toFixed(1)} nC)`
        : `⚡ Capacitor Loading (${view.vesselA.boundChargeNc.toFixed(1)} nC bound)`;
      instruction = makingCw
        ? 'Red (+) is on Electrode A — intentionally generating Positive (+) Cursed Water in Vessel A! Withdraw Electrode A FIRST, then Lift Vessel A (or add a 2nd vessel to Hypercharge both).'
        : 'Bound charge is held across the dielectric! Withdraw Electrode A FIRST, then Lift Vessel A off the foil to trap net charge & pulse the 1 µF Meter.';
    } else if (Math.abs(view.vesselA.netChargeNc) > 0.5 || Math.abs(view.vesselB.netChargeNc) > 0.5) {
      title = symmetricHyper
        ? `✓ Symmetric Hypercharge Ready (V-B: ${view.vesselB.ionSpecies})`
        : view.vesselA.netChargeNc > 0.5
        ? `✓ Vessel A Charged (Cursed + · H⁺)`
        : `✓ Vessel A Charged (${view.vesselA.ionSpecies})`;
      instruction = `Vessel A: ${view.vesselA.netChargeNc.toFixed(1)} nC (${view.bwUcL.toFixed(2)} µC/L)${twoVessel ? ` · Vessel B: ${view.vesselB.netChargeNc.toFixed(1)} nC (${view.cwUcL.toFixed(2)} µC/L)` : ''}. Measure with the 1 µF Meter or bottle!`;
    }

    return {
      isSandbox: true,
      stepNum: 0,
      totalSteps: 0,
      title,
      instruction,
      why:
        warnings.length > 1
          ? warnings.slice(1).join(' · ')
          : `Detected: ${twoVessel ? '2-Vessel Setup' : view.vesselA.type ? '1-Vessel Setup' : 'Empty Bench'} · Bound: ${view.vesselA.boundChargeNc.toFixed(1)} nC · Net: ${view.vesselA.netChargeNc.toFixed(1)} nC.`,
      warnings,
    };
  }

  // ── GUIDED 6-LESSON ACADEMY (First-Class Beginner Teacher) ──
  const pid = proto.id as Exclude<ProtocolId, 'sandbox'>;
  const at = (stage: LessonStage) => stepNums(pid, stage);
  const totalSteps = LESSON_STAGES[pid].length;

  // Top-priority Safety/Wiring Error Interceptors in Guided Lessons
  if (view.circuit.directShort) {
    return {
      ...at('wire_neg'),
      title: '⚠ Fix Direct Short Circuit!',
      instruction: 'Negative (−) and Positive (+) leads are wired directly together! Click "Remove Wires" in ⚡ Wire & Charge (or click Assist).',
      why: 'A direct short trips power immediately and can damage your battery or zapper.',
      recommendedTab: 'operate',
      assistAction: { type: 'clear_wires' },
    };
  }
  if (view.circuit.polarityInvertedOnA) {
    return {
      ...at('wire_neg'),
      title: '⚠ Reversed Polarity on Vessel A!',
      instruction: 'Red (+) is connected to Vessel A electrode — that makes POSITIVE Cursed Water! Clear wires and connect Black (−) to Elec A.',
      why: 'Black (−) ALWAYS goes into Vessel A water (Blessed Water −) and Red (+) ALWAYS goes to Foil A.',
      recommendedTab: 'operate',
      assistAction: { type: 'clear_wires' },
    };
  }
  const guidedMaxFoil = view.volts >= 12000 ? 78 : view.volts >= 1500 ? 85 : 96;
  if (view.vesselA.foilWrapped && view.vesselA.foilHeightPct >= guidedMaxFoil) {
    return {
      ...at('foilA'),
      title: '⚠ Lower Foil A Height (HV Rim Flashover Risk!)',
      instruction: `Click Vessel A and slide Foil Height below ${guidedMaxFoil}% so the upper glass rim stays dry and clear.`,
      why: `At ${view.volts.toLocaleString()} V, wrapping foil too close to the beaker lip lets high voltage flash over the glass rim!`,
      targetObject: 'vesselA',
      assistAction: { type: 'set_foil_height', target: 'A', heightPct: 65 },
    };
  }
  if (view.vesselB.foilWrapped && view.vesselB.foilHeightPct >= guidedMaxFoil) {
    return {
      ...at('vesselB'),
      title: '⚠ Lower Foil B Height (HV Rim Flashover Risk!)',
      instruction: `Click Vessel B and slide Foil Height below ${guidedMaxFoil}% to leave a tall dry glass rim.`,
      why: `At ${view.volts.toLocaleString()} V, foil near the top lip causes flashover arcs across the glass!`,
      targetObject: 'vesselB',
      assistAction: { type: 'set_foil_height', target: 'B', heightPct: 65 },
    };
  }

  // Step 1: Place Correct Power Source (with friendly lesson welcome!)
  if (view.power.type !== proto.recommendedPower) {
    const pName =
      proto.recommendedPower === 'battery_9v'
        ? '9V Battery'
        : proto.recommendedPower === 'super_zapper'
        ? 'Super-Zapper'
        : 'Zapper';
    const welcomeWhy: Record<Exclude<ProtocolId, 'sandbox'>, string> = {
      classic_9v_bag:
        'Welcome! Your safest first experiment: a household 9V battery cannot shock you and traps ~20 nC of extra electrons in water — verified live on a 1 µF multimeter (#74).',
      new_9v_dual:
        'The modern 2-Vessel New Method (#558): stacking 4× 9V batteries (36 V) charges Blessed Water (−) in Vessel A and paired Cursed Water (+) in Vessel B continuously — no lifting or earth ground needed!',
      classic_zapper_glass:
        'Time to step up safely to High Voltage (1,500 V)! A modded mosquito zapper multiplies charge ~20× over 9V — we will verify polarity first and use 1 mm borosilicate glass.',
      hypercharge_zapper:
        'Weekly Wizard #6 breakthrough (#555): combine a 1,500 V Zapper with two cross-wired borosilicate beakers to reach −1,500 µC/L continuously (~2 trillion extra electrons per glass!).',
      bdd_formate:
        'Next Frontier (#149): use a 1,500 V 2-vessel setup with SodaStreamed CO₂ water + Boron-Doped Diamond (BDD) to create carbon-based HCOO⁻ Formate water.',
      super_zapper:
        'Master Class (#448): the 8× Cockcroft-Walton Super-Zapper outputs 12 kV (and 20 kV overclocked at 5 V) for Shoppe-grade −15,000 µC/L. We will check polarity live with a candle flame first!',
    };
    return {
      ...at('power'),
      title: view.power.type ? `Swap Power Source to ${pName}` : `Place the ${pName} on the Workbench`,
      instruction: `Drag "${pName}" from the Supply Shelf below (or click it) onto the left side of the mat.`,
      why: view.power.type
        ? `This lesson specifically teaches ${pName}. Switch power sources here (or pick Free Sandbox to mix any gear).`
        : welcomeWhy[pid],
      shelfHighlight: `power:${proto.recommendedPower}`,
      recommendedTab: 'build',
      targetZone: 'power',
    };
  }

  // HV Polarity Verification (PCB Diode Stripe for Zapper OR LIVE 2-Lead Candle Flame for Super-Zapper!)
  if (proto.requirePolarityCheck && !view.power.polarityVerified) {
    const isZapper = view.power.type === 'zapper';
    if (!isZapper && !view.power.isOn) {
      return {
        ...at('flame_on'),
        title: 'Turn Super-Zapper ON Briefly for the Flame Test',
        instruction: 'Click the glowing "⚡ Turn Power ON" button (bottom-right, or press Spacebar) to energize the Super-Zapper for a quick polarity check.',
        why: 'When OFF, the leads have 0 V and cannot move a candle flame. You must energize the HV supply briefly to see which wire is (−) Blessed and which is (+) Cursed (#661).',
        targetObject: 'power',
        assistAction: { type: 'toggle_power', on: true },
      };
    }
    return {
      ...at('polarity'),
      title: isZapper
        ? 'Check Polarity First: Zapper PCB Diode Stripe'
        : 'Verify Polarity LIVE with the Candle Flame Test',
      instruction: isZapper
        ? 'Click "🔍 Inspect Zapper PCB Diode" below — find the silver stripe ("line") on the black diode to identify (+) Cursed vs (−) Blessed.'
        : 'With HV LIVE, open "🔬 Test & Polarity" → click "🕯 Flame Test (−) Lead" (or click Power → Flame −). Watch the flame bend TOWARD (−) and AWAY from (+)!',
      why: 'CRITICAL RULE (#47/#661): Never guess wire colors on HV supplies! Reversing (−) and (+) accidentally turns your drinking water into harmful Positive Cursed Water.',
      targetObject: 'power',
      recommendedTab: isZapper ? undefined : 'tests',
      openDiodeModal: isZapper,
      assistAction: isZapper
        ? { type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' }
        : { type: 'run_flame_test', target: 'pwr_neg' },
    };
  }

  // Real-world HV Safety: Switch Super-Zapper OFF after LIVE Flame Test before placing glassware & clipping wires!
  if (view.power.isOn && view.wires.length === 0 && !view.vesselA.type) {
    return {
      ...at('flame_off'),
      title: 'Polarity Confirmed! Switch Power OFF Before Setup',
      instruction: 'Click the glowing "⚡ Turn Power OFF" button (bottom-right, or press Spacebar) to de-energize the Super-Zapper before setting up beakers and wires.',
      why: 'Never assemble vessels or clip alligator leads while a 12–20 kV supply is live! Always label your (−) Black and (+) Red leads with power OFF.',
      targetObject: 'power',
      assistAction: { type: 'toggle_power', on: false },
    };
  }

  // Lesson 6 Overclock to 20 kV (5 V Input)
  if (proto.id === 'super_zapper' && !view.power.overclock) {
    return {
      ...at('overclock'),
      title: 'Overclock Super-Zapper to 20 kV (5 V Input)',
      instruction: 'Click the Super-Zapper on the bench → "⚡ Overclock 20kV" (or open the glowing "⚡ Wire & Charge" tab below).',
      why: 'Feeding 5 V instead of 3.7 V boosts the 8× multiplier from 12 kV to 20 kV for Shoppe-grade −15,000 µC/L (#448). Never exceed 5 V or you will burn out the module!',
      targetObject: 'power',
      recommendedTab: 'operate',
      assistAction: { type: 'toggle_overclock' },
    };
  }

  // Vessel A Setup
  const vesselAUnsafeHv = view.volts >= 1500 && view.vesselA.type === 'plastic_bag';
  if (!view.vesselA.type || vesselAUnsafeHv) {
    const vName =
      proto.recommendedVessel === 'plastic_bag' ? 'Plastic Bag' : 'Thin Beaker';
    return {
      ...at('vesselA'),
      title: vesselAUnsafeHv
        ? '⚠ Swap Plastic Bag for Thin Borosilicate Beaker!'
        : `Place Vessel A (${proto.recommendedVessel === 'plastic_bag' ? '30 µm Plastic Bag' : '1 mm Borosilicate Beaker'})`,
      instruction: `Drag "${vName}" from Supply Shelf (or click it) onto the center of the mat. Vessel A always holds your Blessed Water (−).`,
      why:
        proto.recommendedVessel === 'plastic_bag'
          ? 'At safe low voltage (9–36 V), a thin 30 µm food-safe freezer bag gives huge capacitance so your water holds strong negative charge.'
          : 'High voltage (1.5–20 kV) punches straight through thin plastic bags! A 1 mm Borosilicate 3.3 glass beaker insulates safely while staying thin enough for strong charging.',
      shelfHighlight: `vesselA:${proto.recommendedVessel}`,
      recommendedTab: 'build',
      targetZone: 'vesselA',
    };
  }

  if (!view.vesselA.foilWrapped) {
    return {
      ...at('foilA'),
      title: 'Wrap Aluminum Foil Snugly Around Vessel A',
      instruction: 'Drag "Alu Foil" onto Vessel A (or click Vessel A → + Wrap Foil).',
      why: 'The water inside + foil outside act like a giant water capacitor. Wrap the lower ~65–80% snugly with a crinkled clip tab — ALWAYS leave the upper rim bare and dry so voltage cannot arc over the top!',
      shelfHighlight: 'prep:foilA',
      recommendedTab: 'build',
      targetObject: 'vesselA',
    };
  }

  if (!view.vesselA.plasticInsulated) {
    return {
      ...at('sleeveA'),
      title: 'Insulate Foil A with a Dry Plastic Wrap Sleeve',
      instruction: 'Drag "Plastic Wrap" onto Vessel A (or click Vessel A → + Add Sleeve).',
      why: 'Bag-Fold Method (rabbithole.pdf/#400): in real life, slip your beaker into a dry plastic bag, wrap foil outside, then fold the top of the bag down over the foil. This blocks damp air from shorting the outer (+) foil to the inner (−) water!',
      shelfHighlight: 'prep:sleeveA',
      recommendedTab: 'build',
      targetObject: 'vesselA',
    };
  }

  if (!view.vesselA.waterType || (proto.requireSpecies === 'HCOO-' && view.vesselA.waterType !== 'co2_distilled')) {
    const wName = proto.recommendedWater === 'co2_distilled' ? 'CO₂ Water' : 'Distilled';
    return {
      ...at('waterA'),
      title: `Pour ${proto.recommendedWater === 'co2_distilled' ? 'CO₂ Distilled Water' : 'Distilled Water'} into Vessel A`,
      instruction: `Drag "${wName}" onto Vessel A (or click Vessel A → ${proto.recommendedWater === 'co2_distilled' ? 'CO₂ H₂O' : 'Distilled'}).`,
      why:
        proto.recommendedWater === 'co2_distilled'
          ? 'Carbonated (SodaStreamed) distilled water supplies pure dissolved CO₂ so the Boron-Doped Diamond wafer can synthesize HCOO⁻ Formate instead of plain OH⁻ (#149).'
          : 'Always use pure Distilled Water for Blessed Water (#400) — tap water contains fluoride and stray minerals that lower purity and can carry unwanted ions.',
      shelfHighlight: `waterA:${proto.recommendedWater}`,
      recommendedTab: 'build',
      targetObject: 'vesselA',
    };
  }

  if (!view.vesselA.electrode || (proto.requireSpecies === 'HCOO-' && view.vesselA.electrode !== 'bdd')) {
    const eName =
      proto.recommendedElectrode === 'bdd'
        ? 'Boron Diamond'
        : proto.recommendedElectrode === 'platinum'
        ? 'Platinum'
        : 'Spoon';
    return {
      ...at('elecA'),
      title: `Mount ${eName} Electrode on Vessel A (2 mm Shallow Tip)`,
      instruction: `Drag "${eName}" onto Vessel A so ONLY the very tip (~2 mm) touches the water surface.`,
      why:
        proto.recommendedElectrode === 'bdd'
          ? 'Only a Si-substrate Boron-Doped Diamond (BDD) wafer efficiently turns CO₂ + electrons into HCOO⁻ Formate with zero metal leaching (Platinum produces almost zero HCOO⁻, #149).'
          : proto.recommendedElectrode === 'platinum'
          ? 'At high voltage, cheap metals oxidize and leach into your drinking water. 99.95% pure Platinum stays completely inert; a shallow 2 mm dip minimizes wet-droplet charge loss on withdrawal (#49).'
          : 'A clean stainless steel spoon works great for safe 9V starter experiments. Keep only the tip dipped (~2 mm) so lifting it out loses almost zero charge (#49).',
      shelfHighlight: `elecA:${proto.recommendedElectrode}`,
      recommendedTab: 'build',
      targetObject: 'vesselA',
    };
  }

  // Vessel B Setup (All 2-Vessel Lessons: 2, 4, 5, 6)
  if (view.mode === 'hypercharge') {
    const vBRec = proto.recommendedVessel;
    const eBRec = proto.id === 'new_9v_dual' ? 'spoon' : 'copper';
    const vesselBUnsafeHv = view.volts >= 1500 && view.vesselB.type === 'plastic_bag';
    if (
      !view.vesselB.type ||
      vesselBUnsafeHv ||
      !view.vesselB.foilWrapped ||
      !view.vesselB.plasticInsulated ||
      !view.vesselB.waterType ||
      !view.vesselB.electrode
    ) {
      const m = !view.vesselB.type || vesselBUnsafeHv
        ? {
            t: vesselBUnsafeHv
              ? '⚠ Swap Vessel B Bag for Thin Beaker!'
              : 'Build Vessel B (Part 1/5): Place Counter Vessel',
            i: `Drag "${vBRec === 'plastic_bag' ? 'Plastic Bag' : 'Thin Beaker'}" onto the right side of the mat for Vessel B.`,
            why: 'Where do the extra electrons for Vessel A come from? Vessel B! We pull electrons OUT of Vessel B (creating paired Positive Cursed Water +) and pump them INTO Vessel A (Negative Blessed Water −).',
            hl: `vesselB:${vBRec}`,
          }
        : !view.vesselB.foilWrapped
        ? {
            t: 'Build Vessel B (Part 2/5): Wrap Foil Around Vessel B',
            i: 'Drag "Alu Foil" onto Vessel B (or click Vessel B → + Wrap Foil).',
            why: 'Just like Vessel A, Vessel B needs a snug outer aluminum foil plate (~65% height) to form the second half of the cross-wired capacitor pair.',
            hl: 'prep:foilB',
          }
        : !view.vesselB.plasticInsulated
        ? {
            t: 'Build Vessel B (Part 3/5): Add Dry Plastic Wrap Sleeve',
            i: 'Drag "Plastic Wrap" onto Vessel B (or click Vessel B → + Add Sleeve).',
            why: 'Protects Foil B against humid surface leakage so both vessels hold maximum charge.',
            hl: 'prep:sleeveB',
          }
        : !view.vesselB.waterType
        ? {
            t: 'Build Vessel B (Part 4/5): Fill with Tap Water',
            i: 'Drag "Tap Water" onto Vessel B (or click Vessel B → Tap H₂O).',
            why: 'Smart tip (#707): since you NEVER drink Vessel B (it becomes Cursed Water +), cheap Tap Water saves your distilled water! Always use fresh tap water for every new batch.',
            hl: 'waterB:tap',
          }
        : {
            t: `Build Vessel B (Part 5/5): Mount ${eBRec === 'spoon' ? 'Spoon' : 'Copper Wire'}`,
            i: `Drag "${eBRec === 'spoon' ? 'Spoon' : 'Copper'}" onto Vessel B.`,
            why: 'Since Vessel B is your sacrificial counter-vessel (buried afterward), an inexpensive copper wire or spoon works perfectly as its positive electrode.',
            hl: `elecB:${eBRec}`,
          };
      return {
        ...at('vesselB'),
        title: m.t,
        instruction: m.i,
        why: m.why,
        shelfHighlight: m.hl,
        recommendedTab: 'build',
        targetObject: 'vesselB',
      };
    }
  }

  // Wiring Steps
  if (view.mode === 'classic') {
    if (!hasEdge('pwr_neg', 'elec_a')) {
      return {
        ...at('wire_neg'),
        title: 'Wire 1/3 — Clip BLACK (−): Power (−) → Electrode A',
        instruction: 'Drag (or click) from the glowing Cyan (−) pin on your power source to the Elec A pin above Vessel A.',
        why: 'Standard wizard.talk color code (#47): BLACK is always Negative (−), pumping free electrons INTO your water to make Blessed Water.',
        guideWire: { from: 'pwr_neg', to: 'elec_a', color: 'black' },
      };
    }
    if (!hasEdge('pwr_pos', 'foil_a')) {
      return {
        ...at('wire_pos'),
        title: 'Wire 2/3 — Clip RED (+): Power (+) → Foil A',
        instruction: 'Drag (or click) from the Red (+) pin on your power source to the golden Foil A tab.',
        why: 'RED is Positive (+). Putting positive charge on the outer foil pulls and locks negative electrons tightly inside the water across the glass/bag wall.',
        guideWire: { from: 'pwr_pos', to: 'foil_a', color: 'red' },
      };
    }
    if (!hasEdge('foil_a', 'meter_in') || !hasEdge('meter_in', 'ground')) {
      const firstLeg = !hasEdge('foil_a', 'meter_in');
      return {
        ...at('wire_meter'),
        title: firstLeg
          ? 'Wire 3/3 — Hook Up Your 1 µF Multimeter (Foil A → Meter)'
          : 'Wire 3/3 — Complete Earth Ground (1 µF Meter → Earth Soil ⏚)',
        instruction: firstLeg
          ? 'Drag (or click) from Foil A to the green 1µF pin on the Multimeter.'
          : 'Now drag (or click) from the 1µF Meter pin to the Earth Ground (⏚) rod in the potted plant.',
        why: 'HOW TO MEASURE CHARGE (#74/#547): Put a 1 µF non-polarized film capacitor in series between Foil A and Earth Ground, with your multimeter set to DC mV across the capacitor legs. By Q = C × V, 1 mV = 1 nC (1 V = 1 µC)! Ignore amber stray voltage while charging — read the green +mV pulse when you lift!',
        guideWire: firstLeg
          ? { from: 'foil_a', to: 'meter_in', color: 'green' }
          : { from: 'meter_in', to: 'ground', color: 'green' },
      };
    }
  } else {
    const hyperWires = [
      {
        from: 'pwr_neg' as SocketId,
        to: 'elec_a' as SocketId,
        color: 'black' as const,
        title: 'Cross-Wire 1/4: BLACK (−) → Electrode A',
        instruction: 'Drag or click from Power (−) to Elec A (left vessel). Or open ⚡ Wire & Charge → Auto-Clip.',
        why: 'Pumps extra electrons INTO Vessel A to create Negative (−) Blessed Water.',
      },
      {
        from: 'pwr_pos' as SocketId,
        to: 'foil_a' as SocketId,
        color: 'red' as const,
        title: 'Cross-Wire 2/4: RED (+) → Foil A',
        instruction: 'Drag or click from Power (+) to Foil A (left vessel).',
        why: 'Builds positive attraction on Foil A to hold negative charge inside Vessel A.',
      },
      {
        from: 'pwr_pos' as SocketId,
        to: 'elec_b' as SocketId,
        color: 'red' as const,
        title: 'Cross-Wire 3/4: RED (+) → Electrode B',
        instruction: 'Drag or click from Power (+) to Elec B (right vessel).',
        why: 'Draws electrons OUT of Vessel B, turning Vessel B into paired Positive (+) Cursed Water.',
      },
      {
        from: 'pwr_neg' as SocketId,
        to: 'foil_b' as SocketId,
        color: 'black' as const,
        title: 'Cross-Wire 4/4: BLACK (−) → Foil B',
        instruction: 'Drag or click from Power (−) to Foil B (right vessel). Notice: NO earth ground wire needed!',
        why: 'Cross-wiring lets both vessels push-pull continuously with zero lifting! Keep HV cables spaced wide apart so they cannot arc.',
      },
    ];
    for (const hw of hyperWires) {
      if (!hasEdge(hw.from, hw.to)) {
        return {
          ...at('wire_hyper'),
          title: hw.title,
          instruction: hw.instruction,
          why: hw.why,
          guideWire: { from: hw.from, to: hw.to, color: hw.color },
        };
      }
    }
  }

  // HV Safety Gloves + One Hand Behind Back before energizing >= 1,500 V!
  if (view.volts >= 1500 && !view.environment.glovesOn && view.bwUcL > proto.targetUcPerL) {
    return {
      ...at('gloves'),
      title: 'Put ON Dry Class-0 HV Gloves Before Turning Power ON',
      instruction: 'Click the glowing "🧤 Gloves" button in the top bar before energizing high voltage.',
      why: 'HV Rule #1 (rabbithole.pdf): wear dry Class-0 gloves (or dry insulated handles) and ALWAYS keep one hand behind your back so high voltage can never cross your chest when you withdraw live electrodes!',
      assistAction: { type: 'toggle_gloves' },
    };
  }

  // Charging Phase
  if (view.bwUcL > proto.targetUcPerL) {
    if (view.mode === 'classic') {
      if (view.vesselA.lifted) {
        if (Math.abs(view.vesselA.foilResidualNc) > 1) {
          return {
            ...at('charge'),
            title: 'Ground Foil A to Reset the Plate',
            instruction: 'Click the Earth Ground Plant → "⏚ Ground Foil" before lowering Vessel A for Cycle #2.',
            why: 'Bleeding off any leftover positive foil charge resets the capacitor so your next lift cycle adds a full fresh dose of electrons.',
            targetObject: 'ground',
            recommendedTab: 'operate',
            assistAction: { type: 'ground_foil' },
          };
        }
        return {
          ...at('charge'),
          title: `Cycle #${view.cyclesCompleted} Locked In! Lower Vessel A for Cycle #${view.cyclesCompleted + 1}`,
          instruction: `Click "⬇ Lower Vessel" (bottom-right) to stack another lift cycle (${view.bwUcL.toFixed(2)} / ${proto.targetUcPerL} µC/L). Notice the green +mV reading on your 1 µF Meter!`,
          why: 'In 1-vessel Classic mode, each Withdraw → Lift → Lower cycle pumps another fresh batch of negative charge into the same glass (#74).',
          targetObject: 'vesselA',
          assistAction: { type: 'lower_vessel' },
        };
      }
      if (!view.vesselA.electrodeDipped && Math.abs(view.vesselA.boundChargeNc) < 1) {
        return {
          ...at('charge'),
          title: 'Dip Electrode A Tip (2 mm) Back Into Water',
          instruction: 'Click "⬇ Dip Elec" (bottom-right) so the tip touches the water for the next charge cycle.',
          why: 'The electrode only needs to kiss the water surface while the capacitor loads.',
          targetObject: 'elec_a',
          assistAction: { type: 'toggle_dip_electrode', target: 'A', safe: true },
        };
      }
      if (!view.power.isOn && Math.abs(view.vesselA.boundChargeNc) < 1) {
        return {
          ...at('charge'),
          title: 'Switch Power ON to Load the Water Capacitor',
          instruction: 'Click the glowing "⚡ Turn Power ON" button (bottom-right, or press Spacebar). Watch the Live Curve & amber stray voltage on the 1 µF Meter!',
          why: 'Electrons flow into Vessel A while equal positive charge gathers on Foil A. Notice the meter shows amber "Stray" voltage while dipped — ignore that until lift (#547)!',
          targetObject: 'power',
          assistAction: { type: 'toggle_power', on: true },
        };
      }
      if (view.vesselA.electrodeDipped && Math.abs(view.vesselA.boundChargeNc) >= 1) {
        return {
          ...at('charge'),
          title: 'GOLDEN RULE: Withdraw Electrode A FIRST!',
          instruction: 'Click the glowing "⬆ Withdraw Elec" button (bottom-right) BEFORE lifting Vessel A or turning power off!',
          why: 'Removing the electrode first breaks the wire path so your trapped electrons CANNOT rush back out into the battery/zapper (#74/#562).',
          targetObject: 'elec_a',
          assistAction: { type: 'toggle_dip_electrode', target: 'A', safe: true },
        };
      }
      return {
        ...at('charge'),
        title: 'Lift Vessel A UP Off the Foil & Read the 1 µF Meter!',
        instruction: 'Click the glowing "⬆ Lift Vessel" button (bottom-right) to pull Vessel A cleanly up out of Foil A.',
        why: 'Lifting separates water from foil, unlocking net negative charge AND sending a green +mV pulse through the 1 µF capacitor to Earth (1 mV = 1 nC locked in your water!).',
        targetObject: 'vesselA',
        assistAction: { type: 'lift_vessel' },
      };
    }

    // Two-Vessel Hypercharging
    if (!view.vesselA.electrodeDipped || !view.vesselB.electrodeDipped) {
      const t: 'A' | 'B' = !view.vesselA.electrodeDipped ? 'A' : 'B';
      return {
        ...at('charge'),
        title: `Dip Electrode ${t} Into Water to Resume Charging`,
        instruction: `Click the glowing "⬇ Dip Elec ${t}" button (bottom-right) so both electrodes touch the water while hypercharging.`,
        why: 'Both Vessel A and Vessel B electrodes must stay dipped (~2 mm) for the cross-wired pump to transfer electrons between vessels.',
        targetObject: t === 'A' ? 'elec_a' : 'elec_b',
        assistAction: { type: 'toggle_dip_electrode', target: t, safe: true },
      };
    }
    if (!view.power.isOn) {
      return {
        ...at('charge'),
        title: 'Turn Power ON to Start 2-Vessel Hypercharging!',
        instruction: 'Click the glowing "⚡ Turn Power ON" button (bottom-right, or press Spacebar). Then click "⏩ 60× Fast" (bottom-right) to speed up charging!',
        why: `Both vessels charge continuously without lifting: Vessel A climbs toward ${proto.targetUcPerL} µC/L (Blessed −) while Vessel B builds equal Cursed Water (+). Tip (#756): avoid extreme 24–30h overcharging in real life.`,
        targetObject: 'power',
        assistAction: { type: 'toggle_power', on: true },
      };
    }
    return {
      ...at('charge'),
      title: `Hypercharging Live (${view.bwUcL.toFixed(1)} / ${proto.targetUcPerL} µC/L)`,
      instruction:
        view.timeScale === 60
          ? 'Charging at 60× speed! Watch the Live Charge Curve climb to target (or click Assist to jump ahead).'
          : 'Click the glowing "⏩ 60× Fast" button (bottom-right, next to Elec A/B) to speed up charging!',
      why: 'Keep power ON and both electrodes dipped until target charge is reached — do NOT turn power OFF early or the 2 MΩ zapper resistor will drain your water!',
      targetObject: 'vesselA',
      recommendedTab: view.timeScale === 60 ? undefined : 'operate',
    };
  }

  // ── HARVEST PHASE: UNIVERSAL GOLDEN RULE (#562) — WITHDRAW ELECTRODES BEFORE POWER OFF! ──
  if (view.vesselA.electrodeDipped || (view.mode === 'hypercharge' && view.vesselB.electrodeDipped)) {
    // Always ensure Class-0 gloves are ON before touching live HV electrodes so user never gets shocked!
    if (view.volts >= 1500 && view.power.isOn && !view.environment.glovesOn) {
      return {
        ...at('harvest'),
        title: 'Put ON Dry Class-0 Gloves Before Withdrawing Live Electrodes!',
        instruction: 'Click the glowing "🧤 Gloves" button in the top bar first — touching a live HV electrode bare-handed causes an electric shock!',
        why: 'HV Rule #1 (rabbithole.pdf): NEVER touch live high-voltage electrodes without dry Class-0 electrical gloves (and keep one hand behind your back).',
        assistAction: { type: 'toggle_gloves' },
      };
    }
    const t: 'A' | 'B' = view.vesselA.electrodeDipped ? 'A' : 'B';
    const hasB = view.vesselB.electrode !== null;
    const btnLabel = hasB ? `⬆ Withdraw Elec ${t}` : '⬆ Withdraw Elec';
    return {
      ...at('harvest'),
      title: `GOLDEN RULE: Withdraw Electrode ${t} BEFORE Turning Power OFF!`,
      instruction: `With Gloves ON and Power STILL ON, click the glowing "${btnLabel}" button (bottom-right) first!`,
      why: 'MOST IMPORTANT RULE (#562): Real zappers have an internal 2 MΩ bleeder resistor across their output. If you turn power OFF while electrodes are still wet, both vessels drain and neutralize each other instantly!',
      targetObject: t === 'A' ? 'elec_a' : 'elec_b',
      assistAction: { type: 'toggle_dip_electrode', target: t, safe: true },
    };
  }

  if (view.power.isOn) {
    const pulseNote =
      view.mode === 'classic' && Math.abs(view.measurement.lastDischargeMv) > 0.5
        ? ` Your 1 µF Meter recorded +${Math.abs(view.measurement.lastDischargeMv).toFixed(1)} mV (= −${Math.abs(view.measurement.lastDischargeMv).toFixed(1)} nC locked in Vessel A)!`
        : '';
    return {
      ...at('harvest'),
      title: 'Electrodes Clear! Now Turn Power OFF Safely',
      instruction: `Click the glowing "⚡ Turn Power OFF" button (bottom-right, or press Spacebar) to de-energize the workbench safely.${pulseNote}`,
      why: 'Because the electrodes are already out of the water, turning power OFF now causes zero backwash — all your trapped electrons stay locked inside!',
      targetObject: 'power',
      assistAction: { type: 'toggle_power', on: false },
    };
  }

  // ── EXPLICIT 1 µF MULTIMETER VERIFICATION STEP IN ALL 2-VESSEL LESSONS! ──
  if (
    view.mode === 'hypercharge' &&
    (!view.measurement.coulombTestResult || view.measurement.coulombTestResult.target !== 'A')
  ) {
    return {
      ...at('measure_cup'),
      title: 'Measure Your Charged Water with the 1 µF Multimeter',
      instruction: 'Open the glowing "🔬 Test & Polarity" tab below and click "📟 1µF Meter: Vessel A" to measure exact Coulombs and confirm Negative (−) polarity.',
      why: 'HOW TO MEASURE 2-VESSEL WATER (#74/#547): After power is OFF, place Vessel A into a foil cup wired through a 1 µF film capacitor to Earth (Red probe on foil side, Black on earth), short the cap legs to zero, then lift the beaker. 1 mV = 1 nC (1 V = 1 µC). A POSITIVE +mV/+V reading proves NEGATIVE (−) Blessed Water!',
      recommendedTab: 'tests',
      targetObject: 'vesselA',
      assistAction: { type: 'measure_charge_cup', target: 'A' },
    };
  }

  // Bottling & Preservation
  if (!view.preservation.bwBottled) {
    const measSummary = view.measurement.coulombTestResult
      ? ` Verified ${view.measurement.coulombTestResult.voltageMv >= 1000 ? `+${(view.measurement.coulombTestResult.voltageMv / 1000).toFixed(2)} V` : `+${view.measurement.coulombTestResult.voltageMv.toFixed(1)} mV`} on the 1 µF Meter!`
      : '';
    return {
      ...at('bottle_bw'),
      title: 'Pour Blessed Water Into the 350 mL Borosilicate Bottle',
      instruction: `Open the glowing "🍾 Bottle, Use & Bury CW" tab (or click the Bottling Tray) and click "1. Pour 350mL Glass".${measSummary}`,
      why: 'Pure borosilicate glass (poured via a borosilicate funnel) keeps your charged water pure without plastic leaching. Remember: topical / mist spray / warm bath is preferred over heavy drinking!',
      recommendedTab: 'preserve',
      targetObject: 'preserve',
      assistAction: { type: 'bottle_bw' },
    };
  }

  if (!view.preservation.vinolokSealed) {
    return {
      ...at('bottle_bw'),
      title: 'Seal Airtight with the Vinolok Glass Cork',
      instruction: 'In "🍾 Bottle, Use & Bury CW", click "2. Seal Vinolok Cork" to lock out neutralizing air ions.',
      why: 'An airtight Vinolok glass stopper blocks positive air ions so your Blessed Water keeps its charge for 6+ months (#21). Follow the Four Usage Principles: spread over time, spread over body, keep warm, comfy naps!',
      recommendedTab: 'preserve',
      targetObject: 'preserve',
      assistAction: { type: 'seal_vinolok' },
    };
  }

  // Ethical CW Containment & Deep Frost-Line Burial
  if ((proto.requireCwBurial || view.cwUcL > 0.5) && !view.preservation.cwBuried) {
    if (!view.environment.glovesOn) {
      return {
        ...at('bury_cw'),
        title: 'Put ON Dry Class-0 Gloves Before Handling Cursed Water (+)',
        instruction: 'Click the glowing "🧤 Gloves" button in the top bar before pouring Vessel B.',
        why: 'Never touch Positive (+) Cursed Water bare-handed — direct contact drains electrons and causes fatigue & nerve dullness (#486/#727).',
        targetObject: 'vesselB',
        assistAction: { type: 'toggle_gloves' },
      };
    }
    const cwStage = !view.preservation.cwBottled
      ? {
          t: 'Contain & Bury Cursed Water (+) — Step 1/4: Pour HDPE',
          i: 'In "🍾 Bottle, Use & Bury CW", click "1. Pour HDPE Bottle" to transfer Vessel B into thick frost-proof HDPE.',
          act: { type: 'bottle_cw' as const },
        }
      : !view.preservation.cwSiliconeOil
      ? {
          t: 'Contain & Bury Cursed Water (+) — Step 2/4: Float Silicone Oil',
          i: 'Click "2. Float Silicone Oil" to form an internal non-conductive cap barrier (#664).',
          act: { type: 'add_silicone_oil' as const },
        }
      : !view.preservation.cwTeflonSealed
      ? {
          t: 'Contain & Bury Cursed Water (+) — Step 3/4: Wrap Teflon Tape',
          i: 'Click "3. Teflon Tape" to hermetically wrap the HDPE cap threads.',
          act: { type: 'seal_cw_teflon' as const },
        }
      : {
          t: 'Contain & Bury Cursed Water (+) — Step 4/4: Bury Below Frost Line',
          i: 'Click "4. Bury Underground" to bury the sealed CW capsule deep below the frost line!',
          act: { type: 'bury_cw' as const },
        };
    return {
      ...at('bury_cw'),
      title: cwStage.t,
      instruction: cwStage.i,
      why: '"One must take the good with the bad" — never pour Cursed Water down drains or onto surface soil (#176/#486). Burying it sealed in HDPE below the frost line (~1.2 m) keeps it from freezing/cracking.',
      recommendedTab: 'preserve',
      targetObject: 'preserve',
      assistAction: cwStage.act,
    };
  }

  return {
    stepNum: totalSteps,
    totalSteps,
    title: 'Lesson Complete! Explore Tests or Finish & Grade',
    instruction: 'Try the 1 µF Meter on Vessel B (see negative −V!), Orange Juice, Spinjitzu, Cabbage, or 45° Laser tests, fill a 30 mL Pocket Dropper/Spray, or click "✨ Finish & Grade Session".',
    why: 'You completed the entire authentic wizard.talk workflow safely from start to finish — including polarity check, Golden Rule harvest, 1 µF charge verification, and ethical containment!',
    complete: true,
  };
}

/** Deterministic winning routes for automated testing of ALL 6 lessons. */
export function referenceRoute(protocol: ProtocolId): LabAction[] {
  if (protocol === 'classic_9v_bag') {
    return [
      { type: 'set_protocol', protocol: 'classic_9v_bag' },
      { type: 'set_power', power: 'battery_9v' },
      { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
      { type: 'toggle_foil', target: 'A' },
      { type: 'toggle_insulation', target: 'A' },
      { type: 'fill_water', target: 'A', water: 'distilled' },
      { type: 'set_electrode', target: 'A', electrode: 'spoon' },
      { type: 'auto_wire_recommended' },
      { type: 'toggle_power', on: true },
      ...Array.from({ length: 30 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
      { type: 'toggle_dip_electrode', target: 'A', safe: true },
      { type: 'lift_vessel' },
      { type: 'toggle_power', on: false },
      { type: 'bottle_bw' },
      { type: 'seal_vinolok' },
      { type: 'fill_dropper' },
      { type: 'finish_session' },
    ];
  }

  if (protocol === 'new_9v_dual') {
    return [
      { type: 'set_protocol', protocol: 'new_9v_dual' },
      { type: 'set_power', power: 'battery_9v' },
      { type: 'set_battery_count', count: 4 },
      { type: 'set_vessel', target: 'A', vessel: 'plastic_bag' },
      { type: 'toggle_foil', target: 'A' },
      { type: 'toggle_insulation', target: 'A' },
      { type: 'fill_water', target: 'A', water: 'distilled' },
      { type: 'set_electrode', target: 'A', electrode: 'spoon' },
      { type: 'set_vessel', target: 'B', vessel: 'plastic_bag' },
      { type: 'toggle_foil', target: 'B' },
      { type: 'toggle_insulation', target: 'B' },
      { type: 'fill_water', target: 'B', water: 'tap' },
      { type: 'set_electrode', target: 'B', electrode: 'spoon' },
      { type: 'auto_wire_recommended' },
      { type: 'set_time_scale', scale: 60 },
      { type: 'toggle_power', on: true },
      ...Array.from({ length: 12 }, (): LabAction => ({ type: 'tick', dt: 0.25 })),
      { type: 'toggle_dip_electrode', target: 'A', safe: true },
      { type: 'toggle_dip_electrode', target: 'B', safe: true },
      { type: 'toggle_power', on: false },
      { type: 'measure_charge_cup', target: 'A' },
      { type: 'toggle_gloves' },
      { type: 'bottle_bw' },
      { type: 'seal_vinolok' },
      { type: 'bottle_cw' },
      { type: 'add_silicone_oil' },
      { type: 'seal_cw_teflon' },
      { type: 'bury_cw' },
      { type: 'finish_session' },
    ];
  }

  if (protocol === 'classic_zapper_glass') {
    return [
      { type: 'set_protocol', protocol: 'classic_zapper_glass' },
      { type: 'set_power', power: 'zapper' },
      { type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' },
      { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
      { type: 'toggle_foil', target: 'A' },
      { type: 'toggle_insulation', target: 'A' },
      { type: 'fill_water', target: 'A', water: 'distilled' },
      { type: 'set_electrode', target: 'A', electrode: 'platinum' },
      { type: 'auto_wire_recommended' },
      { type: 'toggle_gloves' },
      // Cycle 1
      { type: 'toggle_power', on: true },
      ...Array.from({ length: 30 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
      { type: 'toggle_dip_electrode', target: 'A' },
      { type: 'lift_vessel' },
      // Cycle 2
      { type: 'lower_vessel' },
      { type: 'toggle_dip_electrode', target: 'A' },
      ...Array.from({ length: 30 }, (): LabAction => ({ type: 'tick', dt: 0.05 })),
      { type: 'toggle_dip_electrode', target: 'A' },
      { type: 'lift_vessel' },
      { type: 'toggle_power', on: false },
      { type: 'bottle_bw' },
      { type: 'seal_vinolok' },
      { type: 'finish_session' },
    ];
  }

  const isSuper = protocol === 'super_zapper';
  const isBdd = protocol === 'bdd_formate' || isSuper;
  return [
    { type: 'set_protocol', protocol },
    { type: 'set_power', power: isSuper ? 'super_zapper' : 'zapper' },
    ...(isSuper
      ? [
          { type: 'toggle_power' as const, on: true },
          { type: 'run_flame_test' as const, target: 'pwr_neg' as const },
          { type: 'toggle_power' as const, on: false },
          { type: 'toggle_overclock' as const },
        ]
      : [{ type: 'verify_diode_polarity' as const, side: 'stripe' as const, polarity: 'pos' as const }]),
    { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: isBdd ? 'co2_distilled' : 'distilled' },
    { type: 'set_electrode', target: 'A', electrode: isBdd ? 'bdd' : 'platinum' },
    { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
    { type: 'toggle_foil', target: 'B' },
    { type: 'toggle_insulation', target: 'B' },
    { type: 'fill_water', target: 'B', water: 'tap' },
    { type: 'set_electrode', target: 'B', electrode: 'copper' },
    { type: 'auto_wire_recommended' },
    { type: 'toggle_gloves' },
    { type: 'set_time_scale', scale: 60 },
    { type: 'toggle_power', on: true },
    ...Array.from({ length: 120 }, (): LabAction => ({ type: 'tick', dt: 0.25 })),
    // GOLDEN RULE: Withdraw BOTH electrodes BEFORE cutting power!
    { type: 'toggle_dip_electrode', target: 'A' },
    { type: 'toggle_dip_electrode', target: 'B' },
    { type: 'toggle_power', on: false },
    { type: 'measure_charge_cup', target: 'A' },
    { type: 'run_oj_test' },
    { type: 'run_refraction_test' },
    { type: 'bottle_bw' },
    { type: 'seal_vinolok' },
    { type: 'fill_dropper' },
    { type: 'bottle_cw' },
    { type: 'add_silicone_oil' },
    { type: 'seal_cw_teflon' },
    { type: 'bury_cw' },
    { type: 'finish_session' },
  ];
}
