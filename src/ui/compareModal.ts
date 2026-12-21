/**
 * Water Wizard Simulator — Option B: Interactive A/B Experiment Compare Lab
 * Lets users compare two setups side-by-side (change 1 parameter on Rig B),
 * watch synced live dual charge curves + live vessel schematics, read physics
 * explanations with clickable wizard.talk links, and load either rig onto the bench.
 */

import * as engine from '../core/engine.ts';
import {
  buildWorldFromCompareConfig,
  cloneCompareConfig,
  COMPARE_BASE_PRESETS,
  COMPARE_BATTLES,
  createCompareRunner,
  explainCompareDelta,
  extractCompareConfigFromWorld,
  getDiffKeys,
  getRigVoltage,
  stepCompareRunner,
  type CompareRigConfig,
  type CompareRunnerState,
} from '../core/compare.ts';
import type { ElectrodeId, PowerId, VesselId, WaterId, WorldState } from '../core/types.ts';
import { formatCharge } from './modals.ts';
import { linkifyReferences } from './references.ts';

export interface CompareModalHooks {
  getBenchState: () => WorldState;
  onLoadWorldOnBench: (world: WorldState, label: string) => void;
  onSoundClick: () => void;
}

export class CompareLabController {
  private modal: HTMLElement;
  private hooks: CompareModalHooks;

  private cfgA: CompareRigConfig;
  private cfgB: CompareRigConfig;
  private runnerA: CompareRunnerState;
  private runnerB: CompareRunnerState;
  private durationSec = 180;
  private running = false;
  private rafId: number | null = null;
  private lastRafMs = 0;

  constructor(modal: HTMLElement, hooks: CompareModalHooks) {
    this.modal = modal;
    this.hooks = hooks;

    // Default to the first curated battle ("Smaller CW Beaker 350 mL vs 150 mL")
    const initial = COMPARE_BATTLES[0];
    this.cfgA = cloneCompareConfig(initial.rigA);
    this.cfgB = cloneCompareConfig(initial.rigB);
    this.durationSec = initial.durationSec;
    this.runnerA = createCompareRunner(this.cfgA);
    this.runnerB = createCompareRunner(this.cfgB);

    this._populateSelects();
    this._bindEvents();
    this._renderRigForms();
    // Pre-run instant comparison on open so the user immediately sees a rich live comparison
    this.runInstant();
  }

  public open() {
    this.modal.hidden = false;
    this._renderAll();
  }

  public close() {
    this.stop();
    this.modal.hidden = true;
  }

  public isOpen(): boolean {
    return !this.modal.hidden;
  }

  public loadBattle(battleId: string, instant = true) {
    const battle = COMPARE_BATTLES.find((b) => b.id === battleId);
    if (!battle) return;
    this.stop();
    this.cfgA = cloneCompareConfig(battle.rigA);
    this.cfgB = cloneCompareConfig(battle.rigB);
    this.durationSec = battle.durationSec;
    const durSel = document.getElementById('cmp-duration') as HTMLSelectElement | null;
    if (durSel) durSel.value = String(this.durationSec);
    this._resetRunners();
    this._renderRigForms();
    if (instant) this.runInstant();
    else this._renderAll();
  }

  public loadBasePreset(presetKey: string) {
    const preset = COMPARE_BASE_PRESETS[presetKey];
    if (!preset) return;
    this.stop();
    this.cfgA = cloneCompareConfig(preset.config);
    this.cfgB = cloneCompareConfig(preset.config);
    this._resetRunners();
    this._renderRigForms();
    this.runInstant();
  }

  public importFromBench() {
    this.stop();
    const bench = this.hooks.getBenchState();
    const extracted = extractCompareConfigFromWorld(bench);
    this.cfgA = cloneCompareConfig(extracted);
    this.cfgB = cloneCompareConfig(extracted);
    this._resetRunners();
    this._renderRigForms();
    this.runInstant();
  }

  public syncBtoA() {
    this.stop();
    this.cfgB = cloneCompareConfig(this.cfgA);
    this._resetRunners();
    this._renderRigForms();
    this.runInstant();
  }

  public resetRace() {
    this.stop();
    this._resetRunners();
    this._renderAll();
  }

  public startLiveRace() {
    if (this.running) {
      this.stop();
      this._syncPlayButton();
      return;
    }
    if (this.runnerA.elapsedSec >= this.durationSec - 0.1) {
      this._resetRunners();
    }
    this.running = true;
    this.lastRafMs = performance.now();
    this._syncPlayButton();
    const loop = (now: number) => {
      if (!this.running) return;
      const realDt = Math.min(0.08, (now - this.lastRafMs) / 1000);
      this.lastRafMs = now;
      // Complete the full race in ~5.5 real seconds so watching the curves race feels snappy
      const simSpeed = this.durationSec / 5.5;
      const rem = Math.max(0, this.durationSec - this.runnerA.elapsedSec);
      const step = Math.min(rem, realDt * simSpeed);
      if (step > 0) {
        stepCompareRunner(this.runnerA, step);
        stepCompareRunner(this.runnerB, step);
      }
      this._renderAll();
      if (this.runnerA.elapsedSec >= this.durationSec - 0.01) {
        this.stop();
        this._syncPlayButton();
        return;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public runInstant() {
    this.stop();
    this._resetRunners();
    stepCompareRunner(this.runnerA, this.durationSec);
    stepCompareRunner(this.runnerB, this.durationSec);
    this._syncPlayButton();
    this._renderAll();
  }

  public stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._syncPlayButton();
  }

  private _resetRunners() {
    this.runnerA = createCompareRunner(this.cfgA);
    this.runnerB = createCompareRunner(this.cfgB);
  }

  private _syncPlayButton() {
    const btn = document.getElementById('btn-cmp-play');
    if (!btn) return;
    btn.textContent = this.running ? '⏸ Pause Race' : '▶ Animate Race';
    btn.classList.toggle('active-cyan', this.running);
  }

  private _populateSelects() {
    const battleSel = document.getElementById('cmp-battle-select') as HTMLSelectElement | null;
    if (battleSel) {
      const battleOpts = COMPARE_BATTLES.map(
        (b) => `<option value="battle:${b.id}">${b.label}</option>`
      ).join('');
      const equalOpts = Object.entries(COMPARE_BASE_PRESETS)
        .map(([k, p]) => `<option value="equal:${k}">Start Both Equal: ${p.label}</option>`)
        .join('');
      battleSel.innerHTML = `
        <optgroup label="⚔️ Ready-Made A vs. B Comparisons">${battleOpts}</optgroup>
        <optgroup label="🧪 Start Both Sides Equal (Test 1 Variable)">${equalOpts}<option value="equal:__bench__">Start Both Equal: Current Main Bench</option></optgroup>
      `;
    }

    const baseOptsHtml = Object.entries(COMPARE_BASE_PRESETS)
      .map(([k, p]) => `<option value="${k}">${p.label}</option>`)
      .join('');

    const presetA = document.getElementById('cmp-preset-a') as HTMLSelectElement | null;
    if (presetA) {
      presetA.innerHTML = `
        <option value="">Load Preset into A…</option>
        ${baseOptsHtml}
        <option value="__bench__">📥 Copy Current Main Bench</option>
        <option value="__copy_other__">⇄ Copy Rig B → Rig A</option>
      `;
    }
    const presetB = document.getElementById('cmp-preset-b') as HTMLSelectElement | null;
    if (presetB) {
      presetB.innerHTML = `
        <option value="">Load Preset into B…</option>
        <option value="__copy_other__">⇄ Reset B to Match Rig A</option>
        ${baseOptsHtml}
        <option value="__bench__">📥 Copy Current Main Bench</option>
      `;
    }
  }

  private _applySingleSidePreset(side: 'A' | 'B', val: string) {
    if (!val) return;
    this.stop();
    let nextCfg: CompareRigConfig | null = null;
    if (val === '__copy_other__') {
      nextCfg = cloneCompareConfig(side === 'A' ? this.cfgB : this.cfgA);
    } else if (val === '__bench__') {
      nextCfg = extractCompareConfigFromWorld(this.hooks.getBenchState());
    } else if (COMPARE_BASE_PRESETS[val]) {
      nextCfg = cloneCompareConfig(COMPARE_BASE_PRESETS[val].config);
    }
    if (!nextCfg) return;
    if (side === 'A') this.cfgA = nextCfg;
    else this.cfgB = nextCfg;
    this._resetRunners();
    this._renderRigForms();
    this.runInstant();
  }

  private _bindEvents() {
    document.getElementById('btn-close-compare')?.addEventListener('click', () => this.close());
    document.getElementById('btn-cmp-close-foot')?.addEventListener('click', () => this.close());

    document.getElementById('cmp-battle-select')?.addEventListener('change', (e) => {
      const raw = (e.target as HTMLSelectElement).value;
      this.hooks.onSoundClick();
      if (raw.startsWith('battle:')) {
        this.loadBattle(raw.slice(7), true);
      } else if (raw === 'equal:__bench__') {
        this.importFromBench();
      } else if (raw.startsWith('equal:')) {
        this.loadBasePreset(raw.slice(6));
      }
    });

    document.getElementById('cmp-preset-a')?.addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      if (!sel.value) return;
      this.hooks.onSoundClick();
      this._applySingleSidePreset('A', sel.value);
      sel.value = '';
    });

    document.getElementById('cmp-preset-b')?.addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      if (!sel.value) return;
      this.hooks.onSoundClick();
      this._applySingleSidePreset('B', sel.value);
      sel.value = '';
    });

    document.getElementById('cmp-duration')?.addEventListener('change', (e) => {
      this.durationSec = Number((e.target as HTMLSelectElement).value) || 180;
      this.runInstant();
    });

    document.getElementById('btn-cmp-play')?.addEventListener('click', () => {
      this.hooks.onSoundClick();
      this.startLiveRace();
    });

    document.getElementById('btn-cmp-load-a')?.addEventListener('click', () => {
      const world = buildWorldFromCompareConfig(this.cfgA);
      this.close();
      this.hooks.onLoadWorldOnBench(world, 'Rig A (Baseline)');
    });

    document.getElementById('btn-cmp-load-b')?.addEventListener('click', () => {
      const world = buildWorldFromCompareConfig(this.cfgB);
      this.close();
      this.hooks.onLoadWorldOnBench(world, 'Rig B (Variant)');
    });

    // Delegated parameter change handler for both Rig A and Rig B forms
    this.modal.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement | HTMLInputElement;
      const side = el.dataset.cmpSide as 'A' | 'B' | undefined;
      const field = el.dataset.cmpField as keyof CompareRigConfig | undefined;
      if (!side || !field) return;
      const target = side === 'A' ? this.cfgA : this.cfgB;
      this._applyField(target, field, el);
      this._renderRigForms();
      this.runInstant();
    });
  }

  private _applyField(
    cfg: CompareRigConfig,
    field: keyof CompareRigConfig,
    el: HTMLSelectElement | HTMLInputElement
  ) {
    const val = el.value;
    switch (field) {
      case 'mode':
        cfg.mode = val === 'classic' ? 'classic' : 'hypercharge';
        break;
      case 'power':
        cfg.power = val as PowerId;
        if (cfg.power === 'battery_9v' && cfg.batteryCount < 1) cfg.batteryCount = 4;
        break;
      case 'batteryCount':
        cfg.batteryCount = Math.max(1, Math.min(8, Number(val) || 1));
        break;
      case 'overclock':
        cfg.overclock = val === 'true';
        break;
      case 'vesselA':
        cfg.vesselA = val as VesselId;
        break;
      case 'volumeA':
        cfg.volumeA = Number(val) || 350;
        break;
      case 'foilHeightA':
        cfg.foilHeightA = Number(val) || 65;
        break;
      case 'sleevedA':
        cfg.sleevedA = val === 'true';
        break;
      case 'waterA':
        cfg.waterA = val as WaterId;
        break;
      case 'electrodeA':
        cfg.electrodeA = val as ElectrodeId;
        break;
      case 'vesselB':
        cfg.vesselB = val as VesselId;
        break;
      case 'volumeB':
        cfg.volumeB = Number(val) || 350;
        break;
      case 'foilHeightB':
        cfg.foilHeightB = Number(val) || 65;
        break;
      case 'sleevedB':
        cfg.sleevedB = val === 'true';
        break;
      case 'humidity':
        cfg.humidity = val === 'humid' ? 'humid' : 'dry';
        break;
    }
  }

  private _renderRigForms() {
    const diffs = new Set(getDiffKeys(this.cfgA, this.cfgB));
    const formA = document.getElementById('cmp-form-a');
    const formB = document.getElementById('cmp-form-b');
    if (formA) formA.innerHTML = this._buildRigFormHtml('A', this.cfgA, diffs);
    if (formB) formB.innerHTML = this._buildRigFormHtml('B', this.cfgB, diffs);
  }

  private _buildRigFormHtml(
    side: 'A' | 'B',
    cfg: CompareRigConfig,
    diffs: Set<keyof CompareRigConfig>
  ): string {
    const diffCls = (k: keyof CompareRigConfig) => (side === 'B' && diffs.has(k) ? 'cmp-diff' : '');
    const opt = (val: string | number, cur: string | number, label: string) =>
      `<option value="${val}"${String(val) === String(cur) ? ' selected' : ''}>${label}</option>`;

    const powerExtra =
      cfg.power === 'super_zapper'
        ? `<label class="cmp-row ${diffCls('overclock')}"><span>Voltage</span>
            <select data-cmp-side="${side}" data-cmp-field="overclock">
              ${opt('false', String(cfg.overclock), '12,000 V (Standard)')}
              ${opt('true', String(cfg.overclock), '20,000 V (5V Overclock)')}
            </select></label>`
        : cfg.power === 'battery_9v'
        ? `<label class="cmp-row ${diffCls('batteryCount')}"><span>9V Stack</span>
            <select data-cmp-side="${side}" data-cmp-field="batteryCount">
              ${[1, 2, 4, 6, 8].map((n) => opt(n, cfg.batteryCount, `${n}× 9V (${n * 9} V)`)).join('')}
            </select></label>`
        : '';

    const vesselBSection =
      cfg.mode === 'hypercharge'
        ? `<div class="cmp-subhead">Vessel B · Cursed (+) Counter-Vessel</div>
          <div class="cmp-grid-4">
            <label class="cmp-row ${diffCls('vesselB')}"><span>Material</span>
              <select data-cmp-side="${side}" data-cmp-field="vesselB">
                ${opt('thin_beaker', cfg.vesselB, 'Thin 1mm')}
                ${opt('thick_glass', cfg.vesselB, 'Thick 3mm')}
                ${opt('plastic_bag', cfg.vesselB, 'Bag 30µm')}
              </select></label>
            <label class="cmp-row ${diffCls('volumeB')}"><span>Volume</span>
              <select data-cmp-side="${side}" data-cmp-field="volumeB">
                ${[150, 250, 350, 600].map((v) => opt(v, cfg.volumeB, `${v} mL`)).join('')}
              </select></label>
            <label class="cmp-row ${diffCls('foilHeightB')}"><span>Foil</span>
              <select data-cmp-side="${side}" data-cmp-field="foilHeightB">
                ${[50, 65, 75, 82, 86, 92].map((h) => opt(h, cfg.foilHeightB, `${h}%`)).join('')}
              </select></label>
            <label class="cmp-row ${diffCls('sleevedB')}"><span>Sleeve</span>
              <select data-cmp-side="${side}" data-cmp-field="sleevedB">
                ${opt('true', String(cfg.sleevedB), 'Sleeved')}
                ${opt('false', String(cfg.sleevedB), 'Bare')}
              </select></label>
          </div>`
        : '';

    return `
      <div class="cmp-grid-3">
        <label class="cmp-row ${diffCls('mode')}"><span>Topology</span>
          <select data-cmp-side="${side}" data-cmp-field="mode">
            ${opt('hypercharge', cfg.mode, '2-Vessel Hyper')}
            ${opt('classic', cfg.mode, '1-Vessel Lift')}
          </select></label>
        <label class="cmp-row ${diffCls('power')}"><span>Power</span>
          <select data-cmp-side="${side}" data-cmp-field="power">
            ${opt('battery_9v', cfg.power, '9V Stack')}
            ${opt('zapper', cfg.power, 'Zapper 1.5kV')}
            ${opt('super_zapper', cfg.power, 'Super 12–20kV')}
          </select></label>
        ${powerExtra || `<label class="cmp-row ${diffCls('humidity')}"><span>Room Air</span>
          <select data-cmp-side="${side}" data-cmp-field="humidity">
            ${opt('dry', cfg.humidity, 'Dry (28%)')}
            ${opt('humid', cfg.humidity, 'Humid (74%)')}
          </select></label>`}
        ${powerExtra ? `<label class="cmp-row ${diffCls('humidity')}"><span>Room Air</span>
          <select data-cmp-side="${side}" data-cmp-field="humidity">
            ${opt('dry', cfg.humidity, 'Dry (28%)')}
            ${opt('humid', cfg.humidity, 'Humid (74%)')}
          </select></label>` : ''}
      </div>
      <div class="cmp-subhead">Vessel A · Blessed (−) Vessel</div>
      <div class="cmp-grid-3">
        <label class="cmp-row ${diffCls('vesselA')}"><span>Material</span>
          <select data-cmp-side="${side}" data-cmp-field="vesselA">
            ${opt('thin_beaker', cfg.vesselA, 'Thin 1mm')}
            ${opt('thick_glass', cfg.vesselA, 'Thick 3mm')}
            ${opt('plastic_bag', cfg.vesselA, 'Bag 30µm')}
          </select></label>
        <label class="cmp-row ${diffCls('volumeA')}"><span>Volume</span>
          <select data-cmp-side="${side}" data-cmp-field="volumeA">
            ${[150, 250, 350, 600].map((v) => opt(v, cfg.volumeA, `${v} mL`)).join('')}
          </select></label>
        <label class="cmp-row ${diffCls('foilHeightA')}"><span>Foil Wrap</span>
          <select data-cmp-side="${side}" data-cmp-field="foilHeightA">
            ${[50, 65, 75, 82, 86, 92].map((h) => opt(h, cfg.foilHeightA, `${h}%`)).join('')}
          </select></label>
        <label class="cmp-row ${diffCls('sleevedA')}"><span>Sleeve</span>
          <select data-cmp-side="${side}" data-cmp-field="sleevedA">
            ${opt('true', String(cfg.sleevedA), 'Sleeved')}
            ${opt('false', String(cfg.sleevedA), 'Bare Foil')}
          </select></label>
        <label class="cmp-row ${diffCls('waterA')}"><span>Liquid</span>
          <select data-cmp-side="${side}" data-cmp-field="waterA">
            ${opt('distilled', cfg.waterA, '💧 Distilled (OH⁻)')}
            ${opt('co2_distilled', cfg.waterA, '🫧 CO₂ (HCOO⁻)')}
            ${opt('tap', cfg.waterA, '🚰 Tap Water')}
            ${opt('raw_milk', cfg.waterA, '🥛 Raw Milk')}
            ${opt('pasteurized_milk', cfg.waterA, '🥛 Past. Milk')}
            ${opt('orange_juice', cfg.waterA, '🍊 Orange Juice')}
            ${opt('tea', cfg.waterA, '🍵 Hot Tea (Steam)')}
            ${opt('coffee', cfg.waterA, '☕ Coffee (Steam)')}
          </select></label>
        <label class="cmp-row ${diffCls('electrodeA')}"><span>Electrode</span>
          <select data-cmp-side="${side}" data-cmp-field="electrodeA">
            ${opt('platinum', cfg.electrodeA, 'Platinum')}
            ${opt('bdd', cfg.electrodeA, 'BDD Diamond')}
            ${opt('copper', cfg.electrodeA, 'Copper')}
            ${opt('spoon', cfg.electrodeA, 'Steel Spoon')}
          </select></label>
      </div>
      ${vesselBSection}
    `;
  }

  private _renderAll() {
    this._renderSchematic('cmp-preview-a', this.runnerA, '#00d1ff');
    this._renderSchematic('cmp-preview-b', this.runnerB, '#ffde32');
    this._renderRigMetrics();
    this._renderDualChart();
    this._renderVerdict();
  }

  private _renderSchematic(canvasId: string, runner: CompareRunnerState, accent: string) {
    const c = document.getElementById(canvasId) as HTMLCanvasElement | null;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    const cfg = runner.config;
    const view = engine.viewFor(runner.world);

    ctx.clearRect(0, 0, w, h);

    // Subtle workbench table gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#07101f');
    bg.addColorStop(0.75, '#0b182c');
    bg.addColorStop(1, '#122238');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Desk horizon line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, h - 18);
    ctx.lineTo(w, h - 18);
    ctx.stroke();

    // Humid mist speckles
    if (cfg.humidity === 'humid') {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.14)';
      for (let i = 0; i < 18; i++) {
        const mx = (i * 37 + 15) % w;
        const my = (i * 23 + 11) % (h - 22);
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Power box on left (proportioned for 460x92 aspect ratio!)
    const volts = getRigVoltage(cfg);
    ctx.fillStyle = runner.hazardNote ? 'rgba(255, 59, 92, 0.25)' : 'rgba(15, 26, 48, 0.95)';
    ctx.strokeStyle = runner.hazardNote ? '#ff3b5c' : accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(24, 28, 78, 44, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eaf2fc';
    ctx.font = '800 12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(volts >= 1000 ? `${(volts / 1000).toFixed(volts % 1000 === 0 ? 0 : 1)} kV` : `${volts} V`, 63, 48);
    ctx.fillStyle = '#93a8c7';
    ctx.font = '700 8.5px Inter, system-ui, sans-serif';
    ctx.fillText(cfg.power === 'battery_9v' ? '9V DC' : cfg.power === 'zapper' ? 'ZAPPER' : 'SUPER', 63, 62);

    const drawMiniVessel = (
      cx: number,
      vType: VesselId,
      volMl: number,
      foilPct: number,
      sleeved: boolean,
      chargeUcL: number,
      isNegative: boolean,
      label: string
    ) => {
      const scale = 0.72 + (volMl / 600) * 0.34;
      const vw = Math.round((vType === 'plastic_bag' ? 46 : 48) * scale);
      const vh = Math.round(52 * scale);
      const bx = cx - vw / 2;
      const by = h - 18 - vh;

      // Volumetric charge glow behind vessel
      const intensity = Math.min(1, Math.log10(1 + Math.abs(chargeUcL)) / 4.2);
      if (intensity > 0.05 && !runner.hazardNote) {
        const glowColor = isNegative
          ? view.vesselA.ionSpecies === 'HCOO-'
            ? `rgba(16, 245, 196, ${0.18 + intensity * 0.38})`
            : `rgba(0, 209, 255, ${0.18 + intensity * 0.38})`
          : `rgba(255, 59, 92, ${0.16 + intensity * 0.34})`;
        const g = ctx.createRadialGradient(cx, by + vh * 0.5, 4, cx, by + vh * 0.5, vw * 0.95);
        g.addColorStop(0, glowColor);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - vw, by - 14, vw * 2, vh + 24);
      }

      // Liquid fill inside mini vessel (shows authentic potion color for Milk, OJ, Tea, Coffee!)
      const waterH = Math.round(vh * (0.48 + (volMl / 600) * 0.28));
      const wSpecA = isNegative ? engine.WATER_SPECS[cfg.waterA] : null;
      if (wSpecA?.isPotion) {
        ctx.fillStyle = wSpecA.visual.mid;
        ctx.fillRect(bx + 2, by + vh - waterH, vw - 4, waterH - 2);
        if (wSpecA.visual.steam) {
          ctx.strokeStyle = 'rgba(226, 242, 255, 0.55)';
          ctx.lineWidth = 1.2;
          for (let s = -1; s <= 1; s++) {
            ctx.beginPath();
            ctx.moveTo(cx + s * 7, by - 2);
            ctx.quadraticCurveTo(cx + s * 7 + 3, by - 8, cx + s * 7 - 2, by - 13);
            ctx.stroke();
          }
        }
      } else {
        ctx.fillStyle = isNegative
          ? view.vesselA.ionSpecies === 'HCOO-'
            ? 'rgba(16, 245, 196, 0.35)'
            : 'rgba(0, 209, 255, 0.34)'
          : 'rgba(255, 77, 109, 0.32)';
        ctx.fillRect(bx + 2, by + vh - waterH, vw - 4, waterH - 2);
      }

      // Foil wrap band
      const foilH = Math.round(vh * (foilPct / 100));
      ctx.fillStyle = 'rgba(203, 213, 225, 0.62)';
      ctx.fillRect(bx - 1, by + vh - foilH, vw + 2, foilH);

      // Plastic sleeve shimmer
      if (sleeved) {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
        ctx.setLineDash([3, 2]);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx - 3, by + vh - foilH - 2, vw + 6, foilH + 4);
        ctx.setLineDash([]);
      }

      // Vessel wall (thick glass = heavier border, plastic bag = curved translucent pouch)
      ctx.strokeStyle =
        vType === 'thick_glass'
          ? 'rgba(226, 232, 240, 0.92)'
          : vType === 'plastic_bag'
          ? 'rgba(148, 163, 184, 0.72)'
          : 'rgba(186, 230, 253, 0.85)';
      ctx.lineWidth = vType === 'thick_glass' ? 3.2 : vType === 'plastic_bag' ? 1.2 : 1.8;
      ctx.beginPath();
      ctx.roundRect(bx, by, vw, vh, vType === 'plastic_bag' ? 8 : 3);
      ctx.stroke();

      // Electrode rod dipped into top
      ctx.strokeStyle = isNegative ? '#00d1ff' : '#ff4d6d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, by - 9);
      ctx.lineTo(cx, by + Math.round(vh * 0.42));
      ctx.stroke();

      // Label below desk line
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 9.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, h - 5);
    };

    const ax = cfg.mode === 'hypercharge' ? 215 : 245;
    drawMiniVessel(
      ax,
      cfg.vesselA,
      cfg.volumeA,
      cfg.foilHeightA,
      cfg.sleevedA,
      view.bwUcL,
      true,
      `A (−) ${cfg.volumeA} mL`
    );

    if (cfg.mode === 'hypercharge') {
      drawMiniVessel(
        355,
        cfg.vesselB,
        cfg.volumeB,
        cfg.foilHeightB,
        cfg.sleevedB,
        view.cwUcL,
        false,
        `B (+) ${cfg.volumeB} mL`
      );
      // Cross wires schematic
      ctx.strokeStyle = 'rgba(0, 209, 255, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(102, 42);
      ctx.quadraticCurveTo(155, 6, ax, 16);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 77, 109, 0.78)';
      ctx.beginPath();
      ctx.moveTo(102, 52);
      ctx.quadraticCurveTo(228, 2, 355, 16);
      ctx.stroke();
    } else {
      // Ground symbol on right
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(282, h - 32);
      ctx.lineTo(355, h - 32);
      ctx.lineTo(355, h - 20);
      ctx.stroke();
      ctx.fillStyle = '#86efac';
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      ctx.fillText('⏚ 1µF Ground', 355, h - 5);
    }

    // Hazard overlay badge if arc/breakdown tripped
    if (runner.hazardNote) {
      ctx.fillStyle = 'rgba(255, 59, 92, 0.92)';
      ctx.beginPath();
      ctx.roundRect(w - 116, 6, 110, 20, 6);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 9.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ HV FAULT TRIP', w - 61, 19);
    }
  }

  private _renderRigMetrics() {
    const vA = engine.viewFor(this.runnerA.world);
    const vB = engine.viewFor(this.runnerB.world);
    const qA = Math.abs(vA.bwUcL);
    const qB = Math.abs(vB.bwUcL);
    const mvA = Math.abs(this.runnerA.world.vesselA.netChargeNc);
    const mvB = Math.abs(this.runnerB.world.vesselA.netChargeNc);
    const fmtMv = (mv: number) => (mv >= 1000 ? `+${(mv / 1000).toFixed(2)} V` : `+${mv.toFixed(1)} mV`);

    const deltaBadge =
      this.runnerB.hazardNote
        ? `<span class="cmp-badge danger">FAULT</span>`
        : qA > 0.001
        ? (() => {
            const pct = Math.round(((qB - qA) / qA) * 100);
            const cls = pct > 2 ? 'pos' : pct < -2 ? 'neg' : 'neu';
            return `<span class="cmp-badge ${cls}">${pct > 0 ? `+${pct}%` : `${pct}%`} vs A</span>`;
          })()
        : '';

    const elA = document.getElementById('cmp-stats-a');
    if (elA) {
      elA.innerHTML = `
        <span>BW: <strong class="cyan">${formatCharge(vA.bwUcL)}</strong></span>
        <span>1µF: <strong class="gold">${fmtMv(mvA)}</strong></span>
        <span>Purity: <strong>${Math.round(vA.vesselA.purity)}%</strong></span>
        <span>Ions: <strong>${vA.vesselA.ionSpecies === 'neutral' ? 'Neutral' : vA.vesselA.ionSpecies}</strong></span>
      `;
    }
    const elB = document.getElementById('cmp-stats-b');
    if (elB) {
      elB.innerHTML = `
        <span>BW: <strong class="gold">${formatCharge(vB.bwUcL)}</strong> ${deltaBadge}</span>
        <span>1µF: <strong class="gold">${fmtMv(mvB)}</strong></span>
        <span>Purity: <strong>${Math.round(vB.vesselA.purity)}%</strong></span>
        <span>Ions: <strong>${vB.vesselA.ionSpecies === 'neutral' ? 'Neutral' : vB.vesselA.ionSpecies}</strong></span>
      `;
    }
  }

  private _renderDualChart() {
    const c = document.getElementById('cmp-chart') as HTMLCanvasElement | null;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = c.width;
    const h = c.height;
    const padL = 62;
    const padR = 16;
    const padT = 16;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5, 11, 22, 0.92)';
    ctx.fillRect(0, 0, w, h);

    const sA = this.runnerA.samples;
    const sB = this.runnerB.samples;
    const maxY = Math.max(
      0.1,
      ...sA.map((s) => s.bwUcL),
      ...sB.map((s) => s.bwUcL)
    );
    const maxX = Math.max(10, this.durationSec);

    // Horizontal grid lines & Y-axis labels
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const frac = i / 4;
      const y = padT + plotH * (1 - frac);
      ctx.strokeStyle = i === 0 ? 'rgba(148, 163, 184, 0.35)' : 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      const val = maxY * frac;
      const lbl =
        val < 1e-6
          ? '0'
          : val >= 1000
          ? `${(val / 1000).toFixed(1)}k`
          : val >= 1
          ? `${val.toFixed(0)}`
          : `${(val * 1000).toFixed(0)}n`;
      ctx.fillStyle = '#93a8c7';
      ctx.fillText(lbl, padL - 6, y + 3);
    }

    // X-axis time ticks
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const sec = Math.round((maxX * i) / 4);
      const x = padL + (plotW * i) / 4;
      const mm = Math.floor(sec / 60);
      const ss = String(sec % 60).padStart(2, '0');
      ctx.fillStyle = '#93a8c7';
      ctx.fillText(`${mm}:${ss}`, x, h - 6);
    }

    const plotCurve = (samples: typeof sA, color: string, lineWidth: number, dashed = false) => {
      if (samples.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (dashed) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      samples.forEach((p, i) => {
        const x = padL + (Math.min(maxX, p.sec) / maxX) * plotW;
        const y = padT + plotH * (1 - Math.min(1, p.bwUcL / maxY));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoint marker
      const last = samples[samples.length - 1];
      const lx = padL + (Math.min(maxX, last.sec) / maxX) * plotW;
      const ly = padT + plotH * (1 - Math.min(1, last.bwUcL / maxY));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx, ly, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    plotCurve(sA, '#00d1ff', 2.8);
    plotCurve(sB, '#ffde32', 2.8, getDiffKeys(this.cfgA, this.cfgB).length === 0);

    // Synced clock readout top-left of chart
    const clockEl = document.getElementById('cmp-clock');
    if (clockEl) {
      const cur = Math.round(this.runnerA.elapsedSec);
      const mm = Math.floor(cur / 60);
      const ss = String(cur % 60).padStart(2, '0');
      const dmm = Math.floor(this.durationSec / 60);
      const dss = String(this.durationSec % 60).padStart(2, '0');
      const unitLabel = maxY >= 1 ? 'µC/L' : 'nC/L';
      clockEl.textContent = `Time: ${mm}:${ss} / ${dmm}:${dss} · Blessed Water (${unitLabel})`;
    }
  }

  private _renderVerdict() {
    const out = document.getElementById('cmp-verdict');
    if (!out) return;
    const { headline, reasons } = explainCompareDelta(this.runnerA, this.runnerB);
    const bullets = reasons
      .map((r) => `<li>${linkifyReferences(r)}</li>`)
      .join('');
    out.innerHTML = `
      <div class="cmp-verdict-head">${linkifyReferences(headline)}</div>
      <ul class="cmp-verdict-list">${bullets}</ul>
      <div class="cmp-verdict-note">Simulated with Water Wizard Studio's <code>wizard.talk</code>-calibrated model — always verify physical builds with a real 1 µF multimeter (${linkifyReferences('#74')}).</div>
    `;
  }
}
