/**
 * Water Wizard Simulator — Interactive 2D Axisymmetric Electrostatic Field Lab
 * Visualizes the live Finite-Volume Poisson solution (|E| heatmap, φ potential,
 * marching-squares equipotential contours, E-field vector arrows, cutaway vessel
 * geometry, rim corona hotspot marker, and interactive (r, z) hover/touch probe).
 */

import * as engine from '../core/engine.ts';
import {
  CELL_AIR,
  CELL_ELECTRODE,
  CELL_FOIL,
  CELL_GLASS,
  CELL_SLEEVE,
  CELL_WATER,
  solveAxisymmetricPoisson,
  VESSEL_DIELECTRICS,
  type PoissonInput,
  type PoissonSolution,
} from '../core/poissonSolver.ts';
import type { VesselId, WaterId, WorldState } from '../core/types.ts';

export interface EFieldModalHooks {
  getBenchState: () => WorldState;
  onApplyToBench: (input: PoissonInput) => void;
  onSoundClick: () => void;
}

const REGION_NAMES: Record<number, string> = {
  [CELL_AIR]: 'Air',
  [CELL_WATER]: 'Conducting Water (−)',
  [CELL_GLASS]: 'Vessel Dielectric Wall',
  [CELL_FOIL]: 'Aluminum Foil (+)',
  [CELL_ELECTRODE]: 'Dipped Electrode (−)',
  [CELL_SLEEVE]: 'Folded Plastic Sleeve',
};

const EFIELD_PRESETS: Record<string, { label: string; input: PoissonInput }> = {
  super_safe: {
    label: '✅ 20 kV Safe (65% Sleeved · Dry)',
    input: {
      vessel: 'thin_beaker',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 20000,
      topology: 'dual',
      humidity: 'dry',
    },
  },
  super_flashover: {
    label: '🔥 20 kV Rim Flashover (90% Bare)',
    input: {
      vessel: 'thin_beaker',
      volumeMl: 350,
      foilHeightPct: 90,
      sleeved: false,
      voltageV: 20000,
      topology: 'dual',
      humidity: 'dry',
    },
  },
  super_humid: {
    label: '💧 20 kV Humid Moisture Bridge (70% Bare)',
    input: {
      vessel: 'thin_beaker',
      volumeMl: 350,
      foilHeightPct: 70,
      sleeved: false,
      voltageV: 20000,
      topology: 'dual',
      humidity: 'humid',
    },
  },
  bag_breakdown: {
    label: '⚡ 1.5 kV Plastic Bag Breakdown (30 µm)',
    input: {
      vessel: 'plastic_bag',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 1500,
      topology: 'dual',
      humidity: 'dry',
    },
  },
  zapper_thick: {
    label: '🧪 1.5 kV Thick 3 mm Glass (Low C)',
    input: {
      vessel: 'thick_glass',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 1500,
      topology: 'dual',
      humidity: 'dry',
    },
  },
  starter_9v: {
    label: '🔋 9 V Starter Plastic Bag (Lesson 1)',
    input: {
      vessel: 'plastic_bag',
      volumeMl: 350,
      foilHeightPct: 65,
      sleeved: true,
      voltageV: 9,
      topology: 'single',
      humidity: 'dry',
    },
  },
};

function colorMapField(t: number): [number, number, number] {
  // Smooth high-contrast plasma/corona palette: midnight -> blue -> cyan -> gold -> orange -> red -> white
  const x = Math.max(0, Math.min(1, t));
  const stops: Array<[number, number, number, number]> = [
    [0.0, 6, 12, 26],
    [0.18, 12, 42, 92],
    [0.38, 0, 152, 210],
    [0.58, 34, 218, 175],
    [0.74, 255, 214, 48],
    [0.88, 255, 76, 56],
    [1.0, 255, 245, 235],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, r0, g0, b0] = stops[i];
    const [p1, r1, g1, b1] = stops[i + 1];
    if (x <= p1) {
      const f = (x - p0) / Math.max(1e-6, p1 - p0);
      return [
        Math.round(r0 + (r1 - r0) * f),
        Math.round(g0 + (g1 - g0) * f),
        Math.round(b0 + (b1 - b0) * f),
      ];
    }
  }
  return [255, 245, 235];
}

function colorMapPotential(phiNorm: number): [number, number, number] {
  // Bipolar: -0.5 = bright cyan (#00d1ff), 0 = deep navy (#081122), +0.5 = bright crimson (#ff3b5c)
  const p = Math.max(-0.5, Math.min(0.5, phiNorm)) * 2; // [-1, 1]
  if (p < 0) {
    const f = -p;
    return [Math.round(8 * (1 - f)), Math.round(17 + 192 * f), Math.round(34 + 221 * f)];
  }
  const f = p;
  return [Math.round(8 + 247 * f), Math.round(17 + 42 * f), Math.round(34 + 58 * f)];
}

export class EFieldLabController {
  private modal: HTMLElement;
  private hooks: EFieldModalHooks;
  private input: PoissonInput;
  private liquid: WaterId = 'distilled';
  private solution: PoissonSolution;
  private viewMode: 'efield' | 'potential' = 'efield';
  private showContours = true;
  private showVectors = true;
  private probeCell: { i: number; j: number; sign: 1 | -1 } | null = null;

  constructor(modal: HTMLElement, hooks: EFieldModalHooks) {
    this.modal = modal;
    this.hooks = hooks;
    this.input = { ...EFIELD_PRESETS.super_safe.input };
    this.solution = solveAxisymmetricPoisson(this.input);
    this._populatePresetSelect();
    this._bindEvents();
    this._syncControlsFromInput();
    this._renderAll();
  }

  public open(fromBench = true) {
    if (fromBench) this.syncFromBench(false);
    this.modal.hidden = false;
    this._solveAndRender();
  }

  public close() {
    this.modal.hidden = true;
  }

  public isOpen(): boolean {
    return !this.modal.hidden;
  }

  public syncFromBench(solveNow = true) {
    const w = this.hooks.getBenchState();
    const volts = engine.getEffectiveVoltage(w);
    const twoVessel =
      w.mode === 'hypercharge' || (w.protocol === 'sandbox' && w.vesselB.type !== null);
    this.liquid = w.vesselA.waterType || 'distilled';
    const wSpec = engine.WATER_SPECS[this.liquid];
    this.input = {
      vessel: w.vesselA.type || 'thin_beaker',
      volumeMl: w.vesselA.volumeMl || 350,
      foilHeightPct: w.vesselA.foilWrapped ? w.vesselA.foilHeightPct : 65,
      sleeved: w.vesselA.foilWrapped ? w.vesselA.plasticInsulated : true,
      voltageV: volts > 0 ? volts : 1500,
      topology: twoVessel ? 'dual' : 'single',
      humidity: w.environment.humidity === 'humid' || wSpec.isHotSteam ? 'humid' : 'dry',
      electrodeDepth: w.vesselA.electrodeDepth,
    };
    this._syncControlsFromInput();
    if (solveNow) this._solveAndRender();
  }

  private _populatePresetSelect() {
    const sel = document.getElementById('ef-preset-select') as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML =
      `<option value="__bench__">📥 Sync From Current Bench</option>` +
      Object.entries(EFIELD_PRESETS)
        .map(([k, p]) => `<option value="${k}">${p.label}</option>`)
        .join('');
  }

  private _syncControlsFromInput() {
    const setVal = (id: string, val: string) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = val;
    };
    setVal('ef-vessel', this.input.vessel);
    setVal('ef-volume', String(this.input.volumeMl));
    setVal('ef-foil', String(this.input.foilHeightPct));
    setVal('ef-voltage', String(this.input.voltageV));
    setVal('ef-topology', this.input.topology || 'dual');
    setVal('ef-sleeve', String(this.input.sleeved));
    setVal('ef-humidity', this.input.humidity);

    const foilLbl = document.getElementById('ef-foil-val');
    if (foilLbl) foilLbl.textContent = `${this.input.foilHeightPct}%`;
    const voltLbl = document.getElementById('ef-voltage-val');
    if (voltLbl) {
      voltLbl.textContent =
        this.input.voltageV >= 1000
          ? `${(this.input.voltageV / 1000).toFixed(this.input.voltageV % 1000 === 0 ? 0 : 1)} kV`
          : `${this.input.voltageV} V`;
    }
  }

  private _bindEvents() {
    document.getElementById('btn-close-efield')?.addEventListener('click', () => this.close());
    document.getElementById('btn-ef-close-foot')?.addEventListener('click', () => this.close());

    document.getElementById('ef-preset-select')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      this.hooks.onSoundClick();
      if (val === '__bench__') {
        this.syncFromBench(true);
      } else if (EFIELD_PRESETS[val]) {
        this.input = { ...EFIELD_PRESETS[val].input };
        this._syncControlsFromInput();
        this._solveAndRender();
      }
    });

    const onParam = (id: string, fn: (val: string) => void, ev: 'change' | 'input' = 'change') => {
      document.getElementById(id)?.addEventListener(ev, (e) => {
        fn((e.target as HTMLInputElement | HTMLSelectElement).value);
        this._syncControlsFromInput();
        this._solveAndRender();
      });
    };

    onParam('ef-vessel', (v) => (this.input.vessel = v as VesselId));
    onParam('ef-volume', (v) => (this.input.volumeMl = Number(v) || 350));
    onParam('ef-foil', (v) => (this.input.foilHeightPct = Number(v) || 65), 'input');
    onParam('ef-voltage', (v) => (this.input.voltageV = Number(v) || 1500), 'input');
    onParam('ef-topology', (v) => (this.input.topology = v === 'single' ? 'single' : 'dual'));
    onParam('ef-sleeve', (v) => (this.input.sleeved = v === 'true'));
    onParam('ef-humidity', (v) => (this.input.humidity = v === 'humid' ? 'humid' : 'dry'));

    this.modal.querySelectorAll<HTMLButtonElement>('[data-ef-volts]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = Number(btn.dataset.efVolts) || 1500;
        this.input.voltageV = v;
        this.input.topology = v <= 36 ? 'single' : 'dual';
        this.hooks.onSoundClick();
        this._syncControlsFromInput();
        this._solveAndRender();
      });
    });

    document.getElementById('btn-ef-mode-field')?.addEventListener('click', () => {
      this.viewMode = 'efield';
      this._syncModeButtons();
      this._renderCanvas();
    });
    document.getElementById('btn-ef-mode-phi')?.addEventListener('click', () => {
      this.viewMode = 'potential';
      this._syncModeButtons();
      this._renderCanvas();
    });
    document.getElementById('btn-ef-contours')?.addEventListener('click', (e) => {
      this.showContours = !this.showContours;
      (e.currentTarget as HTMLElement).classList.toggle('active', this.showContours);
      this._renderCanvas();
    });
    document.getElementById('btn-ef-vectors')?.addEventListener('click', (e) => {
      this.showVectors = !this.showVectors;
      (e.currentTarget as HTMLElement).classList.toggle('active', this.showVectors);
      this._renderCanvas();
    });

    document.getElementById('btn-ef-apply-bench')?.addEventListener('click', () => {
      this.close();
      this.hooks.onApplyToBench({ ...this.input });
    });

    // Live interactive (r, z) coordinate probe on hover or touch-drag
    const canvas = document.getElementById('ef-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      const updateProbe = (clientX: number, clientY: number) => {
        const rect = canvas.getBoundingClientRect();
        const nx = (clientX - rect.left) / Math.max(1, rect.width);
        const ny = (clientY - rect.top) / Math.max(1, rect.height);
        const s = this.solution;
        const rSigned = (nx - 0.5) * 2 * s.rMaxMm;
        const zMm = (1 - ny) * s.zMaxMm;
        const i = Math.max(0, Math.min(s.nr - 1, Math.round(Math.abs(rSigned) / s.drMm)));
        const j = Math.max(0, Math.min(s.nz - 1, Math.round(zMm / s.dzMm)));
        this.probeCell = { i, j, sign: rSigned >= 0 ? 1 : -1 };
        this._renderProbeText();
        this._renderCanvas();
      };
      canvas.addEventListener('pointermove', (e) => updateProbe(e.clientX, e.clientY));
      canvas.addEventListener('pointerdown', (e) => updateProbe(e.clientX, e.clientY));
      canvas.addEventListener('pointerleave', () => {
        this.probeCell = null;
        this._renderProbeText();
        this._renderCanvas();
      });
    }
  }

  private _syncModeButtons() {
    document.getElementById('btn-ef-mode-field')?.classList.toggle('active', this.viewMode === 'efield');
    document.getElementById('btn-ef-mode-phi')?.classList.toggle('active', this.viewMode === 'potential');
  }

  private _solveAndRender() {
    this.solution = solveAxisymmetricPoisson(this.input);
    this._renderAll();
  }

  private _renderAll() {
    this._renderCanvas();
    this._renderMetrics();
    this._renderProbeText();
  }

  private _renderMetrics() {
    const s = this.solution;
    const mat = VESSEL_DIELECTRICS[s.input.vessel];
    const el = document.getElementById('ef-metrics');
    if (!el) return;

    const cStr = s.capacitancePf >= 1000 ? `${s.capacitanceNf.toFixed(2)} nF` : `${s.capacitancePf.toFixed(0)} pF`;
    const qStr =
      s.boundChargeNc >= 1000
        ? `${(s.boundChargeNc / 1000).toFixed(2)} µC`
        : `${s.boundChargeNc.toFixed(1)} nC`;

    const rimCls =
      s.rimCoronaRisk === 'flashover' ? 'danger' : s.rimCoronaRisk === 'corona' ? 'warn' : 'ok';
    const rimTag =
      s.rimCoronaRisk === 'flashover'
        ? '⚡ FLASHOVER'
        : s.rimCoronaRisk === 'corona'
        ? '⚠ CORONA'
        : '✓ SAFE';

    const wallPct = Math.round((s.wallFieldKvMm / s.wallBreakdownLimitKvMm) * 100);
    const wallCls = s.wallBreakdown ? 'danger' : wallPct >= 75 ? 'warn' : 'ok';
    const wallTag = s.wallBreakdown ? '⚡ BREAKDOWN' : `${wallPct}% of limit`;

    const vVessel = s.input.voltageV * (s.input.topology === 'dual' ? 0.5 : 1.0);

    el.innerHTML = `
      <div class="ef-stat">
        <span class="ef-stat-k">Geometry Capacitance (C)</span>
        <strong class="cyan">${cStr}</strong>
        <small>Q = C·V = ${qStr} (@ ${Math.round(vVessel).toLocaleString()} V/vessel)</small>
      </div>
      <div class="ef-stat ef-${rimCls}">
        <span class="ef-stat-k">Peak Rim Air Field (|E|)</span>
        <strong>${s.peakAirFieldKvMm.toFixed(2)} kV/mm <em>${rimTag}</em></strong>
        <small>Limit: ${s.airBreakdownThresholdKvMm.toFixed(1)} kV/mm · Dry creepage: ${s.dryCreepageMm} mm</small>
      </div>
      <div class="ef-stat ef-${wallCls}">
        <span class="ef-stat-k">Wall Dielectric Stress</span>
        <strong>${s.wallFieldKvMm.toFixed(2)} / ${s.wallBreakdownLimitKvMm} kV/mm <em>${wallTag}</em></strong>
        <small>${mat.label} · εᵣ = ${mat.epsR}</small>
      </div>
      <div class="ef-stat">
        <span class="ef-stat-k">2D Axisymmetric PDE Solver</span>
        <strong>${s.nr}×${s.nz} FVM · ${s.solveMs} ms</strong>
        <small>${s.iterations} SOR iters · max Δφ = ${s.residual}</small>
      </div>
    `;
  }

  private _renderProbeText() {
    const el = document.getElementById('ef-probe');
    if (!el) return;
    const s = this.solution;
    if (!this.probeCell) {
      el.innerHTML = `Hover or touch anywhere on the cutaway to probe local <code>|E| (kV/mm)</code> &amp; potential <code>φ (V)</code> · Peak air hotspot at <strong>r = ${s.peakAirPosMm.r} mm, z = ${s.peakAirPosMm.z} mm</strong>.`;
      return;
    }
    const { i, j } = this.probeCell;
    const k = j * s.nr + i;
    const rMm = (i * s.drMm).toFixed(1);
    const zMm = (j * s.dzMm).toFixed(1);
    const reg = REGION_NAMES[s.cellType[k]] || 'Air';
    const eVal = s.eMagKvMm[k];
    const phi = s.phiV[k];
    const phiStr = Math.abs(phi) >= 1000 ? `${(phi / 1000).toFixed(2)} kV` : `${phi.toFixed(0)} V`;
    el.innerHTML = `🎯 Probe <code>(r=${rMm} mm, z=${zMm} mm)</code> · <strong>${reg}</strong> · |E| = <strong style="color:#ffde32">${eVal.toFixed(2)} kV/mm</strong> · φ = <strong style="color:#00d1ff">${phiStr}</strong>`;
  }

  private _renderCanvas() {
    const canvas = document.getElementById('ef-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const s = this.solution;

    // 1. Render smooth mirrored 2D axisymmetric heatmap into ImageData
    const img = ctx.createImageData(W, H);
    const data = img.data;
    // Dynamic colormap ceiling: anchored near air breakdown (3.2 kV/mm) for HV, or auto-scaled for low voltage (9V/1.5kV)
    const eCeil = Math.max(0.15, Math.min(Math.max(s.airBreakdownThresholdKvMm * 1.15, s.peakAirFieldKvMm * 1.05), 5.5));
    const lowVoltCeil = s.input.voltageV < 1000 ? Math.max(0.01, s.peakAirFieldKvMm * 1.6, 0.04) : eCeil;

    for (let py = 0; py < H; py++) {
      const zMm = (1 - py / (H - 1)) * s.zMaxMm;
      const fj = Math.max(0, Math.min(s.nz - 1.001, zMm / s.dzMm));
      const j0 = Math.floor(fj);
      const ty = fj - j0;

      for (let px = 0; px < W; px++) {
        const rMm = Math.abs((px / (W - 1) - 0.5) * 2 * s.rMaxMm);
        const fi = Math.max(0, Math.min(s.nr - 1.001, rMm / s.drMm));
        const i0 = Math.floor(fi);
        const tx = fi - i0;

        const k00 = j0 * s.nr + i0;
        const k10 = k00 + 1;
        const k01 = k00 + s.nr;
        const k11 = k01 + 1;

        let rgb: [number, number, number];
        if (this.viewMode === 'efield') {
          const e00 = s.eMagKvMm[k00];
          const e10 = s.eMagKvMm[k10];
          const e01 = s.eMagKvMm[k01];
          const e11 = s.eMagKvMm[k11];
          const val = (e00 * (1 - tx) + e10 * tx) * (1 - ty) + (e01 * (1 - tx) + e11 * tx) * ty;
          // Gentle gamma lift so subtle fringing fields in air remain clearly visible
          const norm = Math.pow(Math.min(1, val / lowVoltCeil), 0.65);
          rgb = colorMapField(norm);
        } else {
          const p00 = s.phiNorm[k00];
          const p10 = s.phiNorm[k10];
          const p01 = s.phiNorm[k01];
          const p11 = s.phiNorm[k11];
          const val = (p00 * (1 - tx) + p10 * tx) * (1 - ty) + (p01 * (1 - tx) + p11 * tx) * ty;
          rgb = colorMapPotential(val);
        }

        const off = (py * W + px) * 4;
        data[off] = rgb[0];
        data[off + 1] = rgb[1];
        data[off + 2] = rgb[2];
        data[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const toX = (rSignedMm: number) => (0.5 + rSignedMm / (2 * s.rMaxMm)) * W;
    const toY = (zMm: number) => (1 - zMm / s.zMaxMm) * H;

    // 2. Equipotential Contours (Marching Squares on phiNorm, mirrored symmetrically!)
    if (this.showContours) {
      const levels = [-0.42, -0.32, -0.22, -0.12, 0.0, 0.12, 0.22, 0.32, 0.42];
      ctx.save();
      ctx.lineWidth = 1.05;
      for (const lvl of levels) {
        ctx.strokeStyle =
          Math.abs(lvl) < 0.01
            ? 'rgba(255, 255, 255, 0.52)'
            : lvl < 0
            ? 'rgba(125, 211, 252, 0.36)'
            : 'rgba(253, 164, 175, 0.36)';
        ctx.beginPath();
        for (let j = 0; j < s.nz - 1; j++) {
          for (let i = 0; i < s.nr - 1; i++) {
            const v0 = s.phiNorm[j * s.nr + i] - lvl;
            const v1 = s.phiNorm[j * s.nr + i + 1] - lvl;
            const v2 = s.phiNorm[(j + 1) * s.nr + i + 1] - lvl;
            const v3 = s.phiNorm[(j + 1) * s.nr + i] - lvl;
            const pts: Array<[number, number]> = [];
            const r0 = i * s.drMm;
            const r1 = (i + 1) * s.drMm;
            const z0 = j * s.dzMm;
            const z1 = (j + 1) * s.dzMm;
            if ((v0 < 0) !== (v1 < 0)) pts.push([r0 + (r1 - r0) * (v0 / (v0 - v1)), z0]);
            if ((v1 < 0) !== (v2 < 0)) pts.push([r1, z0 + (z1 - z0) * (v1 / (v1 - v2))]);
            if ((v2 < 0) !== (v3 < 0)) pts.push([r1 + (r0 - r1) * (v2 / (v2 - v3)), z1]);
            if ((v3 < 0) !== (v0 < 0)) pts.push([r0, z1 + (z0 - z1) * (v3 / (v3 - v0))]);
            if (pts.length >= 2) {
              // Right half (+r)
              ctx.moveTo(toX(pts[0][0]), toY(pts[0][1]));
              ctx.lineTo(toX(pts[1][0]), toY(pts[1][1]));
              // Left mirrored half (-r)
              ctx.moveTo(toX(-pts[0][0]), toY(pts[0][1]));
              ctx.lineTo(toX(-pts[1][0]), toY(pts[1][1]));
            }
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Electric Field Vector Arrows (sub-sampled cleanly across air & glass)
    if (this.showVectors) {
      ctx.save();
      const stepI = 5;
      const stepJ = 6;
      for (let j = 4; j < s.nz - 3; j += stepJ) {
        for (let i = 2; i < s.nr - 3; i += stepI) {
          const k = j * s.nr + i;
          if (s.cellType[k] === CELL_WATER || s.cellType[k] === CELL_ELECTRODE || s.cellType[k] === CELL_FOIL) {
            continue;
          }
          const er = s.erKvMm[k];
          const ez = s.ezKvMm[k];
          const mag = Math.hypot(er, ez);
          if (mag < lowVoltCeil * 0.025) continue;

          const ux = er / mag;
          const uy = -ez / mag; // canvas Y points down
          const alpha = Math.min(0.85, 0.22 + (mag / lowVoltCeil) * 0.7);
          const len = 10;

          for (const sign of [1, -1] as const) {
            const cx = toX(sign * i * s.drMm);
            const cy = toY(j * s.dzMm);
            const dx = sign * ux * len;
            const dy = uy * len;
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(cx - dx * 0.45, cy - dy * 0.45);
            ctx.lineTo(cx + dx * 0.55, cy + dy * 0.55);
            // Tiny arrowhead
            const ang = Math.atan2(dy, dx);
            ctx.lineTo(cx + dx * 0.55 - 3.6 * Math.cos(ang - 0.55), cy + dy * 0.55 - 3.6 * Math.sin(ang - 0.55));
            ctx.moveTo(cx + dx * 0.55, cy + dy * 0.55);
            ctx.lineTo(cx + dx * 0.55 - 3.6 * Math.cos(ang + 0.55), cy + dy * 0.55 - 3.6 * Math.sin(ang + 0.55));
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // 4. Cutaway Laboratory Vessel Overlay (Crystal-clear physical geometry!)
    const g = s.geom;
    const xL = toX(-g.innerRadiusMm);
    const xR = toX(g.innerRadiusMm);
    const yBase = toY(g.baseZMm);
    const yWater = toY(g.baseZMm + g.waterHeightMm);
    const yRim = toY(g.baseZMm + g.heightMm);
    const yFoilTop = toY(g.baseZMm + g.foilHeightMm);
    const ySleeveTop = toY(g.baseZMm + g.sleeveTopMm);
    const wallPx = Math.max(3, (Math.max(1.0, g.wallThicknessMm) / (2 * s.rMaxMm)) * W);

    // Conducting liquid body tint (matches water OR Milk / OJ / Tea / Coffee!)
    const wSpec = engine.WATER_SPECS[this.liquid];
    ctx.save();
    if (wSpec.isPotion) {
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = wSpec.visual.mid;
      ctx.fillRect(xL, yWater, xR - xL, yBase - yWater);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = wSpec.visual.meniscus;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xL, yWater);
      ctx.lineTo(xR, yWater);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(0, 209, 255, 0.2)';
      ctx.fillRect(xL, yWater, xR - xL, yBase - yWater);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(xL, yWater);
      ctx.lineTo(xR, yWater);
      ctx.stroke();
    }
    ctx.restore();

    // Central symmetry axis (r = 0)
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 10);
    ctx.lineTo(W * 0.5, H - 10);
    ctx.stroke();
    ctx.restore();

    // Dipped central electrode rod (−)
    const yElecBot = toY(g.baseZMm + (s.input.electrodeDepth === 'deep' ? g.waterHeightMm * 0.25 : g.waterHeightMm - 8));
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 8);
    ctx.lineTo(W * 0.5, yElecBot);
    ctx.stroke();

    // Vessel dielectric walls (glass / plastic bag)
    ctx.strokeStyle = s.wallBreakdown ? '#ff3b5c' : 'rgba(226, 232, 240, 0.9)';
    ctx.lineWidth = wallPx;
    ctx.beginPath();
    ctx.moveTo(xL - wallPx * 0.5, yRim);
    ctx.lineTo(xL - wallPx * 0.5, yBase + wallPx * 0.5);
    ctx.lineTo(xR + wallPx * 0.5, yBase + wallPx * 0.5);
    ctx.lineTo(xR + wallPx * 0.5, yRim);
    ctx.stroke();

    // Aluminum foil outer wrap (+)
    const foilOff = wallPx + 2.5;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(xL - foilOff, yFoilTop);
    ctx.lineTo(xL - foilOff, yBase + foilOff);
    ctx.lineTo(xR + foilOff, yBase + foilOff);
    ctx.lineTo(xR + foilOff, yFoilTop);
    ctx.stroke();

    // Folded dry plastic wrap sleeve over foil edge
    if (s.input.sleeved) {
      const slOff = foilOff + 4.5;
      ctx.save();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(xL - foilOff + 2, ySleeveTop);
      ctx.lineTo(xL - slOff, ySleeveTop);
      ctx.lineTo(xL - slOff, yBase + slOff);
      ctx.lineTo(xR + slOff, yBase + slOff);
      ctx.lineTo(xR + slOff, ySleeveTop);
      ctx.lineTo(xR + foilOff - 2, ySleeveTop);
      ctx.stroke();
      ctx.restore();
    } else if (s.input.humidity === 'humid') {
      // Humid bare moisture creepage highlight along glass rim above foil!
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xL - foilOff, yFoilTop);
      ctx.lineTo(xL - foilOff, yRim);
      ctx.moveTo(xR + foilOff, yFoilTop);
      ctx.lineTo(xR + foilOff, yRim);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Peak Air Field Hotspot Marker
    if (s.peakAirFieldKvMm > 0.02) {
      const hx = toX(s.peakAirPosMm.r);
      const hy = toY(s.peakAirPosMm.z);
      const hotColor =
        s.rimCoronaRisk === 'flashover' ? '#ff3b5c' : s.rimCoronaRisk === 'corona' ? '#ffde32' : '#10f5c4';
      ctx.save();
      ctx.strokeStyle = hotColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(7, 13, 25, 0.88)';
      const tag = `${s.rimCoronaRisk === 'flashover' ? '⚡ ' : ''}${s.peakAirFieldKvMm.toFixed(2)} kV/mm`;
      ctx.font = '800 10.5px ui-monospace, monospace';
      const tw = ctx.measureText(tag).width + 12;
      const tx = Math.min(W - tw - 6, hx + 12);
      const ty = Math.max(18, hy - 14);
      ctx.beginPath();
      ctx.roundRect(tx, ty - 11, tw, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = hotColor;
      ctx.fillText(tag, tx + 6, ty + 2);
      ctx.restore();
    }

    // 6. Interactive Hover Probe Crosshair
    if (this.probeCell) {
      const px = toX(this.probeCell.sign * this.probeCell.i * s.drMm);
      const py = toY(this.probeCell.j * s.dzMm);
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px - 8, py);
      ctx.lineTo(px + 8, py);
      ctx.moveTo(px, py - 8);
      ctx.lineTo(px, py + 8);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Compact Labels & Colorbar Legend inside Canvas
    ctx.save();
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
    ctx.textAlign = 'center';
    ctx.fillText('Electrode (−)', W * 0.5, 22);
    ctx.fillStyle = wSpec.isPotion ? '#07111f' : '#bae6fd';
    ctx.fillText(`${wSpec.shortName} (−) · ${s.input.volumeMl} mL`, W * 0.5, (yWater + yBase) * 0.5 + 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.fillText(`Foil (+) ${s.input.foilHeightPct}%`, xR + foilOff + 8, (yFoilTop + yBase) * 0.5);
    ctx.restore();

    // Mini colorbar top-left
    const cbX = 12;
    const cbY = 12;
    const cbW = 110;
    const cbH = 8;
    for (let k = 0; k < cbW; k++) {
      const frac = k / (cbW - 1);
      const [r, g2, b] =
        this.viewMode === 'efield' ? colorMapField(frac) : colorMapPotential(frac - 0.5);
      ctx.fillStyle = `rgb(${r},${g2},${b})`;
      ctx.fillRect(cbX + k, cbY, 1, cbH);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cbX, cbY, cbW, cbH);
    ctx.font = '700 9.5px ui-monospace, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    if (this.viewMode === 'efield') {
      ctx.fillText(`0`, cbX, cbY + 19);
      ctx.textAlign = 'right';
      ctx.fillText(`${lowVoltCeil.toFixed(1)} kV/mm`, cbX + cbW, cbY + 19);
    } else {
      const vHalf = (s.input.voltageV * (s.input.topology === 'dual' ? 0.5 : 1) * 0.5) / 1000;
      ctx.fillText(`−${vHalf >= 1 ? `${vHalf.toFixed(1)}kV` : `${Math.round(vHalf * 1000)}V`}`, cbX, cbY + 19);
      ctx.textAlign = 'right';
      ctx.fillText(`+${vHalf >= 1 ? `${vHalf.toFixed(1)}kV` : `${Math.round(vHalf * 1000)}V`}`, cbX + cbW, cbY + 19);
    }
  }
}
