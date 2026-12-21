/**
 * Water Wizard Simulator v3 — Clean-Room TypeScript Composition Root
 * Wires deterministic src/core/engine.ts, Photorealistic 2.5D StudioViewport,
 * Web Audio ambient soundscape & SFX, interactive Zapper PCB Diode Inspector,
 * Supply Shelf drag/click, Selection Bar, and OpenGame __omGame contract.
 */

import './styles.css';
import * as engine from './core/engine.ts';
import type { ItemKey, LabAction, ProtocolId, SocketId, WireColor, WorldState } from './core/types.ts';
import { StudioViewport } from './viewport/studioViewport.ts';
import { closeDiodeModal, formatCharge, openDiodeModal, openReportModal } from './ui/modals.ts';
import { getShoppeItem, renderShoppeModal, ShoppeBasket, syncShoppeBadge, type ShoppeKey } from './ui/shoppe.ts';
import { CompareLabController } from './ui/compareModal.ts';
import { EFieldLabController } from './ui/efieldModal.ts';
import { linkifyReferences } from './ui/references.ts';
import { initServiceWorkerUpdates } from './ui/pwaUpdate.ts';
import { LabAudio } from './audio.js';

const canvas = document.getElementById('arena') as HTMLCanvasElement;
const tooltip = document.getElementById('tooltip') as HTMLDivElement;
const dragGhost = document.getElementById('drag-ghost') as HTMLDivElement;
const selectionBar = document.getElementById('selection-bar') as HTMLDivElement;
const graphPanel = document.getElementById('graph-panel') as HTMLElement;
const graphCanvas = document.getElementById('graph-canvas') as HTMLCanvasElement;
const graphStats = document.getElementById('graph-stats') as HTMLElement;

const SANDBOX_STORAGE_KEY = 'wws_sandbox_preset_v3';

let state = engine.setup({}, { protocol: 'classic_9v_bag' });
let showLabels = true;
let lastHazardTick = -100;
let fpsFrames = 0;
let fpsLastTime = performance.now();
let currentFps = 60;
let lastSelectionHtml = '';
let lastExtraRowHtml = '';
let lastWiresHtml = '';
let customToastUntilMs = 0;
let undoStack: WorldState[] = [];
let graphHistory: Array<{ bw: number; cw: number; mv: number }> = [];
let lastGraphSampleMs = 0;

let shelfDrag: { spec: string; label: string; startX: number; startY: number; moved: boolean } | null = null;

const audio = new LabAudio();
const shoppeBasket = new ShoppeBasket();
const compareLab = new CompareLabController(document.getElementById('compare-modal')!, {
  getBenchState: () => state,
  onLoadWorldOnBench: (world, label) => {
    undoStack.push(structuredClone(state));
    state = engine.applyAction(state, 'player', { type: 'load_snapshot', snapshot: world }, {});
    viewport.selectedItem = null;
    selectionBar.hidden = true;
    lastSelectionHtml = '';
    graphHistory = [];
    audio.playClipSnap();
    switchBottomTab('operate');
    sampleGraph(true);
    syncUI();
    const toastEl = document.getElementById('live-toast')!;
    toastEl.innerHTML = `⚖️ Loaded <strong>${label}</strong> from A/B Compare Lab onto the main workbench — ready to energize!`;
    toastEl.className = 'live-toast success';
    toastEl.hidden = false;
    customToastUntilMs = performance.now() + 6500;
  },
  onSoundClick: () => audio.playClipSnap(),
});
const efieldLab = new EFieldLabController(document.getElementById('efield-modal')!, {
  getBenchState: () => state,
  onApplyToBench: (inp) => {
    undoStack.push(structuredClone(state));
    if (inp.vessel !== state.vesselA.type) {
      state = engine.applyAction(state, 'player', { type: 'set_vessel', target: 'A', vessel: inp.vessel }, {});
      state = engine.applyAction(state, 'player', { type: 'toggle_foil', target: 'A' }, {});
    } else if (!state.vesselA.foilWrapped) {
      state = engine.applyAction(state, 'player', { type: 'toggle_foil', target: 'A' }, {});
    }
    state = engine.applyAction(state, 'player', { type: 'set_volume', target: 'A', volumeMl: inp.volumeMl }, {});
    state = engine.applyAction(state, 'player', { type: 'set_foil_height', target: 'A', heightPct: inp.foilHeightPct }, {});
    if (state.vesselA.plasticInsulated !== inp.sleeved) {
      state = engine.applyAction(state, 'player', { type: 'toggle_insulation', target: 'A' }, {});
    }
    if (state.environment.humidity !== inp.humidity) {
      state = engine.applyAction(state, 'player', { type: 'toggle_humidity' }, {});
    }
    audio.playClipSnap();
    lastSelectionHtml = '';
    syncUI();
    const toastEl = document.getElementById('live-toast')!;
    toastEl.innerHTML = `🧲 Applied E-Field Lab geometry (<strong>${inp.volumeMl} mL</strong>, <strong>${inp.foilHeightPct}% foil</strong>, ${inp.sleeved ? 'sleeved' : 'bare'}, ${inp.humidity}) to Vessel A!`;
    toastEl.className = 'live-toast success';
    toastEl.hidden = false;
    customToastUntilMs = performance.now() + 6000;
  },
  onSoundClick: () => audio.playClipSnap(),
});

function openShoppeModal() {
  renderShoppeModal(shoppeBasket);
  document.getElementById('shoppe-modal')!.hidden = false;
}

function addToShoppeBasket(key: ShoppeKey, openAfter = false) {
  const item = getShoppeItem(key);
  const qty = shoppeBasket.add(key, 1);
  syncShoppeBadge(shoppeBasket);
  renderShoppeModal(shoppeBasket);
  audio.playClipSnap();
  const toastEl = document.getElementById('live-toast')!;
  toastEl.innerHTML = `🛒 Added <strong>${item.name}</strong> ($${item.price}) to Ngolo's Shoppe Basket (qty: ${qty}). <button class="toast-cta" data-shoppe-open="toast">Open Basket (${shoppeBasket.totalItems()}) →</button>`;
  toastEl.className = 'live-toast success';
  toastEl.hidden = false;
  customToastUntilMs = performance.now() + 7000;
  if (openAfter) openShoppeModal();
}
const unlockAudioOnce = () => {
  audio.ensure();
  window.removeEventListener('pointerdown', unlockAudioOnce);
  window.removeEventListener('keydown', unlockAudioOnce);
};
window.addEventListener('pointerdown', unlockAudioOnce);
window.addEventListener('keydown', unlockAudioOnce);

const viewport = new StudioViewport(canvas, {
  onSelect: (key) => renderSelectionBar(key),
  onAction: (act) => dispatch(act),
  onMove: (item, x, z) => {
    audio.playPlaceWood();
    dispatch({ type: 'move_item', item, x, z });
  },
  onWireConnect: (from: SocketId, to: SocketId, color: WireColor) => {
    dispatch({ type: 'connect_wire', from, to, color });
  },
  onDropShelfItem: handleShelfDrop,
  onPickup: () => audio.playPickup(),
  onHoverChange: (text) => {
    if (text && !shelfDrag) {
      tooltip.textContent = text;
      tooltip.hidden = false;
    } else {
      tooltip.hidden = true;
    }
  },
});

function recordUndo(action: LabAction) {
  if (action.type === 'tick' || action.type === 'load_snapshot') return;
  if (action.type === 'set_protocol' || action.type === 'reset') {
    undoStack = [];
    graphHistory = [];
    return;
  }
  undoStack.push(structuredClone(state));
  if (undoStack.length > 35) undoStack.shift();
}

function undoLastAction() {
  const prev = undoStack.pop();
  if (!prev) return;
  state = engine.applyAction(state, 'player', { type: 'load_snapshot', snapshot: prev }, {});
  lastSelectionHtml = '';
  syncUI();
}

function sampleGraph(force = false) {
  const now = performance.now();
  if (!force && now - lastGraphSampleMs < 140) return;
  lastGraphSampleMs = now;
  const v = engine.viewFor(state);
  graphHistory.push({ bw: Math.abs(v.bwUcL), cw: Math.abs(v.cwUcL), mv: v.measurement.meterMv });
  if (graphHistory.length > 140) graphHistory.shift();
  if (!graphPanel.hidden) drawGraph(v);
}

function drawGraph(v: ReturnType<typeof engine.viewFor>) {
  const gctx = graphCanvas.getContext('2d');
  if (!gctx) return;
  const w = graphCanvas.width;
  const h = graphCanvas.height;
  gctx.clearRect(0, 0, w, h);

  // Grid lines
  gctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  gctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = (h / 4) * i;
    gctx.beginPath();
    gctx.moveTo(0, y);
    gctx.lineTo(w, y);
    gctx.stroke();
  }

  if (graphHistory.length >= 2) {
    const maxQ = Math.max(0.1, ...graphHistory.map((p) => Math.max(p.bw, p.cw)));
    const maxMv = Math.max(5, ...graphHistory.map((p) => Math.abs(p.mv)));
    const plot = (vals: number[], maxVal: number, color: string, lineW = 2, dash: number[] = []) => {
      gctx.save();
      gctx.strokeStyle = color;
      gctx.lineWidth = lineW;
      gctx.setLineDash(dash);
      gctx.beginPath();
      vals.forEach((val, idx) => {
        const x = (idx / Math.max(1, vals.length - 1)) * (w - 8) + 4;
        const y = h - 8 - (Math.min(maxVal, Math.max(0, val)) / maxVal) * (h - 16);
        if (idx === 0) gctx.moveTo(x, y);
        else gctx.lineTo(x, y);
      });
      gctx.stroke();
      gctx.restore();
    };
    if (graphHistory.some((p) => Math.abs(p.mv) > 0.1)) {
      plot(graphHistory.map((p) => Math.abs(p.mv)), maxMv, '#ffde32', 1.4);
    }
    if (graphHistory.some((p) => p.cw > 0.01)) {
      plot(graphHistory.map((p) => p.cw), maxQ, '#ff4d6d', 2.0, [5, 4]);
    }
    plot(graphHistory.map((p) => p.bw), maxQ, v.vesselA.ionSpecies === 'HCOO-' ? '#10f5c4' : '#00d1ff', 2.5);
  }

  const eDrop = (Math.abs(v.bwUcL) * 1e-6 * 5e-5) / 1.602176634e-19;
  const dropStr =
    eDrop >= 1e9 ? `${(eDrop / 1e9).toFixed(1)}B` : eDrop >= 1e6 ? `${(eDrop / 1e6).toFixed(1)}M` : `${Math.round(eDrop / 1e3)}k`;
  const mv = v.measurement.meterMv;
  const mvSign = mv > 0.05 ? '+' : mv < -0.05 ? '−' : '';
  const mvStr = Math.abs(mv) >= 1000 ? `${mvSign}${(Math.abs(mv) / 1000).toFixed(1)} V` : `${mvSign}${Math.abs(mv).toFixed(1)} mV`;
  graphStats.innerHTML = `<span style="color:#00d1ff">BW: ${formatCharge(v.bwUcL)}</span> · <span style="color:#ff4d6d">CW: ${formatCharge(v.cwUcL)}</span><br><span style="color:#ffde32">1µF: ${mvStr}</span> · ~${dropStr} e⁻/drop (${v.vesselA.volumeMl}mL)`;
}

function dispatch(action: LabAction) {
  if (action.type !== 'tick') customToastUntilMs = 0;
  recordUndo(action);
  const prevPower = state.power.isOn;
  const prevLifted = state.vesselA.lifted;
  const prevVinolok = state.preservation.vinolokSealed;
  const prevBuried = state.preservation.cwBuried;
  const prevDipA = state.vesselA.electrodeDipped;
  const prevDipB = state.vesselB.electrodeDipped;
  const prevShocks = state.safety.shocks;

  state = engine.applyAction(state, 'player', action, {});

  if (action.type === 'connect_wire' || action.type === 'auto_wire_recommended') {
    audio.playClipSnap();
  } else if (action.type === 'set_vessel') {
    audio.playGlassClink();
  } else if (action.type === 'bottle_bw' && state.preservation.bwBottled) {
    viewport.triggerBwPour();
    audio.playWaterPour(state.vesselA.ionSpecies === 'HCOO-');
  } else if (action.type === 'bottle_cw' && state.preservation.cwBottled) {
    viewport.triggerCwPour();
    audio.playWaterPour(false);
  } else if (action.type === 'fill_spray' && state.preservation.sprayFilled) {
    viewport.triggerSprayPuff();
    audio.playWaterPour(true);
  } else if (
    action.type === 'set_power' ||
    action.type === 'toggle_foil' ||
    action.type === 'toggle_insulation' ||
    action.type === 'place_tool'
  ) {
    audio.playPlaceWood();
  } else if (action.type === 'fill_water') {
    audio.playWaterPour(action.water === 'co2_distilled');
  } else if (action.type === 'lift_vessel' && state.vesselA.lifted && !prevLifted) {
    audio.playLiftChime(state.vesselA.netChargeNc > 0);
  } else if (action.type === 'ground_foil') {
    audio.playMeterBeep();
  } else if (action.type === 'seal_vinolok' && state.preservation.vinolokSealed && !prevVinolok) {
    viewport.triggerCorkSeal();
    audio.playCorkPop();
  } else if (action.type === 'bury_cw' && state.preservation.cwBuried && !prevBuried) {
    audio.playBurialThud();
  } else if (action.type === 'run_spin_test') {
    viewport.triggerSpinAnim();
    audio.playWaterPour(false);
  } else if (action.type === 'run_refraction_test') {
    viewport.triggerLaserAnim();
    audio.playMeterBeep();
  } else if (action.type === 'measure_charge_cup') {
    audio.playMeterBeep();
  } else if (action.type === 'toggle_power' && state.power.isOn !== prevPower) {
    audio.playClipSnap();
  } else if (action.type === 'verify_diode_polarity' && state.power.polarityVerified) {
    audio.playMeterBeep();
    closeDiodeModal();
  }

  if (action.type === 'toggle_dip_electrode' && state.safety.shocks === prevShocks) {
    if (prevDipA && !state.vesselA.electrodeDipped) viewport.triggerSafeWithdraw('A');
    if (prevDipB && !state.vesselB.electrodeDipped) viewport.triggerSafeWithdraw('B');
  }

  if (state.safety.lastEventTick !== lastHazardTick && state.safety.lastEventTick >= 0) {
    lastHazardTick = state.safety.lastEventTick;
    if (state.safety.lastEvent === 'shock') {
      viewport.triggerShockFlash();
      audio.playArcZap();
    } else if (state.safety.lastEvent === 'arc') {
      viewport.triggerArcFlash();
      audio.playArcZap();
    } else if (state.safety.lastEvent === 'backwash') {
      viewport.triggerBackwash();
      audio.playBackwashDrain();
    }
  }

  if (action.type === 'finish_session' && state.grade) {
    const hasCw =
      state.mode === 'hypercharge' ||
      state.vesselB.type !== null ||
      Math.abs(state.vesselB.netChargeNc) > 0.5 ||
      state.preservation.cwBottled;
    openReportModal(state.grade, state.phase, hasCw);
  }

  sampleGraph(true);
  syncUI();
}

function handleShelfDrop(
  spec: string,
  dropPos: { x: number; z: number; nearVessel: 'A' | 'B' | null } | null
) {
  const [cat, val] = spec.split(':');
  const allowTwo = state.protocol === 'sandbox' || state.mode === 'hypercharge';
  const hasB = state.vesselB.type !== null;
  const selectedVessel: 'A' | 'B' | null =
    viewport.selectedItem === 'vesselB' && (hasB || allowTwo)
      ? 'B'
      : viewport.selectedItem === 'vesselA'
      ? 'A'
      : null;

  const needsPart = (vObj: typeof state.vesselA) => {
    if (!vObj.type) return false;
    if (cat === 'prep' && val === 'foil') return !vObj.foilWrapped;
    if (cat === 'prep' && val === 'sleeve') return !vObj.plasticInsulated;
    if (cat === 'water') return vObj.waterType === null;
    if (cat === 'elec') return vObj.electrode === null;
    return false;
  };
  let targetV: 'A' | 'B' = dropPos?.nearVessel || selectedVessel || 'A';
  if (!dropPos?.nearVessel && hasB) {
    const selObj = targetV === 'B' ? state.vesselB : state.vesselA;
    const othKey: 'A' | 'B' = targetV === 'B' ? 'A' : 'B';
    const othObj = othKey === 'B' ? state.vesselB : state.vesselA;
    if (!needsPart(selObj) && needsPart(othObj)) targetV = othKey;
  }

  if (cat === 'power') {
    dispatch({ type: 'set_power', power: val as any });
    if (dropPos) dispatch({ type: 'move_item', item: 'power', x: dropPos.x, z: dropPos.z });
    viewport.selectedItem = 'power';
  } else if (cat === 'vessel') {
    let vSlot: 'A' | 'B' = 'A';
    if (!state.vesselA.type) {
      vSlot = 'A';
    } else if (allowTwo) {
      if (dropPos?.nearVessel === 'A') vSlot = 'A';
      else if (dropPos?.nearVessel === 'B' || selectedVessel === 'B' || !state.vesselB.type) vSlot = 'B';
      else if (dropPos && dropPos.x > state.positions.vesselA.x + 0.55) vSlot = 'B';
    }
    dispatch({ type: 'set_vessel', target: vSlot, vessel: val as any });
    if (dropPos) {
      dispatch({ type: 'move_item', item: vSlot === 'B' ? 'vesselB' : 'vesselA', x: dropPos.x, z: dropPos.z });
    } else if (vSlot === 'B') {
      const bx = Math.min(2.6, Math.max(-2.2, state.positions.vesselA.x + 1.72));
      dispatch({ type: 'move_item', item: 'vesselB', x: bx, z: state.positions.vesselA.z });
    }
    viewport.selectedItem = vSlot === 'B' ? 'vesselB' : 'vesselA';
  } else if (cat === 'tool') {
    dispatch({ type: 'place_tool', tool: val as any, placed: true });
    if (dropPos) dispatch({ type: 'move_item', item: val as ItemKey, x: dropPos.x, z: dropPos.z });
    viewport.selectedItem = val as ItemKey;
  } else if (cat === 'prep') {
    if (val === 'foil') dispatch({ type: 'toggle_foil', target: targetV });
    if (val === 'sleeve') dispatch({ type: 'toggle_insulation', target: targetV });
  } else if (cat === 'water') {
    dispatch({ type: 'fill_water', target: targetV, water: val as any });
  } else if (cat === 'elec') {
    dispatch({ type: 'set_electrode', target: targetV, electrode: val as any });
  }
  renderSelectionBar(viewport.selectedItem);
}

function switchBottomTab(tabName: 'build' | 'operate' | 'tests' | 'preserve') {
  const tab = document.querySelector<HTMLElement>(`.shelf-tab[data-tab="${tabName}"]`);
  if (!tab) return;
  document.querySelectorAll('.shelf-tab').forEach((t) => t.classList.remove('active'));
  document.querySelectorAll('.shelf-pane').forEach((p) => p.classList.remove('active'));
  tab.classList.add('active');
  document.querySelector(`.shelf-pane[data-pane="${tabName}"]`)?.classList.add('active');
}

function assistCurrentStep() {
  const view = engine.viewFor(state);
  const step = engine.getGuidedStep(view);
  if (step.isSandbox) return;

  if (step.recommendedTab && step.recommendedTab !== 'build') {
    switchBottomTab(step.recommendedTab);
  }

  if (step.assistAction) {
    dispatch(step.assistAction);
    return;
  }

  if (step.shelfHighlight) {
    const [cat, val] = step.shelfHighlight.split(':');
    if (cat === 'power') dispatch({ type: 'set_power', power: val as any });
    else if (cat === 'vesselA') dispatch({ type: 'set_vessel', target: 'A', vessel: val as any });
    else if (cat === 'vesselB') dispatch({ type: 'set_vessel', target: 'B', vessel: val as any });
    else if (cat === 'prep' && val === 'foilA') dispatch({ type: 'toggle_foil', target: 'A' });
    else if (cat === 'prep' && val === 'foilB') dispatch({ type: 'toggle_foil', target: 'B' });
    else if (cat === 'prep' && val === 'sleeveA') dispatch({ type: 'toggle_insulation', target: 'A' });
    else if (cat === 'prep' && val === 'sleeveB') dispatch({ type: 'toggle_insulation', target: 'B' });
    else if (cat === 'waterA') dispatch({ type: 'fill_water', target: 'A', water: val as any });
    else if (cat === 'waterB') dispatch({ type: 'fill_water', target: 'B', water: val as any });
    else if (cat === 'elecA') dispatch({ type: 'set_electrode', target: 'A', electrode: val as any });
    else if (cat === 'elecB') dispatch({ type: 'set_electrode', target: 'B', electrode: val as any });
    return;
  }

  if (step.guideWire) {
    dispatch({
      type: 'connect_wire',
      from: step.guideWire.from,
      to: step.guideWire.to,
      color: step.guideWire.color,
    });
    return;
  }

  if (view.mode === 'hypercharge' && view.bwUcL > view.protocolInfo.targetUcPerL) {
    if (!view.power.isOn || view.timeScale !== 60) {
      dispatch({ type: 'set_time_scale', scale: 60 });
      if (!view.power.isOn) dispatch({ type: 'toggle_power', on: true });
      return;
    }
    // Already live at 60× — give an instant smooth charging burst when user clicks Assist again!
    for (let i = 0; i < 18 && engine.viewFor(state).bwUcL > view.protocolInfo.targetUcPerL && state.power.isOn; i++) {
      state = engine.applyAction(state, 'player', { type: 'tick', dt: 0.25 }, {});
      sampleGraph(true);
    }
    syncUI();
    return;
  }

  dispatch({ type: 'finish_session' });
}

function renderSelectionBar(key: ItemKey | null) {
  const view = engine.viewFor(state);
  if (!key) {
    selectionBar.hidden = true;
    lastSelectionHtml = '';
    return;
  }

  const isSandbox = view.protocol === 'sandbox';
  const removeBtn = (itemKey: ItemKey) =>
    isSandbox
      ? `<button class="ctrl-btn danger-btn sel-head-btn" data-act="remove_item" data-item="${itemKey}" title="Remove from bench">🗑 Remove</button>`
      : '';

  let title = '';
  let headExtras = '';
  let buttons = '';

  if (key === 'power' && view.power.type) {
    title = `⚡ Power Source <span class="sel-meta">${view.volts.toLocaleString()} V</span>`;
    headExtras = `
      ${
        view.power.type === 'zapper'
          ? `<button class="ctrl-btn gold-cta sel-head-btn" data-shoppe-add="zapper" title="Add real Zapper ($19) to Ngolo's Shoppe Basket">🛒 $19</button>`
          : view.power.type === 'super_zapper'
          ? `<button class="ctrl-btn gold-cta sel-head-btn" data-shoppe-add="super_zapper" title="Add real Super-Zapper ($59) to Ngolo's Shoppe Basket">🛒 $59</button>`
          : ''
      }
      ${removeBtn('power')}
    `;
    buttons = `
      <div class="sel-group">
        <span class="sel-g-lbl">Output</span>
        <div class="sel-seg">
          <button class="ctrl-btn gold-cta" data-act="toggle_power">${view.power.isOn ? '⚡ Turn OFF' : '⚡ Turn ON'}</button>
          ${
            view.power.type === 'battery_9v'
              ? [1, 2, 4, 8]
                  .map(
                    (n) =>
                      `<button class="ctrl-btn ${view.power.batteryCount === n ? 'active' : ''}" data-act="set_battery_count" data-count="${n}">${n}×9V</button>`
                  )
                  .join('')
              : ''
          }
          ${
            view.power.type === 'super_zapper'
              ? `<button class="ctrl-btn ${view.power.overclock ? 'active gold-cta' : ''}" data-act="toggle_overclock">${view.power.overclock ? '🔥 20kV ON' : '⚡ 20kV Overclock'}</button>`
              : ''
          }
        </div>
      </div>
      ${
        view.power.type !== 'battery_9v'
          ? `<div class="sel-group">
              <span class="sel-g-lbl">Protection &amp; Polarity</span>
              <div class="sel-seg">
                ${view.power.type === 'zapper' ? `<button class="ctrl-btn accent-btn" id="btn-open-diode">🔍 PCB Diode</button>` : ''}
                <button class="ctrl-btn ${view.power.blockingDiode ? 'active' : ''}" data-act="toggle_blocking_diode">${view.power.blockingDiode ? '✓ 1N4148 Diode' : '+ 1N4148 Diode'}</button>
                <button class="ctrl-btn" data-act="run_flame_test" data-target="pwr_neg">🕯 Flame (−)</button>
              </div>
            </div>`
          : ''
      }
    `;
  } else if ((key === 'vesselA' && view.vesselA.type) || (key === 'vesselB' && view.vesselB.type)) {
    const isA = key === 'vesselA';
    const target: 'A' | 'B' = isA ? 'A' : 'B';
    const v = isA ? view.vesselA : view.vesselB;
    const otherV = isA ? view.vesselB : view.vesselA;
    const pm =
      v.foilWrapped && v.type
        ? engine.getCachedPoissonMetrics({
            vessel: v.type,
            volumeMl: v.volumeMl,
            foilHeightPct: v.foilHeightPct,
            sleeved: v.plasticInsulated,
            voltageV: view.volts || 1500,
            topology: !isA || view.circuit.hyperReady || view.vesselB.type !== null ? 'dual' : 'single',
            humidity: view.environment.humidity,
            electrodeDepth: v.electrodeDepth,
          })
        : null;
    const rimWarn = pm ? pm.rimCoronaRisk !== 'safe' : false;
    const rimTag = pm
      ? pm.rimCoronaRisk === 'flashover'
        ? '⚡ FLASHOVER'
        : pm.rimCoronaRisk === 'corona'
        ? '⚠ CORONA'
        : 'SAFE'
      : '';
    const rimCls = pm ? (pm.rimCoronaRisk === 'flashover' ? 'danger' : pm.rimCoronaRisk === 'corona' ? 'warn' : 'ok') : '';
    const cStr = pm
      ? pm.capacitancePf >= 1000
        ? `${pm.capacitanceNf.toFixed(2)} nF`
        : `${pm.capacitancePf.toFixed(0)} pF`
      : '';

    title = `🧪 Vessel ${target} <span class="sel-meta">${v.volumeMl} mL${
      pm ? ` · ${cStr} · |E| ${pm.peakAirFieldKvMm.toFixed(1)} kV/mm` : ''
    }</span>${pm ? ` <span class="sel-risk ${rimCls}">${rimTag}</span>` : ''}`;

    headExtras = `
      <button class="ctrl-btn accent-btn sel-head-btn" id="btn-sel-efield" title="Open 2D Axisymmetric Poisson E-Field Lab for this vessel">🧲 E-Field</button>
      ${
        isA && v.electrode === 'bdd'
          ? `<button class="ctrl-btn gold-cta sel-head-btn" data-shoppe-add="bdd" title="Add real Boron-Doped Diamond ($77) to Ngolo's Shoppe Basket">🛒 BDD $77</button>`
          : isA && v.electrode === 'platinum'
          ? `<button class="ctrl-btn gold-cta sel-head-btn" data-shoppe-add="platinum" title="Add real 99.95% Platinum Electrode ($19) to Ngolo's Shoppe Basket">🛒 Pt $19</button>`
          : ''
      }
      ${removeBtn(key)}
    `;

    buttons = `
      <div class="sel-group">
        <span class="sel-g-lbl">Foil &amp; Sleeve</span>
        <div class="sel-seg">
          ${
            v.foilWrapped
              ? `<label class="sel-slider ${rimWarn ? 'warn' : ''}" title="Foil wrap height — 2D Poisson Rim |E| = ${pm!.peakAirFieldKvMm.toFixed(2)} / ${pm!.airBreakdownThresholdKvMm.toFixed(1)} kV/mm">Foil <span class="sel-foil-pct">${v.foilHeightPct}%</span> <input type="range" min="40" max="95" step="1" value="${v.foilHeightPct}" data-foil-slider="${target}"></label>
                 <button class="ctrl-btn ${v.plasticInsulated ? 'active' : ''}" data-act="toggle_insulation" data-target="${target}" title="Toggle dry folded plastic sleeve">${v.plasticInsulated ? '✓ Sleeve ON' : '+ Sleeve'}</button>
                 <button class="ctrl-btn danger-btn sel-x" data-act="toggle_foil" data-target="${target}" title="Remove aluminum foil">✕</button>`
              : `<button class="ctrl-btn" data-act="toggle_foil" data-target="${target}">+ Wrap Foil</button>`
          }
        </div>
      </div>

      <div class="sel-group">
        <span class="sel-g-lbl">Batch Volume</span>
        <div class="sel-seg">
          ${[150, 250, 350, 600]
            .map(
              (vol) =>
                `<button class="ctrl-btn ${v.volumeMl === vol ? 'active' : ''}" data-act="set_volume" data-target="${target}" data-volume="${vol}">${vol}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="sel-group">
        <span class="sel-g-lbl">Liquid</span>
        <div class="sel-seg">
          ${
            isA
              ? `<button class="ctrl-btn ${v.waterType === 'distilled' ? 'active' : ''}" data-act="fill_water" data-target="A" data-water="distilled">Distilled</button>
                 <button class="ctrl-btn ${v.waterType === 'co2_distilled' ? 'active' : ''}" data-act="fill_water" data-target="A" data-water="co2_distilled">CO₂</button>
                 <select class="sel-potion-select ${v.waterType && engine.WATER_SPECS[v.waterType].isPotion ? 'active' : ''}" data-potion-select="A" aria-label="Choose Potion Liquid">
                   <option value="">🧪 Potions…</option>
                   <option value="raw_milk"${v.waterType === 'raw_milk' ? ' selected' : ''}>🥛 Raw Milk</option>
                   <option value="pasteurized_milk"${v.waterType === 'pasteurized_milk' ? ' selected' : ''}>🍼 Past. Milk</option>
                   <option value="orange_juice"${v.waterType === 'orange_juice' ? ' selected' : ''}>🍊 Orange Juice</option>
                   <option value="tea"${v.waterType === 'tea' ? ' selected' : ''}>🍵 Hot Tea</option>
                   <option value="coffee"${v.waterType === 'coffee' ? ' selected' : ''}>☕ Coffee</option>
                 </select>`
              : `<button class="ctrl-btn ${v.waterType === 'tap' ? 'active' : ''}" data-act="fill_water" data-target="B" data-water="tap">Tap</button>
                 <button class="ctrl-btn ${v.waterType === 'distilled' ? 'active' : ''}" data-act="fill_water" data-target="B" data-water="distilled">Distilled</button>`
          }
          ${v.waterType ? `<button class="ctrl-btn danger-btn sel-x" data-act="empty_water" data-target="${target}" title="Empty liquid">✕</button>` : ''}
        </div>
      </div>

      ${
        v.electrode || (otherV.type && otherV.electrode)
          ? `<div class="sel-group">
              <span class="sel-g-lbl">Electrode</span>
              <div class="sel-seg">
                ${
                  v.electrode
                    ? `<button class="ctrl-btn accent-btn" data-act="toggle_dip_electrode" data-target="${target}">${v.electrodeDipped ? '⬆ Withdraw' : '⬇ Dip'}</button>`
                    : ''
                }
                ${
                  isA && v.electrode
                    ? `<button class="ctrl-btn ${v.electrodeDepth === 'deep' ? 'danger-btn' : ''}" data-act="set_electrode_depth" data-target="A" data-depth="${v.electrodeDepth === 'shallow' ? 'deep' : 'shallow'}">${v.electrodeDepth === 'shallow' ? '2mm' : '25mm!'}</button>`
                    : ''
                }
                ${otherV.type && (v.electrode || otherV.electrode) ? `<button class="ctrl-btn gold-cta" data-act="swap_electrodes" title="Swap Electrodes A ↔ B">⇄ Swap</button>` : ''}
                ${v.electrode ? `<button class="ctrl-btn danger-btn sel-x" data-act="remove_electrode" data-target="${target}" title="Remove electrode">✕</button>` : ''}
              </div>
            </div>`
          : ''
      }

      ${
        isA && !view.circuit.hyperReady
          ? `<div class="sel-group">
              <span class="sel-g-lbl">Lift Cycle</span>
              <div class="sel-seg">
                <button class="ctrl-btn gold-cta" data-act="${v.lifted ? 'lower_vessel' : 'lift_vessel'}">${v.lifted ? '⬇ Lower Onto Foil' : '⬆ Lift Off Foil'}</button>
              </div>
            </div>`
          : ''
      }
    `;
  } else if (key === 'meter' && view.benchTools.meter) {
    title = '📟 1 µF Series Cap Multimeter <span class="sel-meta">1 mV = 1 nC</span>';
    headExtras = removeBtn('meter');
    buttons = `
      <div class="sel-seg">
        <button class="ctrl-btn gold-cta" data-act="measure_charge_cup" data-target="A">📟 Measure Vessel A</button>
        ${view.vesselB.type ? `<button class="ctrl-btn danger-btn" data-act="measure_charge_cup" data-target="B">📟 Measure Vessel B</button>` : ''}
      </div>
    `;
  } else if (key === 'ground' && view.benchTools.ground) {
    title = '🪴 Earth Ground Soil ⏚';
    headExtras = removeBtn('ground');
    buttons = `<div class="sel-seg"><button class="ctrl-btn gold-cta" data-act="ground_foil">⏚ Ground Foil &amp; Measure 1µF Pulse</button></div>`;
  } else if (key === 'preserve' && view.benchTools.preserve) {
    title = '🍾 Bottling &amp; Burial Tray';
    headExtras = `<button class="ctrl-btn gold-cta sel-head-btn" data-shoppe-open="preserve">🛒 Buy Real</button>${removeBtn('preserve')}`;
    buttons = `
      <div class="sel-group">
        <span class="sel-g-lbl">Blessed (−)</span>
        <div class="sel-seg">
          <button class="ctrl-btn accent-btn" data-act="bottle_bw">Pour BW</button>
          <button class="ctrl-btn gold-cta" data-act="seal_vinolok">Seal Vinolok</button>
          <button class="ctrl-btn" data-act="fill_dropper">Dropper</button>
        </div>
      </div>
      <div class="sel-group">
        <span class="sel-g-lbl">Cursed (+) Disposal</span>
        <div class="sel-seg">
          <button class="ctrl-btn danger-btn" data-act="bottle_cw">Pour CW</button>
          <button class="ctrl-btn" data-act="add_silicone_oil">Silicone Oil</button>
          <button class="ctrl-btn" data-act="seal_cw_teflon">Teflon</button>
          <button class="ctrl-btn gold-cta" data-act="bury_cw">Bury</button>
        </div>
      </div>
    `;
  } else {
    selectionBar.hidden = true;
    lastSelectionHtml = '';
    return;
  }

  const nextSelHtml = `<div class="sel-head"><span class="sel-title">${title}</span><div class="sel-head-actions">${headExtras}<button class="mini-btn" id="btn-close-sel" title="Close">✕</button></div></div><div class="sel-groups">${buttons}</div>`;
  if (nextSelHtml !== lastSelectionHtml) {
    lastSelectionHtml = nextSelHtml;
    selectionBar.innerHTML = nextSelHtml;
    document.getElementById('btn-open-diode')?.addEventListener('click', openDiodeModal);
    document.getElementById('btn-sel-efield')?.addEventListener('click', () => {
      audio.playClipSnap();
      efieldLab.open(true);
    });
    document.getElementById('btn-close-sel')?.addEventListener('click', () => {
      viewport.selectedItem = null;
      selectionBar.hidden = true;
      lastSelectionHtml = '';
      syncUI();
    });
  }
  selectionBar.hidden = false;
}

function syncUI() {
  const view = engine.viewFor(state);
  const step = engine.getGuidedStep(view);
  viewport.syncState(view, step);
  audio.updateHvHum(view.power.isOn, view.volts);
  audio.setChargeEnergy(Math.min(1, Math.log10(1 + Math.abs(view.bwUcL) * 10) / 5));

  (document.getElementById('protocol-select') as HTMLSelectElement).value = view.protocol;
  document.getElementById('m-volts')!.textContent = `${view.volts.toLocaleString()} V`;

  const symHyper =
    view.protocol === 'sandbox' &&
    view.circuit.hyperReady &&
    view.circuit.elecAPol === 1 &&
    view.circuit.elecBPol === -1;
  const dispBwUcL = symHyper ? view.cwUcL : view.bwUcL;
  const dispCwUcL = symHyper ? view.bwUcL : view.cwUcL;
  const dispSpecies = symHyper ? view.vesselB.ionSpecies : view.vesselA.ionSpecies;

  const bwEl = document.getElementById('m-bw')!;
  bwEl.textContent = formatCharge(dispBwUcL);
  bwEl.className = `m-val ${dispBwUcL > 0.01 ? 'red' : dispSpecies === 'HCOO-' ? 'emerald' : 'cyan'}`;

  const cwWrap = document.getElementById('m-cw-wrap')!;
  cwWrap.hidden = view.mode !== 'hypercharge' && view.vesselB.type === null && Math.abs(dispCwUcL) < 0.01;
  document.getElementById('m-cw')!.textContent = formatCharge(dispCwUcL);

  const spEl = document.getElementById('m-species')!;
  spEl.textContent = dispSpecies === 'neutral' ? 'Neutral' : dispSpecies;
  spEl.className = `m-val ${
    dispSpecies === 'HCOO-'
      ? 'emerald'
      : dispSpecies === 'OH-'
      ? 'cyan'
      : dispSpecies === 'H+'
      ? 'red'
      : ''
  }`;

  document.getElementById('m-purity')!.textContent = `${Math.round(view.vesselA.purity)}%`;
  const vitEl = document.getElementById('m-vitality')!;
  vitEl.textContent = `${Math.round(view.safety.vitality)}%`;
  vitEl.className = `m-val ${view.safety.vitality > 60 ? 'green' : view.safety.vitality > 30 ? 'gold' : 'red'}`;

  const gBtn = document.getElementById('btn-gloves')!;
  gBtn.innerHTML = view.environment.glovesOn
    ? '🧤<span class="btn-lbl"> Gloves: ON</span>'
    : '🧤<span class="btn-lbl"> Gloves</span>';
  gBtn.className = `pill-btn ${view.environment.glovesOn ? 'active-cyan' : ''}`;

  const hBtn = document.getElementById('btn-humidity')!;
  hBtn.innerHTML =
    view.environment.humidity === 'dry'
      ? '💧<span class="btn-lbl"> Dry</span>'
      : '🌫<span class="btn-lbl"> Humid</span>';
  hBtn.className = `pill-btn ${view.environment.humidity === 'dry' ? 'active-cyan' : 'active-warn'}`;

  const undoBtn = document.getElementById('btn-undo') as HTMLButtonElement | null;
  if (undoBtn) {
    undoBtn.disabled = undoStack.length === 0;
    undoBtn.title = undoStack.length > 0 ? `Undo Last Action (${undoStack.length} available · Ctrl+Z)` : 'Nothing to undo';
  }
  if (!graphPanel.hidden) drawGraph(view);

  const assistBtn = document.getElementById('btn-step-assist') as HTMLButtonElement;
  const miniTitle = document.getElementById('step-mini-title') as HTMLElement | null;
  const miniAssist = document.getElementById('btn-mini-assist') as HTMLButtonElement | null;
  const autoBuildBtn = document.getElementById('btn-auto-build-rig') as HTMLButtonElement | null;
  const diodeCta = document.getElementById('btn-step-diode') as HTMLButtonElement;
  const sandboxRow = document.getElementById('sandbox-mode-row') as HTMLDivElement;
  const progFill = document.getElementById('step-progress-fill') as HTMLElement;
  const stepCollapsed = Boolean(document.getElementById('step-body')?.hidden);

  if (step.isSandbox) {
    document.getElementById('step-badge')!.textContent = '★ FREE SANDBOX';
    progFill.style.width = '100%';
    document.getElementById('step-title')!.innerHTML = linkifyReferences(step.title);
    document.getElementById('step-instruction')!.innerHTML = linkifyReferences(step.instruction);
    document.getElementById('step-why-text')!.innerHTML = linkifyReferences(step.why);
    if (miniTitle) {
      miniTitle.textContent = step.title;
      miniTitle.hidden = !stepCollapsed;
    }
    if (miniAssist) miniAssist.hidden = true;
    assistBtn.hidden = true;
    if (autoBuildBtn) autoBuildBtn.hidden = true;
    diodeCta.hidden = true;
    sandboxRow.hidden = false;
  } else {
    const rigReady =
      (view.mode === 'hypercharge' ? view.circuit.hyperReady : view.circuit.classicReady) &&
      (!view.protocolInfo.requirePolarityCheck || view.power.polarityVerified) &&
      (view.protocol !== 'super_zapper' || view.power.overclock);
    const hasProgress = Math.abs(view.bwUcL) > 0.01 || view.preservation.bwBottled || view.power.isOn;
    document.getElementById('step-badge')!.textContent = step.complete
      ? '✓ READY TO FINISH'
      : `STEP ${step.stepNum} OF ${step.totalSteps}`;
    progFill.style.width = `${Math.min(100, Math.round((step.stepNum / Math.max(1, step.totalSteps)) * 100))}%`;
    document.getElementById('step-title')!.innerHTML = linkifyReferences(step.title);
    document.getElementById('step-instruction')!.innerHTML = linkifyReferences(step.instruction);
    document.getElementById('step-why-text')!.innerHTML = linkifyReferences(step.why);
    if (miniTitle) {
      miniTitle.textContent = step.title;
      miniTitle.hidden = !stepCollapsed;
    }
    if (miniAssist) {
      miniAssist.hidden = !stepCollapsed;
      miniAssist.textContent = step.complete ? '✨ Finish' : '✨ Do';
    }
    assistBtn.hidden = false;
    if (autoBuildBtn) autoBuildBtn.hidden = Boolean(step.complete) || rigReady || hasProgress;
    diodeCta.hidden = !step.openDiodeModal;
    sandboxRow.hidden = true;
    assistBtn.textContent = step.complete ? '✨ Finish & Grade Session' : '✨ Show / Do This Step For Me';
  }

  const toastEl = document.getElementById('live-toast')!;
  if (view.logs.length > 0 && performance.now() > customToastUntilMs) {
    const latest = view.logs[0];
    toastEl.innerHTML = linkifyReferences(latest.text);
    toastEl.className = `live-toast ${latest.level}`;
    toastEl.hidden = false;
  }

  const recTab = step.recommendedTab || '';
  document.querySelectorAll<HTMLElement>('.shelf-tab').forEach((tabEl) => {
    tabEl.classList.toggle('recommended', Boolean(recTab) && tabEl.dataset.tab === recTab);
  });

  const hl = step.shelfHighlight || '';
  document.querySelectorAll<HTMLElement>('.item-card').forEach((card) => {
    const s = card.dataset.shelf || '';
    const match =
      s === hl ||
      (hl.startsWith('vesselA:') && s === `vessel:${hl.split(':')[1]}`) ||
      (hl.startsWith('vesselB:') && s === `vessel:${hl.split(':')[1]}`) ||
      (hl.startsWith('prep:foil') && s === 'prep:foil') ||
      (hl.startsWith('prep:sleeve') && s === 'prep:sleeve') ||
      (hl.startsWith('waterA:') && s === `water:${hl.split(':')[1]}`) ||
      (hl.startsWith('waterB:') && s === `water:${hl.split(':')[1]}`) ||
      (hl.startsWith('elecA:') && s === `elec:${hl.split(':')[1]}`) ||
      (hl.startsWith('elecB:') && s === `elec:${hl.split(':')[1]}`);
    card.classList.toggle('recommended', match);
  });

  const pBtn = document.getElementById('quick-power-btn')!;
  const vShort = view.volts >= 1000 ? `${Math.round(view.volts / 1000)}kV` : `${view.volts}V`;
  pBtn.textContent = view.power.isOn ? `⚡ Turn Power OFF (${vShort} LIVE)` : '⚡ Turn Power ON';
  pBtn.className = `power-cta ${view.power.isOn ? 'live' : ''}`;

  const qFast = document.getElementById('btn-quick-fast');
  if (qFast) {
    const showFast = view.mode === 'hypercharge' || view.vesselB.type !== null;
    qFast.hidden = !showFast;
    qFast.textContent = view.timeScale === 60 ? '✓ 60× Fast ON' : '⏩ 60× Fast';
    qFast.className = `op-btn ${view.timeScale === 60 ? 'active-cyan' : 'gold-op'}`;
  }

  const qDip = document.getElementById('btn-quick-dip')!;
  const hasB = view.vesselB.electrode !== null;
  qDip.textContent = view.vesselA.electrodeDipped
    ? hasB ? '⬆ Withdraw Elec A' : '⬆ Withdraw Elec'
    : hasB ? '⬇ Dip Elec A' : '⬇ Dip Elec';
  qDip.hidden = !view.vesselA.electrode;

  const qDipB = document.getElementById('btn-quick-dip-b');
  if (qDipB) {
    qDipB.textContent = view.vesselB.electrodeDipped ? '⬆ Withdraw Elec B' : '⬇ Dip Elec B';
    qDipB.hidden = !view.vesselB.electrode;
  }

  const qLift = document.getElementById('btn-quick-lift')!;
  const showLiftOps = (view.mode === 'classic' || view.protocol === 'sandbox') && view.vesselA.type !== null && !view.circuit.hyperReady;
  qLift.textContent = view.vesselA.lifted ? '⬇ Lower Vessel' : '⬆ Lift Vessel';
  qLift.hidden = !showLiftOps;

  document.getElementById('btn-dip-a')!.textContent = view.vesselA.electrodeDipped ? '⬆ Withdraw Elec A' : '⬇ Dip Elec A';
  const dipB = document.getElementById('btn-dip-b')!;
  dipB.hidden = view.vesselB.type === null;
  dipB.textContent = view.vesselB.electrodeDipped ? '⬆ Withdraw Elec B' : '⬇ Dip Elec B';
  document.getElementById('btn-lift')!.hidden = !showLiftOps;
  document.getElementById('btn-lower')!.hidden = !showLiftOps;
  document.getElementById('btn-ground')!.hidden = !view.benchTools.ground;

  document.getElementById('btn-spacing')!.textContent =
    view.power.leadSpacing === 'wide' ? 'Cable Spacing: Wide' : 'Cable Spacing: Tight (Arc Risk)';
  const diodeBtn = document.getElementById('btn-blocking-diode')!;
  diodeBtn.textContent = view.power.blockingDiode ? '✓ 1N4148 Blocking Diode ON' : '+ 1N4148 Blocking Diode';
  diodeBtn.classList.toggle('active', view.power.blockingDiode);

  const extraRow = document.getElementById('power-extra-row')!;
  let nextExtraHtml = '';
  if (view.power.type === 'battery_9v') {
    nextExtraHtml = [1, 2, 4, 8]
      .map(
        (n) =>
          `<button class="ctrl-btn ${view.power.batteryCount === n ? 'active' : ''}" data-act="set_battery_count" data-count="${n}">${n}× 9V (${n * 9}V)</button>`
      )
      .join('');
  } else if (view.power.type === 'super_zapper') {
    nextExtraHtml = `<button class="ctrl-btn ${view.power.overclock ? 'active gold-cta' : ''}" data-act="toggle_overclock">${view.power.overclock ? '🔥 Overclocked 20kV (5V)' : '⚡ Overclock to 20kV'}</button>`;
  }
  if (nextExtraHtml !== lastExtraRowHtml) {
    lastExtraRowHtml = nextExtraHtml;
    extraRow.innerHTML = nextExtraHtml;
  }

  const nextWiresHtml = view.wires
    .map(
      (w) =>
        `<span class="wire-chip"><span style="color:${w.color === 'red' ? '#ff3b5c' : w.color === 'green' ? '#22c55e' : '#94a3b8'}">●</span> ${w.from} ↔ ${w.to} <button data-unclip="${w.id}">×</button></span>`
    )
    .join('');
  if (nextWiresHtml !== lastWiresHtml) {
    lastWiresHtml = nextWiresHtml;
    document.getElementById('active-wires-list')!.innerHTML = nextWiresHtml;
  }

  document.querySelectorAll<HTMLElement>('.ctrl-btn[data-act]').forEach((btn) => {
    const act = btn.dataset.act;
    let active = false;
    if (act === 'set_time_scale') active = view.timeScale === Number(btn.dataset.scale);
    if (act === 'bottle_bw') active = view.preservation.bwBottled;
    if (act === 'seal_vinolok') active = view.preservation.vinolokSealed;
    if (act === 'fill_dropper') active = view.preservation.dropperFilled;
    if (act === 'fill_spray') active = view.preservation.sprayFilled;
    if (act === 'bottle_cw') active = view.preservation.cwBottled;
    if (act === 'add_silicone_oil') active = view.preservation.cwSiliconeOil;
    if (act === 'seal_cw_teflon') active = view.preservation.cwTeflonSealed;
    if (act === 'bury_cw') active = view.preservation.cwBuried;
    btn.classList.toggle('active', active);
  });

  if (view.measurement.flameTestTarget) {
    document.getElementById('out-flame')!.textContent = !view.power.isOn
      ? view.power.polarityVerified
        ? '🕯 Power OFF — flame upright. Polarity Verified ✓ (ready to wire vessels!).'
        : '🕯 Power is OFF — turn Power ON briefly to see the HV field bend the candle flame!'
      : view.measurement.flameDeflection < 0
      ? '🕯 LIVE: Flame bends TOWARD (−) Blessed and AWAY from (+) Cursed — Polarity Confirmed!'
      : view.measurement.flameDeflection > 0
      ? '🕯 LIVE: Probes swapped — flame bends AWAY from (+) and TOWARD (−) — Polarity Confirmed!'
      : '🕯 Low voltage — use Zapper or Super-Zapper to visibly bend the flame.';
  }
  const measureBBtn = document.getElementById('btn-measure-b');
  if (measureBBtn) measureBBtn.hidden = view.vesselB.type === null;

  const diodeTabBtn = document.getElementById('btn-open-diode-tab');
  if (diodeTabBtn) diodeTabBtn.hidden = view.power.type === 'battery_9v';

  const hasCwSection =
    view.mode === 'hypercharge' ||
    view.vesselB.type !== null ||
    view.cwUcL > 0.5 ||
    view.protocol === 'sandbox';
  const cwBox = document.getElementById('cw-burial-box');
  if (cwBox) cwBox.hidden = !hasCwSection;
  const finish1v = document.getElementById('btn-finish-1v');
  if (finish1v) finish1v.hidden = hasCwSection;

  const tasteBtn = document.getElementById('btn-taste-test');
  if (tasteBtn) {
    const wSpec = view.vesselA.waterType ? engine.WATER_SPECS[view.vesselA.waterType] : null;
    tasteBtn.textContent =
      wSpec && wSpec.isPotion ? `🧪 Taste Check (${wSpec.shortName})` : '🍊 Orange Juice';
  }

  const wt =
    view.measurement.lastTestVerdict ||
    view.measurement.coulombTestResult?.verdict ||
    view.measurement.refractionResult?.verdict ||
    view.measurement.spinTestResult?.verdict ||
    view.measurement.ojTestResult?.verdict ||
    view.measurement.cabbageTestResult?.verdict;
  if (wt) document.getElementById('out-water-test')!.innerHTML = linkifyReferences(wt);

  if (view.preservation.bwBottled) {
    const ucL = Math.abs(view.preservation.bwStoredChargeUcL);
    const eDrop = (ucL * 1e-6 * 5e-5) / 1.602176634e-19;
    const dropTxt = eDrop >= 1e9 ? `${(eDrop / 1e9).toFixed(1)} Billion` : `${(eDrop / 1e6).toFixed(1)} Million`;
    document.getElementById('out-bw-pres')!.innerHTML = linkifyReferences(
      `Stored ${view.preservation.bwStoredSpecies} (${formatCharge(view.preservation.bwStoredChargeUcL)}) · Shelf-life: ${view.preservation.bwShelfLifeMonths} mo · ~${dropTxt} e⁻ per drop! (#21)`
    );
  }

  if (viewport.selectedItem) renderSelectionBar(viewport.selectedItem);

  // Highlight the EXACT UI button(s) referenced by the current Guided Step so beginners never hunt!
  document.querySelectorAll('.guided-pulse').forEach((el) => el.classList.remove('guided-pulse'));
  if (!step.isSandbox) {
    const pulseSel = (sel: string) => {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        if (!el.hidden) el.classList.add('guided-pulse');
      });
    };
    const act = step.assistAction;
    if (act?.type === 'toggle_gloves') pulseSel('#btn-gloves');
    else if (act?.type === 'toggle_power') pulseSel('#quick-power-btn, #selection-bar [data-act="toggle_power"]');
    else if (act?.type === 'toggle_dip_electrode') {
      if (act.target === 'B') pulseSel('#btn-quick-dip-b, #btn-dip-b');
      else pulseSel('#btn-quick-dip, #btn-dip-a');
    } else if (act?.type === 'lift_vessel') pulseSel('#btn-quick-lift, #btn-lift');
    else if (act?.type === 'lower_vessel') pulseSel('#btn-quick-lift, #btn-lower');
    else if (act?.type === 'ground_foil') pulseSel('#btn-ground');
    else if (act?.type === 'toggle_overclock') pulseSel('[data-act="toggle_overclock"]');
    else if (act?.type === 'run_flame_test') pulseSel('[data-act="run_flame_test"][data-target="pwr_neg"]');
    else if (act?.type === 'measure_charge_cup') pulseSel(`[data-act="measure_charge_cup"][data-target="${act.target || 'A'}"]`);
    else if (act?.type === 'bottle_bw') pulseSel('[data-act="bottle_bw"]');
    else if (act?.type === 'seal_vinolok') pulseSel('[data-act="seal_vinolok"]');
    else if (act?.type === 'bottle_cw') pulseSel('[data-act="bottle_cw"]');
    else if (act?.type === 'add_silicone_oil') pulseSel('[data-act="add_silicone_oil"]');
    else if (act?.type === 'seal_cw_teflon') pulseSel('[data-act="seal_cw_teflon"]');
    else if (act?.type === 'bury_cw') pulseSel('[data-act="bury_cw"]');
    else if (act?.type === 'clear_wires') pulseSel('[data-act="clear_wires"]');
    else if (step.openDiodeModal) pulseSel('#btn-step-diode, #btn-open-diode-tab');
    else if (step.complete) pulseSel('[data-act="finish_session"]');
    else if (view.mode === 'hypercharge' && view.power.isOn && view.timeScale !== 60 && view.bwUcL > view.protocolInfo.targetUcPerL) {
      pulseSel('#btn-quick-fast, [data-act="set_time_scale"][data-scale="60"]');
    }
  }
}

// Supply Shelf Drag & Click
document.querySelectorAll<HTMLElement>('.item-card').forEach((card) => {
  card.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement)?.closest('[data-shoppe-add]')) return;
    e.preventDefault();
    audio.ensure();
    audio.playPickup();
    shelfDrag = {
      spec: card.dataset.shelf || '',
      label: card.querySelector('.ic-name')?.textContent || '',
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    dragGhost.textContent = `Drop onto workbench: ${shelfDrag.label}`;
    dragGhost.style.left = `${e.clientX}px`;
    dragGhost.style.top = `${e.clientY}px`;
    dragGhost.hidden = false;
  });
});

window.addEventListener('pointermove', (e) => {
  if (!tooltip.hidden) {
    tooltip.style.left = `${e.clientX}px`;
    tooltip.style.top = `${e.clientY}px`;
  }
  if (!shelfDrag) return;
  if (Math.hypot(e.clientX - shelfDrag.startX, e.clientY - shelfDrag.startY) > 6) shelfDrag.moved = true;
  dragGhost.style.left = `${e.clientX}px`;
  dragGhost.style.top = `${e.clientY}px`;
  const dockRect = document.getElementById('shelf-dock')!.getBoundingClientRect();
  if (e.clientY < dockRect.top) viewport.previewShelfDrag(e.clientX, e.clientY);
  else viewport.cancelShelfDrag();
});

window.addEventListener('pointerup', (e) => {
  if (!shelfDrag) return;
  const spec = shelfDrag.spec;
  const moved = shelfDrag.moved;
  shelfDrag = null;
  dragGhost.hidden = true;
  const dockRect = document.getElementById('shelf-dock')!.getBoundingClientRect();
  if (!moved) {
    viewport.cancelShelfDrag();
    handleShelfDrop(spec, null);
  } else if (e.clientY < dockRect.top) {
    viewport.endShelfDrag(spec, e.clientX, e.clientY);
  } else {
    viewport.cancelShelfDrag();
  }
});

// UI Event Delegation
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const tab = target.closest<HTMLElement>('.shelf-tab');
  if (tab) {
    document.querySelectorAll('.shelf-tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.shelf-pane').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    document.querySelector(`.shelf-pane[data-pane="${tab.dataset.tab}"]`)?.classList.add('active');
    return;
  }

  const presetBtn = target.closest<HTMLElement>('[data-preset]');
  if (presetBtn && presetBtn.dataset.preset) {
    loadQuickPreset(presetBtn.dataset.preset as 'classic_grounded' | 'hyper_oh' | 'hyper_hcoo');
    return;
  }

  const shopAdd = target.closest<HTMLElement>('[data-shoppe-add]');
  if (shopAdd && shopAdd.dataset.shoppeAdd) {
    e.stopPropagation();
    addToShoppeBasket(shopAdd.dataset.shoppeAdd as ShoppeKey, false);
    return;
  }

  const shopOpen = target.closest<HTMLElement>('[data-shoppe-open]');
  if (shopOpen) {
    openShoppeModal();
    return;
  }

  const shopInc = target.closest<HTMLElement>('[data-shoppe-inc]');
  if (shopInc && shopInc.dataset.shoppeInc) {
    shoppeBasket.add(shopInc.dataset.shoppeInc as ShoppeKey, 1);
    syncShoppeBadge(shoppeBasket);
    renderShoppeModal(shoppeBasket);
    audio.playClipSnap();
    return;
  }

  const shopDec = target.closest<HTMLElement>('[data-shoppe-dec]');
  if (shopDec && shopDec.dataset.shoppeDec) {
    shoppeBasket.add(shopDec.dataset.shoppeDec as ShoppeKey, -1);
    syncShoppeBadge(shoppeBasket);
    renderShoppeModal(shoppeBasket);
    return;
  }

  const unclip = target.closest<HTMLElement>('[data-unclip]');
  if (unclip && unclip.dataset.unclip) {
    dispatch({ type: 'disconnect_wire', wireId: unclip.dataset.unclip });
    return;
  }

  const btn = target.closest<HTMLElement>('[data-act]');
  if (btn && btn.dataset.act) {
    const act: Record<string, unknown> = { type: btn.dataset.act };
    if (btn.dataset.mode) act.mode = btn.dataset.mode;
    if (btn.dataset.count) act.count = Number(btn.dataset.count);
    if (btn.dataset.target) act.target = btn.dataset.target;
    if (btn.dataset.water) act.water = btn.dataset.water;
    if (btn.dataset.depth) act.depth = btn.dataset.depth;
    if (btn.dataset.scale) act.scale = Number(btn.dataset.scale);
    if (btn.dataset.item) act.item = btn.dataset.item;
    if (btn.dataset.tool) act.tool = btn.dataset.tool;
    if (btn.dataset.side) act.side = btn.dataset.side;
    if (btn.dataset.polarity) act.polarity = btn.dataset.polarity;
    if (btn.dataset.volume) act.volumeMl = Number(btn.dataset.volume);
    if (act.type === 'remove_item' || act.type === 'reset') {
      viewport.selectedItem = null;
      selectionBar.hidden = true;
      lastSelectionHtml = '';
    }
    dispatch(act as unknown as LabAction);
  }
});

// Live real-time feedback while dragging the foil height slider (updates %, C, |E|, and bench visual without interrupting drag!)
document.addEventListener('input', (e) => {
  const slider = (e.target as HTMLElement)?.closest<HTMLInputElement>('[data-foil-slider]');
  if (!slider) return;
  const target: 'A' | 'B' = slider.dataset.foilSlider === 'B' ? 'B' : 'A';
  const pct = Math.max(40, Math.min(95, Math.round(Number(slider.value) || 65)));
  const v = target === 'B' ? state.vesselB : state.vesselA;
  if (!v.type || !v.foilWrapped) return;

  // Update percentage label immediately in place
  const labelEl = slider.closest('.sel-slider');
  const pctSpan = labelEl?.querySelector('.sel-foil-pct');
  if (pctSpan) pctSpan.textContent = `${pct}%`;

  // Live preview of foil height on the workbench canvas + live 2D Poisson C & |E| readout!
  v.foilHeightPct = pct;
  const view = engine.viewFor(state);
  viewport.syncState(view, engine.getGuidedStep(view));

  const pm = engine.getCachedPoissonMetrics({
    vessel: v.type,
    volumeMl: v.volumeMl,
    foilHeightPct: pct,
    sleeved: v.plasticInsulated,
    voltageV: view.volts || 1500,
    topology: target === 'B' || view.circuit.hyperReady || view.vesselB.type !== null ? 'dual' : 'single',
    humidity: view.environment.humidity,
    electrodeDepth: v.electrodeDepth,
  });
  labelEl?.classList.toggle('warn', pm.rimCoronaRisk !== 'safe');
  const metaEl = selectionBar.querySelector('.sel-meta');
  if (metaEl) {
    const cStr = pm.capacitancePf >= 1000 ? `${pm.capacitanceNf.toFixed(2)} nF` : `${pm.capacitancePf.toFixed(0)} pF`;
    metaEl.textContent = `${v.volumeMl} mL · ${cStr} · |E| ${pm.peakAirFieldKvMm.toFixed(1)} kV/mm`;
  }
  const riskEl = selectionBar.querySelector('.sel-risk');
  if (riskEl) {
    riskEl.textContent =
      pm.rimCoronaRisk === 'flashover' ? '⚡ FLASHOVER' : pm.rimCoronaRisk === 'corona' ? '⚠ CORONA' : 'SAFE';
    riskEl.className = `sel-risk ${
      pm.rimCoronaRisk === 'flashover' ? 'danger' : pm.rimCoronaRisk === 'corona' ? 'warn' : 'ok'
    }`;
  }
});

document.addEventListener('change', (e) => {
  const slider = (e.target as HTMLElement)?.closest<HTMLInputElement>('[data-foil-slider]');
  if (slider) {
    dispatch({
      type: 'set_foil_height',
      target: slider.dataset.foilSlider === 'B' ? 'B' : 'A',
      heightPct: Number(slider.value),
    });
    return;
  }
  const potionSel = (e.target as HTMLElement)?.closest<HTMLSelectElement>('[data-potion-select]');
  if (potionSel && potionSel.value) {
    dispatch({
      type: 'fill_water',
      target: potionSel.dataset.potionSelect === 'B' ? 'B' : 'A',
      water: potionSel.value as any,
    });
  }
});

document.getElementById('protocol-select')!.addEventListener('change', (e) => {
  viewport.selectedItem = null;
  selectionBar.hidden = true;
  lastSelectionHtml = '';
  document.getElementById('report-modal')!.hidden = true;
  closeDiodeModal();
  switchBottomTab('build');
  dispatch({ type: 'set_protocol', protocol: (e.target as HTMLSelectElement).value as ProtocolId });
});

document.getElementById('btn-step-assist')!.addEventListener('click', assistCurrentStep);
document.getElementById('btn-step-diode')!.addEventListener('click', openDiodeModal);
document.getElementById('btn-open-diode-tab')?.addEventListener('click', openDiodeModal);
document.getElementById('btn-close-diode')?.addEventListener('click', closeDiodeModal);
document.getElementById('quick-power-btn')!.addEventListener('click', () => dispatch({ type: 'toggle_power' }));
document.getElementById('btn-quick-fast')?.addEventListener('click', () =>
  dispatch({ type: 'set_time_scale', scale: state.timeScale === 60 ? 1 : 60 })
);
document.getElementById('btn-quick-dip')!.addEventListener('click', () =>
  dispatch({ type: 'toggle_dip_electrode', target: 'A' })
);
document.getElementById('btn-quick-dip-b')?.addEventListener('click', () =>
  dispatch({ type: 'toggle_dip_electrode', target: 'B' })
);
document.getElementById('btn-quick-lift')!.addEventListener('click', () =>
  dispatch({ type: state.vesselA.lifted ? 'lower_vessel' : 'lift_vessel' })
);
document.getElementById('btn-gloves')!.addEventListener('click', () => dispatch({ type: 'toggle_gloves' }));
document.getElementById('btn-humidity')!.addEventListener('click', () => dispatch({ type: 'toggle_humidity' }));
document.getElementById('btn-undo')?.addEventListener('click', undoLastAction);

const setStepCardCollapsed = (collapsed: boolean) => {
  const card = document.getElementById('step-card')!;
  const body = document.getElementById('step-body')!;
  const btn = document.getElementById('btn-collapse-step')!;
  const miniTitle = document.getElementById('step-mini-title');
  const miniAssist = document.getElementById('btn-mini-assist');
  body.hidden = collapsed;
  card.classList.toggle('collapsed', collapsed);
  btn.textContent = collapsed ? '+' : '–';
  if (miniTitle) miniTitle.hidden = !collapsed;
  if (miniAssist) miniAssist.hidden = !collapsed || state.protocol === 'sandbox';
  // On narrow phones, expanding the step card auto-hides the graph so they never overlap
  if (!collapsed && window.innerWidth <= 767 && !graphPanel.hidden) {
    graphPanel.hidden = true;
    graphBtn?.classList.remove('active-cyan');
  }
  requestAnimationFrame(() => viewport.resize());
};

const viewMenuBtn = document.getElementById('btn-view-menu');
const viewMenuPop = document.getElementById('view-menu-popover');
const closeViewMenu = () => {
  if (viewMenuPop) viewMenuPop.hidden = true;
  viewMenuBtn?.classList.remove('active-cyan');
  viewMenuBtn?.setAttribute('aria-expanded', 'false');
};
viewMenuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!viewMenuPop) return;
  const open = Boolean(viewMenuPop.hidden);
  viewMenuPop.hidden = !open;
  viewMenuBtn.classList.toggle('active-cyan', open);
  viewMenuBtn.setAttribute('aria-expanded', String(open));
});
document.addEventListener('pointerdown', (e) => {
  if (!viewMenuPop || viewMenuPop.hidden) return;
  const t = e.target as HTMLElement;
  if (!t.closest('#view-menu-popover') && !t.closest('#btn-view-menu')) {
    closeViewMenu();
  }
});

const graphBtn = document.getElementById('btn-graph');
const toggleGraph = (forceShow?: boolean) => {
  const show = typeof forceShow === 'boolean' ? forceShow : Boolean(graphPanel.hidden);
  graphPanel.hidden = !show;
  graphBtn?.classList.toggle('active-cyan', show);
  const st = graphBtn?.querySelector('.vm-state');
  if (st) st.textContent = show ? 'ON' : 'OFF';
  if (show && window.innerWidth <= 767) {
    setStepCardCollapsed(true);
  }
  if (show) drawGraph(engine.viewFor(state));
};
graphBtn?.addEventListener('click', () => toggleGraph());
document.getElementById('btn-close-graph')?.addEventListener('click', () => toggleGraph(false));

function runBatchPreset(actions: LabAction[], toastMsg: string) {
  undoStack = [];
  graphHistory = [];
  viewport.selectedItem = null;
  selectionBar.hidden = true;
  lastSelectionHtml = '';
  document.getElementById('report-modal')!.hidden = true;
  closeDiodeModal();
  for (const a of actions) {
    state = engine.applyAction(state, 'player', a, {});
  }
  audio.playClipSnap();
  sampleGraph(true);
  syncUI();
  const toastEl = document.getElementById('live-toast')!;
  toastEl.textContent = toastMsg;
  toastEl.className = 'live-toast success';
  toastEl.hidden = false;
  customToastUntilMs = performance.now() + 5000;
}

function loadQuickPreset(preset: 'classic_grounded' | 'hyper_oh' | 'hyper_hcoo') {
  if (preset === 'classic_grounded') {
    runBatchPreset(
      [
        { type: 'set_protocol', protocol: 'sandbox' },
        { type: 'set_power', power: 'zapper' },
        { type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' },
        { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
        { type: 'toggle_foil', target: 'A' },
        { type: 'toggle_insulation', target: 'A' },
        { type: 'fill_water', target: 'A', water: 'distilled' },
        { type: 'set_electrode', target: 'A', electrode: 'platinum' },
        { type: 'place_tool', tool: 'meter', placed: true },
        { type: 'place_tool', tool: 'ground', placed: true },
        { type: 'place_tool', tool: 'preserve', placed: true },
        { type: 'auto_wire_recommended' },
        { type: 'toggle_gloves' },
      ],
      '⚡ Loaded Classic Grounded (1.5 kV + Platinum + 1 µF Meter → Earth)! Press Space or click Turn Power ON.'
    );
  } else if (preset === 'hyper_oh') {
    runBatchPreset(
      [
        { type: 'set_protocol', protocol: 'sandbox' },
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
        { type: 'place_tool', tool: 'preserve', placed: true },
        { type: 'auto_wire_recommended' },
        { type: 'toggle_gloves' },
      ],
      '⚡ Loaded 2-Vessel Hypercharging OH⁻ (1.5 kV + Platinum)! Click Turn Power ON + 60× Fast.'
    );
  } else {
    runBatchPreset(
      [
        { type: 'set_protocol', protocol: 'sandbox' },
        { type: 'set_power', power: 'super_zapper' },
        { type: 'toggle_overclock' },
        { type: 'set_vessel', target: 'A', vessel: 'thin_beaker' },
        { type: 'set_volume', target: 'A', volumeMl: 600 },
        { type: 'toggle_foil', target: 'A' },
        { type: 'toggle_insulation', target: 'A' },
        { type: 'fill_water', target: 'A', water: 'co2_distilled' },
        { type: 'set_electrode', target: 'A', electrode: 'bdd' },
        { type: 'set_vessel', target: 'B', vessel: 'thin_beaker' },
        { type: 'set_volume', target: 'B', volumeMl: 600 },
        { type: 'toggle_foil', target: 'B' },
        { type: 'toggle_insulation', target: 'B' },
        { type: 'fill_water', target: 'B', water: 'tap' },
        { type: 'set_electrode', target: 'B', electrode: 'copper' },
        { type: 'place_tool', tool: 'preserve', placed: true },
        { type: 'auto_wire_recommended' },
        { type: 'toggle_gloves' },
      ],
      '⚡ Loaded 20 kV 2×600 mL CO₂ + BDD Hypercharging HCOO⁻! Click Turn Power ON + 60× Fast.'
    );
  }
}

function autoBuildCurrentLesson() {
  const pid = state.protocol;
  if (pid === 'sandbox') return;
  const info = engine.viewFor(state).protocolInfo;
  const acts: LabAction[] = [{ type: 'set_protocol', protocol: pid }, { type: 'set_power', power: info.recommendedPower }];

  if (pid === 'new_9v_dual') acts.push({ type: 'set_battery_count', count: 4 });
  if (info.requirePolarityCheck) {
    if (info.recommendedPower === 'super_zapper') {
      acts.push(
        { type: 'toggle_power', on: true },
        { type: 'run_flame_test', target: 'pwr_neg' },
        { type: 'toggle_power', on: false },
        { type: 'toggle_overclock' }
      );
    } else {
      acts.push({ type: 'verify_diode_polarity', side: 'stripe', polarity: 'pos' });
    }
  }
  acts.push(
    { type: 'set_vessel', target: 'A', vessel: info.recommendedVessel },
    { type: 'toggle_foil', target: 'A' },
    { type: 'toggle_insulation', target: 'A' },
    { type: 'fill_water', target: 'A', water: info.recommendedWater },
    { type: 'set_electrode', target: 'A', electrode: info.recommendedElectrode }
  );
  if (info.mode === 'hypercharge') {
    acts.push(
      { type: 'set_vessel', target: 'B', vessel: info.recommendedVessel },
      { type: 'toggle_foil', target: 'B' },
      { type: 'toggle_insulation', target: 'B' },
      { type: 'fill_water', target: 'B', water: 'tap' },
      { type: 'set_electrode', target: 'B', electrode: pid === 'new_9v_dual' ? 'spoon' : 'copper' }
    );
  }
  acts.push({ type: 'auto_wire_recommended' });
  if (info.recommendedPower !== 'battery_9v') acts.push({ type: 'toggle_gloves' });

  runBatchPreset(acts, `⚡ Auto-built full ${info.shortName} rig! Ready to Turn Power ON and charge.`);
}

document.getElementById('btn-auto-build-rig')?.addEventListener('click', autoBuildCurrentLesson);
document.getElementById('btn-changelog')?.addEventListener('click', () => {
  document.getElementById('changelog-modal')!.hidden = false;
});
document.getElementById('btn-close-changelog')?.addEventListener('click', () => {
  document.getElementById('changelog-modal')!.hidden = true;
});
document.getElementById('btn-changelog-ok')?.addEventListener('click', () => {
  document.getElementById('changelog-modal')!.hidden = true;
});

document.getElementById('btn-save-sandbox')?.addEventListener('click', () => {
  try {
    localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
    const toastEl = document.getElementById('live-toast')!;
    toastEl.textContent = '💾 Saved custom Sandbox workbench to browser storage!';
    toastEl.className = 'live-toast success';
    toastEl.hidden = false;
  } catch {
    // ignore storage errors
  }
});

document.getElementById('btn-load-sandbox')?.addEventListener('click', () => {
  try {
    const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) {
      const toastEl = document.getElementById('live-toast')!;
      toastEl.textContent = 'No saved Sandbox preset yet — click "💾 Save" first!';
      toastEl.className = 'live-toast warn';
      toastEl.hidden = false;
      return;
    }
    const snap = JSON.parse(raw) as WorldState;
    undoStack.push(structuredClone(state));
    state = engine.applyAction(state, 'player', { type: 'load_snapshot', snapshot: snap }, {});
    viewport.selectedItem = null;
    selectionBar.hidden = true;
    lastSelectionHtml = '';
    sampleGraph(true);
    syncUI();
  } catch {
    // ignore parse errors
  }
});

document.getElementById('btn-reset')!.addEventListener('click', () => {
  viewport.selectedItem = null;
  selectionBar.hidden = true;
  lastSelectionHtml = '';
  document.getElementById('report-modal')!.hidden = true;
  dispatch({ type: 'reset' });
});

const zoomBtn = document.getElementById('btn-zoom');
const syncZoomLabel = () => {
  if (zoomBtn) {
    const pct = Math.round(viewport.getZoom() * 100);
    const st = zoomBtn.querySelector('.vm-state');
    if (st) st.textContent = `${pct}%`;
    zoomBtn.classList.toggle('active-cyan', pct !== 100);
    zoomBtn.title = `Workbench Zoom: ${pct}% (click to cycle or scroll/pinch)`;
  }
};
zoomBtn?.addEventListener('click', () => {
  const cur = viewport.getZoom();
  const next = cur > 1.15 ? 0.85 : cur < 0.92 ? 1.0 : 1.25;
  viewport.resetPan();
  viewport.setZoom(next);
  syncZoomLabel();
});
canvas.addEventListener('wheel', () => requestAnimationFrame(syncZoomLabel), { passive: true });

document.getElementById('btn-music')!.addEventListener('click', (e) => {
  audio.ensure();
  const res = audio.cycleMusicMode();
  const b = e.currentTarget as HTMLElement;
  const cleanName = String(res.label || 'Off').replace(/^[^\w]+/u, '').trim() || 'Off';
  const st = b.querySelector('.vm-state');
  if (st) st.textContent = res.enabled ? cleanName : 'OFF';
  b.className = `vm-item ${res.enabled ? 'active-cyan' : ''}`;
});

document.getElementById('btn-sfx')!.addEventListener('click', (e) => {
  const next = !audio.sfxMuted;
  audio.setSfxMuted(next);
  const b = e.currentTarget as HTMLElement;
  const st = b.querySelector('.vm-state');
  if (st) st.textContent = next ? 'MUTED' : 'ON';
  b.className = `vm-item ${next ? '' : 'active-cyan'}`;
});

document.getElementById('btn-labels')!.addEventListener('click', (e) => {
  showLabels = !showLabels;
  viewport.setShowLabels(showLabels);
  const b = e.currentTarget as HTMLElement;
  const st = b.querySelector('.vm-state');
  if (st) st.textContent = showLabels ? 'ON' : 'OFF';
  b.className = `vm-item ${showLabels ? 'active-cyan' : ''}`;
});

document.getElementById('btn-collapse-step')!.addEventListener('click', (e) => {
  e.stopPropagation();
  const b = document.getElementById('step-body')!;
  setStepCardCollapsed(!b.hidden);
});
document.getElementById('btn-mini-assist')?.addEventListener('click', (e) => {
  e.stopPropagation();
  assistCurrentStep();
});
document.getElementById('step-top-bar')?.addEventListener('click', () => {
  const b = document.getElementById('step-body')!;
  if (b.hidden) setStepCardCollapsed(false);
});

// Auto-apply clean mobile / tablet layout defaults (zero overlap on phones & short landscape)
let lastLayoutBucket: 'phone' | 'tablet' | 'desktop' | null = null;
const applyResponsiveDefaults = () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const bucket: 'phone' | 'tablet' | 'desktop' =
    w <= 767 || h <= 520 ? 'phone' : w < 960 ? 'tablet' : 'desktop';
  if (bucket !== lastLayoutBucket) {
    lastLayoutBucket = bucket;
    if (bucket === 'phone') {
      toggleGraph(false);
      setStepCardCollapsed(true);
    } else if (bucket === 'tablet') {
      toggleGraph(false);
      setStepCardCollapsed(false);
    } else {
      setStepCardCollapsed(false);
    }
  }
  viewport.resize();
};
applyResponsiveDefaults();
window.addEventListener('resize', applyResponsiveDefaults);

document.getElementById('btn-grimoire')!.addEventListener('click', () => {
  document.getElementById('grimoire-modal')!.hidden = false;
});
document.getElementById('btn-close-grimoire')!.addEventListener('click', () => {
  document.getElementById('grimoire-modal')!.hidden = true;
});
document.getElementById('btn-shoppe')?.addEventListener('click', openShoppeModal);
document.getElementById('btn-compare')?.addEventListener('click', () => {
  audio.playClipSnap();
  compareLab.open();
});
document.getElementById('btn-efield')?.addEventListener('click', () => {
  audio.playClipSnap();
  efieldLab.open(true);
});
document.getElementById('btn-close-shoppe')?.addEventListener('click', () => {
  document.getElementById('shoppe-modal')!.hidden = true;
});
document.getElementById('btn-shoppe-load-bench')?.addEventListener('click', () => {
  shoppeBasket.loadFromBench(engine.viewFor(state));
  syncShoppeBadge(shoppeBasket);
  renderShoppeModal(shoppeBasket);
  audio.playClipSnap();
});
document.getElementById('btn-shoppe-clear')?.addEventListener('click', () => {
  shoppeBasket.clear();
  syncShoppeBadge(shoppeBasket);
  renderShoppeModal(shoppeBasket);
});
document.getElementById('btn-report-shoppe')?.addEventListener('click', () => {
  document.getElementById('report-modal')!.hidden = true;
  shoppeBasket.loadFromBench(engine.viewFor(state));
  syncShoppeBadge(shoppeBasket);
  openShoppeModal();
});
document.getElementById('btn-close-report')!.addEventListener('click', () => {
  document.getElementById('report-modal')!.hidden = true;
});
document.getElementById('btn-report-stay')!.addEventListener('click', () => {
  document.getElementById('report-modal')!.hidden = true;
});
document.getElementById('btn-report-next')!.addEventListener('click', () => {
  document.getElementById('report-modal')!.hidden = true;
  const order = engine.meta.protocols;
  const nextIdx = (order.indexOf(state.protocol) + 1) % order.length;
  switchBottomTab('build');
  dispatch({ type: 'set_protocol', protocol: order[nextIdx] });
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'SELECT' || tag === 'INPUT') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undoLastAction();
  } else if (e.code === 'Space') {
    e.preventDefault();
    dispatch({ type: 'toggle_power' });
  } else if (e.code === 'Escape') {
    viewport.cancelInteraction();
    viewport.selectedItem = null;
    selectionBar.hidden = true;
    lastSelectionHtml = '';
    closeDiodeModal();
    document.getElementById('grimoire-modal')!.hidden = true;
    document.getElementById('report-modal')!.hidden = true;
    document.getElementById('shoppe-modal')!.hidden = true;
    document.getElementById('changelog-modal')!.hidden = true;
    closeViewMenu();
    compareLab.close();
    efieldLab.close();
  } else if (e.key === 'm' || e.key === 'M') {
    audio.setSfxMuted(!audio.sfxMuted);
  }
});

window.addEventListener('resize', () => viewport.resize());

// Main Loop
let lastFrame = performance.now();
let accum = 0;
const STEP = 1 / engine.meta.tickRate;

function frame(now: number) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  accum += dt;

  let stepped = false;
  while (accum >= STEP) {
    state = engine.applyAction(state, 'player', { type: 'tick', dt: STEP }, {});
    accum -= STEP;
    stepped = true;
  }

  const activeBackwash =
    !state.power.isOn &&
    state.power.type !== null &&
    state.power.type !== 'battery_9v' &&
    !state.power.blockingDiode &&
    state.vesselA.electrodeDipped &&
    state.vesselB.electrodeDipped &&
    Math.abs(state.vesselA.netChargeNc) > 1.5;
  const activeBoundDrain = !state.power.isOn && state.vesselA.electrodeDipped && Math.abs(state.vesselA.boundChargeNc) > 0.2;

  if (stepped && (state.power.isOn || activeBackwash || activeBoundDrain)) {
    if (state.safety.lastEventTick !== lastHazardTick && state.safety.lastEventTick >= 0) {
      lastHazardTick = state.safety.lastEventTick;
      if (state.safety.lastEvent === 'shock') {
        viewport.triggerShockFlash();
        audio.playArcZap();
      } else if (state.safety.lastEvent === 'arc') {
        viewport.triggerArcFlash();
        audio.playArcZap();
      } else if (state.safety.lastEvent === 'backwash') {
        viewport.triggerBackwash();
        audio.playBackwashDrain();
      }
    }
    sampleGraph(false);
    syncUI();
  }

  viewport.render();

  fpsFrames += 1;
  if (now - fpsLastTime >= 1000) {
    currentFps = fpsFrames;
    fpsFrames = 0;
    fpsLastTime = now;
  }

  requestAnimationFrame(frame);
}

// OpenGame Client Hook Contract
(window as any).__omGame = {
  getState() {
    const v = engine.viewFor(state);
    return {
      selfId: 'player',
      players: { player: { connected: true, x: 0, z: 0 } },
      phase: v.phase,
      protocol: v.protocol,
      volts: v.volts,
      bwUcL: v.bwUcL,
      cwUcL: v.cwUcL,
      species: v.vesselA.ionSpecies,
      safety: v.safety,
      result: v.grade,
    };
  },
  getStats() {
    const s = viewport.getStats();
    return {
      fps: currentFps,
      drawCalls: s.drawCalls,
      spritesLoaded: s.spritesLoaded,
      totalSprites: s.totalSprites,
      entities: state.wires.length + (state.vesselB.type ? 2 : state.vesselA.type ? 1 : 0),
      tick: state.tick,
    };
  },
  sendAction(action: LabAction) {
    dispatch(action);
    return engine.summarize(state);
  },
};

initServiceWorkerUpdates();
syncShoppeBadge(shoppeBasket);
sampleGraph(true);
syncUI();
requestAnimationFrame(frame);
