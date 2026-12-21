/**
 * Water Wizard Simulator — Photorealistic 2.5D Studio Viewport Engine
 * Uses pixel-aligned matched studio renders (empty / filled / foil / foil+sleeve),
 * strict safe-area viewport framing, draped rubber alligator cables, rounded-pill socket pins,
 * volumetric clipped water glow, CO₂ micro-bubbles, candle flame deflection, and HV arc effects.
 */

import { WATER_SPECS } from '../core/catalog.ts';
import type { GuidedStep, ItemKey, LabAction, LabView, SocketId, WireColor } from '../core/types.ts';

export const SOCKET_META: Record<
  SocketId,
  { label: string; short: string; color: string; defaultWire: WireColor }
> = {
  pwr_neg: { label: 'Power (−) Negative', short: '−', color: '#00d1ff', defaultWire: 'black' },
  pwr_pos: { label: 'Power (+) Positive', short: '+', color: '#ff3b5c', defaultWire: 'red' },
  elec_a: { label: 'Vessel A Electrode', short: 'Elec A', color: '#00d1ff', defaultWire: 'black' },
  foil_a: { label: 'Vessel A Foil Tab', short: 'Foil A', color: '#ffde32', defaultWire: 'red' },
  elec_b: { label: 'Vessel B Electrode', short: 'Elec B', color: '#ff3b5c', defaultWire: 'red' },
  foil_b: { label: 'Vessel B Foil Tab', short: 'Foil B', color: '#ffde32', defaultWire: 'black' },
  meter_in: { label: '1µF Cap Meter', short: '1µF', color: '#22c55e', defaultWire: 'green' },
  ground: { label: 'Earth Ground Rod', short: '⏚', color: '#22c55e', defaultWire: 'green' },
};

const WIRE_PALETTE: Record<WireColor, { main: string; hi: string }> = {
  black: { main: '#1e2636', hi: '#5a6b8a' },
  red: { main: '#e63946', hi: '#ff858f' },
  green: { main: '#16a34a', hi: '#6ee7b7' },
};

const W_LOGICAL = 1860;
const H_LOGICAL = 980;

function worldToBench(wx: number, wz: number): { x: number; y: number } {
  return { x: 930 + wx * 155, y: 495 + wz * 102 };
}

function benchToWorld(bx: number, by: number): { x: number; z: number } {
  const x = Math.max(-4.8, Math.min(4.8, (bx - 930) / 155));
  const z = Math.max(-1.85, Math.min(1.85, (by - 495) / 102));
  return { x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) };
}

const SPRITE_FILES: Record<string, string> = {
  bench_bg: './sprites/bench_bg.webp',
  battery_9v: './sprites/battery_9v.webp',
  zapper: './sprites/zapper.webp',
  super_zapper: './sprites/super_zapper.webp',
  beaker_glass: './sprites/beaker_glass.webp',
  beaker_foiled: './sprites/beaker_foiled.webp',
  beaker_sleeved: './sprites/beaker_sleeved.webp',
  plastic_bag: './sprites/plastic_bag.webp',
  bag_foiled: './sprites/bag_foiled.webp',
  bag_sleeved: './sprites/bag_sleeved.webp',
  foil_wrap: './sprites/foil_wrap.webp',
  electrode_spoon: './sprites/electrode_spoon.webp',
  electrode_copper: './sprites/electrode_copper.webp',
  electrode_platinum: './sprites/electrode_platinum.webp',
  electrode_bdd: './sprites/electrode_bdd.webp',
  multimeter: './sprites/multimeter.webp',
  earth_plant: './sprites/earth_plant.webp',
  vinolok_bottle: './sprites/vinolok_bottle.webp',
  dropper_bottle: './sprites/dropper_bottle.webp',
  hdpe_cw_bottle: './sprites/hdpe_cw_bottle.webp',
};

export interface ViewportCallbacks {
  onSelect: (key: ItemKey | null) => void;
  onAction: (action: LabAction) => void;
  onMove: (item: ItemKey, x: number, z: number) => void;
  onWireConnect: (from: SocketId, to: SocketId, color: WireColor) => void;
  onDropShelfItem: (
    spec: string,
    dropPos: { x: number; z: number; nearVessel: 'A' | 'B' | null } | null
  ) => void;
  onPickup: () => void;
  onHoverChange: (text: string | null) => void;
}

interface HitBox {
  key: ItemKey;
  x: number;
  y: number;
  rx: number;
  ry: number;
  tooltip: string;
}

export class StudioViewport {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cb: ViewportCallbacks;

  private sprites: Record<string, HTMLImageElement> = {};
  private spritesReady = 0;

  private view: LabView | null = null;
  private guidedStep: GuidedStep | null = null;
  private showLabels = true;
  private elapsed = 0;
  private lastTime = performance.now();

  private vp = { w: 1280, h: 720, scale: 1, ox: 0, oy: 0 };
  private vignetteGrad: CanvasGradient | null = null;
  private userZoom = 1.0;
  private panX = 0;
  private panY = 0;

  public selectedItem: ItemKey | null = null;
  private mouse = { x: 930, y: 495 };
  private dragMode: null | 'move' | 'wire' | 'pan' = null;
  private dragItem: ItemKey | null = null;
  private dragCurX = 930;
  private dragCurY = 495;
  private dragOffset = { x: 0, y: 0 };
  private dragStart = { x: 0, y: 0 };
  private dragMoved = false;
  private panStartScreen = { x: 0, y: 0 };
  private panOrigin = { x: 0, y: 0 };
  private activePointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = 1.0;

  private wireFrom: SocketId | null = null;
  private wireClickSource: SocketId | null = null;
  private wireSnap: SocketId | null = null;
  private hoveredSocket: SocketId | null = null;
  private hoveredWireId: string | null = null;

  private shelfGhost: { x: number; y: number; nearVessel: 'A' | 'B' | null } | null = null;

  private anim = {
    liftA: 0,
    foilCling: 0,
    dipA: 1,
    dipB: 1,
    bwPour: 0,
    bwFill: 0,
    corkSeal: 0,
    sprayPuff: 0,
    cwPour: 0,
    cwFill: 0,
    cwBury: 0,
    arcFlash: 0,
    shockBanner: 0,
    backwashFlash: 0,
    safeWithdrawA: 0,
    safeWithdrawB: 0,
    spinAnim: 0,
    laserAnim: 0,
  };

  private particles = Array.from({ length: 120 }, (_, i) => ({
    angle: Math.random() * Math.PI * 2,
    rad: 22 + Math.random() * 56,
    speed: 0.35 + Math.random() * 0.7,
    size: 2.0 + Math.random() * 2.8,
    zone: (i < 65 ? 'A' : 'B') as 'A' | 'B',
  }));

  constructor(canvas: HTMLCanvasElement, cb: ViewportCallbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.cb = cb;
    this._loadSprites();
    this.resize();
    this._bindEvents();
    this._bindContextRecovery();
  }

  private _bindContextRecovery() {
    this.canvas.addEventListener('contextlost', (e) => {
      e.preventDefault();
    });
    this.canvas.addEventListener('contextrestored', () => {
      const next = this.canvas.getContext('2d');
      if (next) this.ctx = next;
      this.resize();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (this.ctx.isContextLost?.()) {
          const next = this.canvas.getContext('2d');
          if (next) this.ctx = next;
        }
        this.resize();
      }
    });
  }

  private _loadSprites() {
    for (const [key, src] of Object.entries(SPRITE_FILES)) {
      const img = new Image();
      img.onload = () => {
        this.sprites[key] = img;
        this.spritesReady += 1;
      };
      img.src = src;
    }
  }

  public resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    // Cap backing store to ~2.8M pixels (~11 MB RGBA) so ultrawide/4K HiDPI screens
    // stay crisp without exhausting Chromium GPU VRAM under heavy system GPU load.
    const MAX_CANVAS_PIXELS = 2_800_000;
    const budgetDpr = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, w * h));
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, budgetDpr));
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const topEl = document.getElementById('topbar');
    const dockEl = document.getElementById('shelf-dock');
    const stepEl = document.getElementById('step-card');
    const isPhonePortrait = w <= 767 && h > w;
    const isShortLandscape = h <= 520;

    let topSafe = topEl ? Math.max(48, Math.round(topEl.getBoundingClientRect().bottom + 6)) : 54;
    const botSafe = dockEl ? Math.max(96, Math.round(h - dockEl.getBoundingClientRect().top + 6)) : 154;
    // Publish dynamic HUD offsets so Step Card, Graph, Update Banner & Selection Bar NEVER collide with Topbar/Dock!
    document.documentElement.style.setProperty('--hud-top', `${topSafe}px`);
    document.documentElement.style.setProperty('--dock-clear', `${botSafe + 4}px`);
    if (isPhonePortrait && stepEl && stepEl.classList.contains('collapsed')) {
      topSafe = Math.max(topSafe, Math.round(stepEl.getBoundingClientRect().bottom + 6));
    }
    const availH = Math.max(150, h - topSafe - botSafe);

    // Roomy framing on desktop + tighter, finger-friendly framing on portrait phones & short landscape
    let baseScale: number;
    if (isPhonePortrait) {
      baseScale = Math.min(w / 1120, availH / 560);
    } else if (isShortLandscape) {
      baseScale = Math.min(w / 1460, availH / 520);
    } else {
      baseScale = Math.min(w / 1840, availH / 730, w / 1620);
    }
    const scale = baseScale * this.userZoom;
    const maxPanX = Math.max(140, w * 0.45);
    const maxPanY = Math.max(80, availH * 0.35);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));

    const centerScreenY = topSafe + availH * (isPhonePortrait ? 0.52 : 0.54);
    this.vp = {
      w,
      h,
      scale,
      ox: w * 0.5 - 930 * scale + this.panX,
      oy: centerScreenY - 495 * scale + this.panY,
    };
    const vig = this.ctx.createRadialGradient(w * 0.5, h * 0.48, h * 0.25, w * 0.5, h * 0.5, w * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(3,7,15,0.46)');
    this.vignetteGrad = vig;
  }

  public setZoom(nextZoom: number): number {
    this.userZoom = Math.max(0.65, Math.min(2.1, Number(nextZoom.toFixed(2))));
    this.resize();
    return this.userZoom;
  }

  public resetPan() {
    this.panX = 0;
    this.panY = 0;
    this.resize();
  }

  public getZoom(): number {
    return this.userZoom;
  }

  public cancelInteraction() {
    this.wireClickSource = null;
    this.wireFrom = null;
    this.wireSnap = null;
    this.dragMode = null;
    this.dragItem = null;
    this.dragMoved = false;
  }

  public setShowLabels(v: boolean) {
    this.showLabels = v;
  }

  public triggerArcFlash() {
    this.anim.arcFlash = 1.0;
  }

  public triggerShockFlash() {
    this.anim.arcFlash = 1.0;
    this.anim.shockBanner = 1.0;
  }

  public triggerBackwash() {
    this.anim.backwashFlash = 1.0;
  }

  public triggerSafeWithdraw(target: 'A' | 'B') {
    if (target === 'B') this.anim.safeWithdrawB = 1.0;
    else this.anim.safeWithdrawA = 1.0;
  }

  public triggerSpinAnim() {
    this.anim.spinAnim = 1.0;
  }

  public triggerLaserAnim() {
    this.anim.laserAnim = 1.0;
  }

  public triggerBwPour() {
    this.anim.bwPour = 1.0;
  }

  public triggerCorkSeal() {
    this.anim.corkSeal = 1.0;
  }

  public triggerSprayPuff() {
    this.anim.sprayPuff = 1.0;
  }

  public triggerCwPour() {
    this.anim.cwPour = 1.0;
  }

  public syncState(view: LabView, guidedStep: GuidedStep) {
    this.view = view;
    this.guidedStep = guidedStep;
  }

  private _screenToLogical(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.vp.ox) / this.vp.scale,
      y: (clientY - rect.top - this.vp.oy) / this.vp.scale,
    };
  }

  private _isSandbox(): boolean {
    return this.view?.protocol === 'sandbox';
  }

  private _showMeter(): boolean {
    return Boolean(this.view?.benchTools.meter);
  }

  private _showGround(): boolean {
    return Boolean(this.view?.benchTools.ground);
  }

  private _showPreserve(): boolean {
    return Boolean(this.view?.benchTools.preserve);
  }

  private _showVesselB(): boolean {
    if (!this.view) return false;
    return this.view.vesselB.type !== null || (!this._isSandbox() && this.view.mode === 'hypercharge');
  }

  private _getRigPos(key: ItemKey): { x: number; y: number } {
    if (this.dragMode === 'move' && this.dragItem === key && this.dragMoved) {
      return { x: this.dragCurX, y: this.dragCurY };
    }
    const p = this.view?.positions[key];
    return p ? worldToBench(p.x, p.z) : worldToBench(0, 0);
  }

  private _getSockets(): Partial<Record<SocketId, { x: number; y: number }>> {
    const v = this.view;
    if (!v) return {};
    const out: Partial<Record<SocketId, { x: number; y: number }>> = {};

    if (v.power.type) {
      const p = this._getRigPos('power');
      if (v.power.type === 'battery_9v') {
        out.pwr_neg = { x: p.x - 18, y: p.y - 86 };
        out.pwr_pos = { x: p.x + 20, y: p.y - 88 };
      } else if (v.power.type === 'zapper') {
        out.pwr_neg = { x: p.x + 16, y: p.y + 42 };
        out.pwr_pos = { x: p.x + 56, y: p.y + 24 };
      } else {
        out.pwr_neg = { x: p.x + 10, y: p.y - 86 };
        out.pwr_pos = { x: p.x + 48, y: p.y - 74 };
      }
    }

    if (v.vesselA.type) {
      const a = this._getRigPos('vesselA');
      if (v.vesselA.electrode) {
        out.elec_a = { x: a.x, y: a.y - 162 - (1 - this.anim.dipA) * 58 };
      }
      if (v.vesselA.foilWrapped) {
        out.foil_a = { x: a.x + (v.vesselA.type === 'plastic_bag' ? 70 : 68), y: a.y - 14 };
      }
    }

    if (v.vesselB.type) {
      const b = this._getRigPos('vesselB');
      if (v.vesselB.electrode) {
        out.elec_b = { x: b.x, y: b.y - 162 - (1 - this.anim.dipB) * 58 };
      }
      if (v.vesselB.foilWrapped) {
        out.foil_b = { x: b.x + (v.vesselB.type === 'plastic_bag' ? 70 : 68), y: b.y - 14 };
      }
    }

    if (this._showMeter()) {
      const m = this._getRigPos('meter');
      out.meter_in = { x: m.x - 16, y: m.y + 44 };
    }
    if (this._showGround()) {
      const g = this._getRigPos('ground');
      out.ground = { x: g.x - 36, y: g.y - 82 };
    }
    return out;
  }

  private _getHitboxes(): HitBox[] {
    const v = this.view;
    if (!v) return [];
    const boxes: HitBox[] = [];
    if (v.power.type) {
      const p = this._getRigPos('power');
      boxes.push({ key: 'power', x: p.x, y: p.y - 20, rx: 95, ry: 86, tooltip: 'Power Source · Click to select · Drag to move' });
    }
    if (v.vesselA.type) {
      const a = this._getRigPos('vesselA');
      boxes.push({
        key: 'vesselA',
        x: a.x,
        y: a.y - 42 - this.anim.liftA * 92,
        rx: 78,
        ry: 105,
        tooltip: 'Vessel A (Blessed −) · Click to select · Drag to move',
      });
    }
    if (v.vesselB.type) {
      const b = this._getRigPos('vesselB');
      boxes.push({ key: 'vesselB', x: b.x, y: b.y - 42, rx: 78, ry: 105, tooltip: 'Vessel B (Cursed +) · Click to select · Drag to move' });
    }
    if (this._showMeter()) {
      const m = this._getRigPos('meter');
      boxes.push({ key: 'meter', x: m.x, y: m.y - 12, rx: 84, ry: 72, tooltip: '1 µF Cap Multimeter · Click to select · Drag to move' });
    }
    if (this._showGround()) {
      const g = this._getRigPos('ground');
      boxes.push({ key: 'ground', x: g.x, y: g.y - 28, rx: 80, ry: 95, tooltip: 'Earth Ground Plant · Click to select · Drag to move' });
    }
    if (this._showPreserve()) {
      const pr = this._getRigPos('preserve');
      boxes.push({ key: 'preserve', x: pr.x, y: pr.y - 34, rx: 120, ry: 105, tooltip: 'Bottling & Burial Tray · Click to select · Drag to move' });
    }
    // Sort back-to-front by bench y so frontmost item always wins click & hover!
    boxes.sort((a, b) => a.y - b.y);
    return boxes;
  }

  private _findSocketNear(lx: number, ly: number, radius = 36): SocketId | null {
    const socks = this._getSockets();
    let best: SocketId | null = null;
    let bestD = radius;
    for (const [id, pt] of Object.entries(socks) as Array<[SocketId, { x: number; y: number }]>) {
      const d = Math.hypot(pt.x - lx, pt.y - ly);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  private _findElectrodeBodyNear(lx: number, ly: number, rx = 28, ry = 42): 'A' | 'B' | null {
    const v = this.view;
    if (!v) return null;
    if (v.vesselA.type && v.vesselA.electrode) {
      const a = this._getRigPos('vesselA');
      const ey = a.y - 118 - (1 - this.anim.dipA) * 58;
      if (Math.abs(lx - a.x) < rx && Math.abs(ly - ey) < ry) return 'A';
    }
    if (v.vesselB.type && v.vesselB.electrode) {
      const b = this._getRigPos('vesselB');
      const ey = b.y - 118 - (1 - this.anim.dipB) * 58;
      if (Math.abs(lx - b.x) < rx && Math.abs(ly - ey) < ry) return 'B';
    }
    return null;
  }

  private _findWireMidNear(lx: number, ly: number, radius = 22): string | null {
    const v = this.view;
    if (!v || !v.wires.length) return null;
    const socks = this._getSockets();
    for (let i = 0; i < v.wires.length; i++) {
      const w = v.wires[i];
      const a = socks[w.from];
      const b = socks[w.to];
      if (!a || !b) continue;
      const midX = (a.x + b.x) * 0.5;
      const sag = Math.min(125, 38 + Math.hypot(b.x - a.x, b.y - a.y) * 0.18) + (i % 2) * 18;
      const midY = (a.y + b.y) * 0.5 + sag * 0.5;
      if (Math.hypot(lx - midX, ly - midY) < radius) return w.id;
    }
    return null;
  }

  public previewShelfDrag(clientX: number, clientY: number) {
    const pt = this._screenToLogical(clientX, clientY);
    let nearVessel: 'A' | 'B' | null = null;
    let bestD = 125;
    if (this.view?.vesselA.type) {
      const a = this._getRigPos('vesselA');
      const dA = Math.hypot(pt.x - a.x, pt.y - (a.y - 30));
      if (dA < bestD) {
        bestD = dA;
        nearVessel = 'A';
      }
    }
    if (this.view?.vesselB.type) {
      const b = this._getRigPos('vesselB');
      const dB = Math.hypot(pt.x - b.x, pt.y - (b.y - 30));
      if (dB < bestD) {
        bestD = dB;
        nearVessel = 'B';
      }
    }
    this.shelfGhost = { x: pt.x, y: pt.y, nearVessel };
  }

  public endShelfDrag(spec: string, clientX: number, clientY: number) {
    const pt = this._screenToLogical(clientX, clientY);
    const nearVessel = this.shelfGhost?.nearVessel || null;
    this.shelfGhost = null;
    const w = benchToWorld(pt.x, pt.y);
    this.cb.onDropShelfItem(spec, { x: w.x, z: w.z, nearVessel });
  }

  public cancelShelfDrag() {
    this.shelfGhost = null;
  }

  private _bindEvents() {
    const el = this.canvas;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        this.setZoom(this.userZoom * factor);
      },
      { passive: false }
    );

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Two-finger pinch-to-zoom on touch screens
      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.pinchStartDist = Math.max(20, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        this.pinchStartZoom = this.userZoom;
        this.dragMode = null;
        this.dragItem = null;
        this.wireFrom = null;
        return;
      }

      const isTouch = e.pointerType === 'touch';
      const pt = this._screenToLogical(e.clientX, e.clientY);
      this.mouse = pt;
      this.dragStart = { ...pt };
      this.dragMoved = false;

      const sock = this._findSocketNear(pt.x, pt.y, isTouch ? 58 : 36);
      if (sock) {
        this.dragMode = 'wire';
        this.wireFrom = sock;
        this.wireSnap = null;
        this.cb.onPickup();
        return;
      }

      const wireHit = this._findWireMidNear(pt.x, pt.y, isTouch ? 36 : 22);
      if (wireHit) {
        this.cb.onAction({ type: 'disconnect_wire', wireId: wireHit });
        return;
      }

      const elecBody = this._findElectrodeBodyNear(pt.x, pt.y, isTouch ? 44 : 28, isTouch ? 54 : 42);
      if (elecBody) {
        this.cb.onAction({ type: 'toggle_dip_electrode', target: elecBody });
        return;
      }

      const boxes = this._getHitboxes();
      for (let i = boxes.length - 1; i >= 0; i--) {
        const b = boxes[i];
        const pad = isTouch ? 18 : 0;
        if (Math.abs(pt.x - b.x) < b.rx + pad && Math.abs(pt.y - b.y) < b.ry + pad) {
          // Read TRUE current item position BEFORE setting dragMode/dragItem (fixes teleport bug!)
          const cur = this._getRigPos(b.key);
          this.dragCurX = cur.x;
          this.dragCurY = cur.y;
          this.dragOffset = { x: cur.x - pt.x, y: cur.y - pt.y };
          this.dragMode = 'move';
          this.dragItem = b.key;
          this.cb.onPickup();
          return;
        }
      }

      // Dragging empty workbench mat on touch (or when zoomed) pans smoothly!
      if (isTouch || this.userZoom > 1.02) {
        this.dragMode = 'pan';
        this.panStartScreen = { x: e.clientX, y: e.clientY };
        this.panOrigin = { x: this.panX, y: this.panY };
      }

      this.wireClickSource = null;
      if (this.selectedItem) {
        this.selectedItem = null;
        this.cb.onSelect(null);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.activePointers.size === 2 && this.pinchStartDist > 0) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.setZoom(this.pinchStartZoom * (dist / this.pinchStartDist));
        return;
      }

      const isTouch = e.pointerType === 'touch';
      const pt = this._screenToLogical(e.clientX, e.clientY);
      this.mouse = pt;

      if (!this.dragMode) {
        if (isTouch) return;
        this.hoveredSocket = this._findSocketNear(pt.x, pt.y, 34);
        this.hoveredWireId = this.hoveredSocket ? null : this._findWireMidNear(pt.x, pt.y);
        const elecBody = this.hoveredSocket ? null : this._findElectrodeBodyNear(pt.x, pt.y);

        let tip: string | null = null;
        if (this.hoveredSocket) {
          el.style.cursor = 'crosshair';
          tip = this.wireClickSource
            ? `Click to clip alligator lead to [${SOCKET_META[this.hoveredSocket].label}]`
            : `Drag or Click [${SOCKET_META[this.hoveredSocket].label}] to clip wire`;
        } else if (this.hoveredWireId) {
          el.style.cursor = 'pointer';
          tip = 'Click to unclip alligator wire';
        } else if (elecBody) {
          el.style.cursor = 'pointer';
          tip = `Click to Dip / Withdraw Vessel ${elecBody} Electrode`;
        } else {
          const boxes = this._getHitboxes();
          let hit: HitBox | undefined;
          for (let i = boxes.length - 1; i >= 0; i--) {
            const b = boxes[i];
            if (Math.abs(pt.x - b.x) < b.rx && Math.abs(pt.y - b.y) < b.ry) {
              hit = b;
              break;
            }
          }
          el.style.cursor = hit ? 'grab' : 'default';
          tip = hit ? hit.tooltip : null;
        }
        this.cb.onHoverChange(tip);
        return;
      }

      if (this.dragMode === 'pan') {
        const dx = e.clientX - this.panStartScreen.x;
        const dy = e.clientY - this.panStartScreen.y;
        if (Math.hypot(dx, dy) > 4) {
          this.dragMoved = true;
          this.panX = this.panOrigin.x + dx;
          this.panY = this.panOrigin.y + dy;
          this.resize();
        }
        return;
      }

      if (Math.hypot(pt.x - this.dragStart.x, pt.y - this.dragStart.y) > 7) {
        this.dragMoved = true;
      }

      if (this.dragMode === 'move' && this.dragItem) {
        if (this.dragMoved) {
          el.style.cursor = 'grabbing';
          this.dragCurX = Math.max(186, Math.min(1674, pt.x + this.dragOffset.x));
          this.dragCurY = Math.max(306, Math.min(684, pt.y + this.dragOffset.y));
        }
        return;
      }

      if (this.dragMode === 'wire' && this.wireFrom) {
        el.style.cursor = 'crosshair';
        const cand = this._findSocketNear(pt.x, pt.y, isTouch ? 74 : 52);
        this.wireSnap = cand && cand !== this.wireFrom ? cand : null;
      }
    });

    const endPointer = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) this.pinchStartDist = 0;
      if (!this.dragMode) return;

      if (this.dragMode === 'wire' && this.wireFrom) {
        if (this.wireSnap) {
          this.cb.onWireConnect(this.wireFrom, this.wireSnap, SOCKET_META[this.wireFrom].defaultWire);
          this.wireClickSource = null;
        } else if (!this.dragMoved) {
          if (this.wireClickSource && this.wireClickSource !== this.wireFrom) {
            this.cb.onWireConnect(
              this.wireClickSource,
              this.wireFrom,
              SOCKET_META[this.wireClickSource].defaultWire
            );
            this.wireClickSource = null;
          } else {
            this.wireClickSource = this.wireFrom;
          }
        }
        this.wireFrom = null;
        this.wireSnap = null;
      }

      if (this.dragMode === 'move' && this.dragItem) {
        const key = this.dragItem;
        if (!this.dragMoved) {
          this.selectedItem = key;
          this.cb.onSelect(key);
        } else {
          const pr = this._getRigPos('preserve');
          const distPres = this._showPreserve() ? Math.hypot(this.dragCurX - pr.x, this.dragCurY - pr.y) : 999;
          if (key === 'vesselA' && distPres < 145 && this.view && this.view.bwUcL < -0.01) {
            this.cb.onAction({ type: 'bottle_bw' });
          } else if (key === 'vesselB' && distPres < 145 && this.view && this.view.cwUcL > 0.01) {
            this.cb.onAction({ type: 'bottle_cw' });
          } else {
            const w = benchToWorld(this.dragCurX, this.dragCurY);
            this.cb.onMove(key, w.x, w.z);
          }
        }
      }

      this.dragMode = null;
      this.dragItem = null;
      el.style.cursor = 'default';
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
  }

  public render() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    const ctx = this.ctx;
    const { w, h, scale, ox, oy } = this.vp;
    ctx.clearRect(0, 0, w, h);

    const bg = this.sprites.bench_bg;
    if (bg) {
      const bgScale = Math.max(w / bg.width, h / bg.height);
      const bw = bg.width * bgScale;
      const bh = bg.height * bgScale;
      ctx.drawImage(bg, (w - bw) * 0.5, (h - bh) * 0.5, bw, bh);
    } else {
      ctx.fillStyle = '#070d1a';
      ctx.fillRect(0, 0, w, h);
    }

    if (this.vignetteGrad) {
      ctx.fillStyle = this.vignetteGrad;
      ctx.fillRect(0, 0, w, h);
    }

    if (!this.view) return;
    this._updateAnimations(dt);

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    this._drawHumidityMist(ctx);
    this._drawShelfDropGhost(ctx);

    // Friendly empty-bench welcome prompt in Free Workbench Sandbox when nothing is placed yet
    if (
      this._isSandbox() &&
      !this.view.power.type &&
      !this.view.vesselA.type &&
      !this.view.vesselB.type &&
      !this.view.benchTools.meter &&
      !this.view.benchTools.ground &&
      !this.view.benchTools.preserve
    ) {
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 209, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.roundRect(540, 395, 780, 145, 22);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(7, 13, 25, 0.52)';
      ctx.fill();
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#e0f6ff';
      ctx.textAlign = 'center';
      ctx.fillText('★ Empty Studio Workbench', 930, 448);
      ctx.font = '600 15px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText('Drag or click items from the Supply Shelf below — or pick a 1-Click Rig on the left!', 930, 486);
      ctx.font = '600 13px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#ffde32';
      ctx.fillText('Tip: Scroll wheel to zoom · Click any item to edit mL / foil / electrodes · Space = Power', 930, 518);
      ctx.restore();
    }

    const queue: Array<{ y: number; fn: () => void }> = [];
    if (this.view.power.type) queue.push({ y: this._getRigPos('power').y, fn: () => this._drawPowerRig(ctx) });
    if (this._showMeter()) queue.push({ y: this._getRigPos('meter').y, fn: () => this._drawMeterRig(ctx) });
    if (this._showGround()) queue.push({ y: this._getRigPos('ground').y, fn: () => this._drawGroundRig(ctx) });
    if (!this._isSandbox() || this.view.vesselA.type) {
      queue.push({ y: this._getRigPos('vesselA').y, fn: () => this._drawVesselRig(ctx, 'A') });
    }
    if (this._showVesselB()) {
      queue.push({ y: this._getRigPos('vesselB').y, fn: () => this._drawVesselRig(ctx, 'B') });
    }
    if (this._showPreserve()) {
      queue.push({ y: this._getRigPos('preserve').y, fn: () => this._drawPreserveRig(ctx) });
    }
    queue.sort((a, b) => a.y - b.y);
    queue.forEach((d) => d.fn());

    if (this.anim.laserAnim > 0.02) this._drawLaserRefraction(ctx);

    const socks = this._getSockets();
    this._drawWires(ctx, socks);
    this._drawSockets(ctx, socks);
    if (this.view.measurement.flameTestTarget) this._drawFlameCandle(ctx, socks);
    this._drawWizardParticles(ctx);
    this._drawBackwashAndStatusEffects(ctx, socks);
    this._drawArcLightning(ctx);
    this._drawGuidedOverlays(ctx, socks);

    ctx.restore();
  }

  private _updateAnimations(dt: number) {
    const v = this.view!;
    this.anim.liftA += ((v.vesselA.lifted ? 1 : 0) - this.anim.liftA) * 0.14;
    this.anim.foilCling =
      v.vesselA.lifted && Math.abs(v.vesselA.netChargeNc) > 4
        ? Math.max(0, 1 - Math.abs(this.anim.liftA - 0.35) * 3.2)
        : 0;
    const tDipA = v.vesselA.electrodeDipped ? (v.vesselA.electrodeDepth === 'deep' ? 1.28 : 1.0) : 0.0;
    this.anim.dipA += (tDipA - this.anim.dipA) * 0.16;
    this.anim.dipB += ((v.vesselB.electrodeDipped ? 1 : 0) - this.anim.dipB) * 0.16;
    this.anim.bwFill += ((v.preservation.bwBottled ? 1 : 0) - this.anim.bwFill) * 0.1;
    this.anim.cwFill += ((v.preservation.cwBottled ? 1 : 0) - this.anim.cwFill) * 0.1;
    this.anim.cwBury += ((v.preservation.cwBuried ? 1 : 0) - this.anim.cwBury) * 0.075;
    if (this.anim.bwPour > 0) this.anim.bwPour = Math.max(0, this.anim.bwPour - dt * 0.65);
    if (this.anim.corkSeal > 0) this.anim.corkSeal = Math.max(0, this.anim.corkSeal - dt * 0.85);
    if (this.anim.sprayPuff > 0) this.anim.sprayPuff = Math.max(0, this.anim.sprayPuff - dt * 0.9);
    if (this.anim.cwPour > 0) this.anim.cwPour = Math.max(0, this.anim.cwPour - dt * 0.65);
    if (this.anim.arcFlash > 0) this.anim.arcFlash = Math.max(0, this.anim.arcFlash - dt * 2.2);
    if (this.anim.shockBanner > 0) this.anim.shockBanner = Math.max(0, this.anim.shockBanner - dt * 0.38);
    if (this.anim.backwashFlash > 0) this.anim.backwashFlash = Math.max(0, this.anim.backwashFlash - dt * 0.28);
    if (this.anim.safeWithdrawA > 0) this.anim.safeWithdrawA = Math.max(0, this.anim.safeWithdrawA - dt * 0.55);
    if (this.anim.safeWithdrawB > 0) this.anim.safeWithdrawB = Math.max(0, this.anim.safeWithdrawB - dt * 0.55);
    if (this.anim.spinAnim > 0) this.anim.spinAnim = Math.max(0, this.anim.spinAnim - dt * 0.42);
    if (this.anim.laserAnim > 0) this.anim.laserAnim = Math.max(0, this.anim.laserAnim - dt * 0.35);
  }

  private _drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, lifted = false) {
    ctx.save();
    const g = ctx.createRadialGradient(x, y, rx * 0.15, x, y, lifted ? rx * 1.25 : rx);
    g.addColorStop(0, lifted ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.58)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, lifted ? rx * 1.25 : rx, lifted ? ry * 1.25 : ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private _drawSelectionHalo(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private _drawSprite(
    ctx: CanvasRenderingContext2D,
    key: string,
    x: number,
    y: number,
    maxW: number,
    maxH: number,
    glowColor: string | null = null,
    glowBlur = 0
  ) {
    const img = this.sprites[key];
    if (!img) return;
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    ctx.save();
    if (glowColor && glowBlur > 0) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = glowBlur;
    }
    ctx.drawImage(img, x - dw * 0.5, y - dh * 0.5, dw, dh);
    ctx.restore();
  }

  private _drawPillLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, accent = '#00d1ff') {
    if (!this.showLabels) return;
    ctx.save();
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    const pw = ctx.measureText(text).width + 18;
    const ph = 24;
    ctx.fillStyle = 'rgba(7, 13, 25, 0.86)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x - pw * 0.5, y - ph * 0.5, pw, ph, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eef7ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  private _drawHumidityMist(ctx: CanvasRenderingContext2D) {
    if (this.view!.environment.humidity !== 'humid') return;
    ctx.save();
    const g = ctx.createRadialGradient(930, 495, 70, 930, 495, 760);
    g.addColorStop(0, 'rgba(147, 197, 253, 0.14)');
    g.addColorStop(1, 'rgba(147, 197, 253, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W_LOGICAL, H_LOGICAL);
    ctx.restore();
  }

  private _drawShelfDropGhost(ctx: CanvasRenderingContext2D) {
    if (!this.shelfGhost) return;
    const { x, y, nearVessel } = this.shelfGhost;
    ctx.save();
    ctx.strokeStyle = nearVessel ? '#ffde32' : '#00d1ff';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.ellipse(x, y, 78, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = nearVessel ? 'rgba(255,222,50,0.14)' : 'rgba(0,209,255,0.14)';
    ctx.fill();
    this._drawPillLabel(ctx, nearVessel ? `Drop onto Vessel ${nearVessel}` : 'Drop here on workbench', x, y - 48, '#ffde32');
    ctx.restore();
  }

  private _drawPowerRig(ctx: CanvasRenderingContext2D) {
    const v = this.view!;
    const p = this._getRigPos('power');
    const lifted = this.dragMode === 'move' && this.dragItem === 'power' && this.dragMoved;
    const liftY = lifted ? -14 : 0;
    const isOn = v.power.isOn;

    if (this.selectedItem === 'power') this._drawSelectionHalo(ctx, p.x, p.y + 42, 98, 36, '#ffde32');
    this._drawShadow(ctx, p.x, p.y + 42, 92, 34, lifted);

    if (isOn) {
      const g = ctx.createRadialGradient(p.x, p.y + 10, 12, p.x, p.y + 10, 145);
      g.addColorStop(0, v.power.overclock ? 'rgba(16,245,196,0.34)' : 'rgba(0,209,255,0.3)');
      g.addColorStop(1, 'rgba(0,209,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 20, 145, 72, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const diodeTag = v.power.blockingDiode ? ' · 1N4148' : '';
    if (v.power.type === 'battery_9v') {
      const n = Math.min(4, v.power.batteryCount);
      for (let i = n - 1; i >= 0; i--) {
        const ox = (i - (n - 1) * 0.5) * 26;
        const oy = -i * 6;
        this._drawSprite(ctx, 'battery_9v', p.x + ox, p.y - 26 + liftY + oy, 132, 162, isOn ? '#00d1ff' : null, isOn ? 18 : 0);
      }
      this._drawPillLabel(ctx, `${v.power.batteryCount}× 9V Battery (${v.volts}V)`, p.x, p.y + 72, '#ffde32');
    } else if (v.power.type === 'zapper') {
      this._drawSprite(ctx, 'zapper', p.x, p.y - 18 + liftY, 210, 175, isOn ? '#00d1ff' : null, isOn ? 24 : 0);
      if (isOn) {
        ctx.fillStyle = '#ff2244';
        ctx.shadowColor = '#ff2244';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(p.x - 16, p.y - 24 + liftY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      this._drawPillLabel(ctx, `Mosquito Zapper · 1,500 V${diodeTag}${isOn ? ' (LIVE)' : ''}`, p.x, p.y + 74, isOn ? '#00d1ff' : '#ffde32');
    } else {
      this._drawSprite(
        ctx,
        'super_zapper',
        p.x,
        p.y - 24 + liftY,
        225,
        195,
        isOn ? (v.power.overclock ? '#10f5c4' : '#00d1ff') : null,
        isOn ? 32 : 0
      );
      this._drawPillLabel(
        ctx,
        `Super-Zapper · ${(v.volts / 1000).toFixed(0)} kV${diodeTag}${isOn ? ' (LIVE)' : ''}`,
        p.x,
        p.y + 76,
        isOn ? '#10f5c4' : '#ffde32'
      );
    }
  }

  private _drawVesselRig(ctx: CanvasRenderingContext2D, key: 'A' | 'B') {
    const v = this.view!;
    const vState = key === 'A' ? v.vesselA : v.vesselB;
    const rigKey: ItemKey = key === 'A' ? 'vesselA' : 'vesselB';
    const pos = this._getRigPos(rigKey);
    const lifted = this.dragMode === 'move' && this.dragItem === rigKey && this.dragMoved;
    const liftPx = (key === 'A' ? this.anim.liftA * 92 : 0) + (lifted ? 14 : 0);

    if (!vState.type) {
      ctx.save();
      ctx.strokeStyle = key === 'A' ? 'rgba(0,209,255,0.45)' : 'rgba(255,59,92,0.45)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 20, 74, 28, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      this._drawPillLabel(ctx, key === 'A' ? 'Drop Vessel A Here (−)' : 'Drop Vessel B Here (+)', pos.x, pos.y + 58, key === 'A' ? '#00d1ff' : '#ff3b5c');
      ctx.restore();
      return;
    }

    if (this.selectedItem === rigKey) {
      this._drawSelectionHalo(ctx, pos.x, pos.y + 44, 88, 32, key === 'B' ? '#ff3b5c' : '#00d1ff');
    }
    this._drawShadow(ctx, pos.x, pos.y + 46, 84, 30, liftPx > 12);

    const charge = vState.netChargeNc;
    if (Math.abs(charge) > 0.5 || v.power.isOn) {
      const col =
        charge > 0.5
          ? 'rgba(255, 59, 92, 0.32)'
          : vState.ionSpecies === 'HCOO-'
          ? 'rgba(16, 245, 196, 0.34)'
          : 'rgba(0, 209, 255, 0.32)';
      const g = ctx.createRadialGradient(pos.x, pos.y + 20, 12, pos.x, pos.y + 20, 130);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 26, 130, 58, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lab stand behind vessel
    if (vState.electrode) {
      const dipOff = (1 - (key === 'A' ? this.anim.dipA : this.anim.dipB)) * 58;
      const armY = pos.y - 162 - dipOff;
      ctx.save();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pos.x - 95, pos.y + 28);
      ctx.lineTo(pos.x - 95, pos.y - 230);
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(pos.x - 95, armY);
      ctx.lineTo(pos.x, armY);
      ctx.stroke();
      ctx.fillStyle = '#d4a33a';
      ctx.beginPath();
      ctx.roundRect(pos.x - 103, armY - 10, 16, 20, 4);
      ctx.fill();
      ctx.restore();
    }

    const isBag = vState.type === 'plastic_bag';
    const isThick = vState.type === 'thick_glass';
    const isSeatedInFoil = vState.foilWrapped && liftPx < 10;
    const foilY = pos.y + 12 - (key === 'A' ? this.anim.foilCling * 20 : 0);

    // Foil cradle left on mat ONLY while vessel is lifted up in Classic Lift mode
    if (vState.foilWrapped && !isSeatedInFoil) {
      this._drawSprite(ctx, 'foil_wrap', pos.x + 4, foilY, isBag ? 156 : 152, 114);
    }

    // Matched studio sprite for exact container state (ZERO fake overlays!)
    const vy = pos.y - 42 - liftPx;
    let spriteKey = isBag ? 'plastic_bag' : 'beaker_glass';
    if (isSeatedInFoil) {
      if (isBag) {
        spriteKey = vState.plasticInsulated && this.sprites.bag_sleeved ? 'bag_sleeved' : 'bag_foiled';
      } else {
        spriteKey = vState.plasticInsulated ? 'beaker_sleeved' : 'beaker_foiled';
      }
    }
    const glowCol =
      charge > 0.5 ? '#ff3b5c' : vState.ionSpecies === 'HCOO-' ? '#10f5c4' : charge < -0.5 ? '#00d1ff' : null;
    this._drawSprite(ctx, spriteKey, pos.x, vy, isThick ? 168 : isBag ? 162 : 158, 196, glowCol, glowCol ? 22 : 0);

    // Liquid body (water OR opaque/tinted potions: Milk, OJ, Tea, Coffee), meniscus, bubbles & rising steam
    if (vState.waterType) {
      const wSpec = WATER_SPECS[vState.waterType];
      const vis = wSpec.visual;
      const liqX = pos.x + (isBag ? 0 : 4);
      const liqW = isBag ? 94 : isThick ? 92 : 88;
      const liqTop = vy - (isBag ? 4 : 25);
      const liqH = isSeatedInFoil ? (isBag ? 26 : 36) : isBag ? 78 : 96;
      const menY = wSpec.isPotion
        ? isBag
          ? vy + 0.5 + Math.sin(this.elapsed * 2.6) * 0.7
          : vy - 27 + Math.sin(this.elapsed * 2.6) * 0.7
        : liqTop + 7 + Math.sin(this.elapsed * 3) * 1.0;

      ctx.save();
      if (wSpec.isPotion) {
        // Warm mango-gold brightness shift on charged Orange Juice (#71)
        const ojMangoShift =
          vState.waterType === 'orange_juice' && Math.abs(charge) > wSpec.bufferUcL;
        const rimHighlight =
          charge > 0.5
            ? '#ff758f'
            : charge < -0.5
            ? vState.ionSpecies === 'HCOO-'
              ? '#5eead4'
              : '#7dd3fc'
            : 'rgba(255, 255, 255, 0.65)';

        if (isBag && isSeatedInFoil) {
          // Foiled / sleeved ziplock bag: foil wraps all the way up to the liquid surface,
          // so render ONLY the organic tilted liquid pool nested cleanly INSIDE the crinkled foil collar!
          const poolCx = pos.x + 2.5;
          const poolCy = menY;
          const poolRx = 58.5;
          const poolRy = 12.2;
          const poolRot = -0.082;

          ctx.save();
          ctx.translate(poolCx, poolCy);
          ctx.rotate(poolRot);

          ctx.beginPath();
          ctx.ellipse(0, 0, poolRx, poolRy, 0, 0, Math.PI * 2);
          const poolGrad = ctx.createRadialGradient(-12, -3, 6, 0, 2, poolRx * 1.05);
          poolGrad.addColorStop(0, ojMangoShift ? '#fde047' : vis.meniscus);
          poolGrad.addColorStop(0.55, ojMangoShift ? '#fbbf24' : vis.top);
          poolGrad.addColorStop(1, ojMangoShift ? '#d97706' : vis.mid);
          ctx.globalAlpha = Math.min(0.95, vis.opacity + 0.04);
          ctx.fillStyle = poolGrad;
          ctx.fill();

          // Clip inside pool surface for pulp flecks, charge tint, inner shadow & plastic sheen
          ctx.save();
          ctx.clip();
          if (vis.pulp) {
            ctx.globalAlpha = 0.55;
            ctx.fillStyle = '#fef08a';
            for (let p = 0; p < 14; p++) {
              const px = -poolRx * 0.78 + ((p * 19) % Math.floor(poolRx * 1.56));
              const py = -poolRy * 0.55 + ((p * 7 + this.elapsed * 2) % Math.floor(poolRy * 1.1));
              ctx.beginPath();
              ctx.ellipse(px, py, 2.2, 0.9, (p % 4) * 0.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (Math.abs(charge) > 1) {
            ctx.globalAlpha = Math.min(0.32, 0.1 + Math.log10(1 + Math.abs(charge)) * 0.06);
            ctx.fillStyle = charge > 0 ? '#ff3b5c' : vState.ionSpecies === 'HCOO-' ? '#10f5c4' : '#00d1ff';
            ctx.fillRect(-poolRx, -poolRy, poolRx * 2, poolRy * 2);
          }
          // Subtle back-rim depth shadow & plastic film sheen across the pool
          const depthGrad = ctx.createLinearGradient(0, -poolRy, 0, poolRy);
          depthGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
          depthGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.14)');
          depthGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.02)');
          depthGrad.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
          ctx.globalAlpha = 1;
          ctx.fillStyle = depthGrad;
          ctx.fillRect(-poolRx, -poolRy, poolRx * 2, poolRy * 2);

          // Diagonal translucent ziplock-film reflection glints over the liquid surface
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.beginPath();
          ctx.ellipse(-24, 1, 14, 3.2, -0.35, 0, Math.PI * 2);
          ctx.ellipse(22, -2, 16, 2.8, 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Soft meniscus edge & front foil-lip tuck highlight
          ctx.globalAlpha = 0.65;
          ctx.strokeStyle = rimHighlight;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(0, 0, poolRx, poolRy, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = 0.72;
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.ellipse(0, 0.8, poolRx, poolRy, 0, 0.12, Math.PI - 0.12);
          ctx.stroke();
          ctx.restore();
        } else if (isBag) {
          // Unfoiled / lifted translucent ziplock bag: soft organic lower pouch contoured to plastic_bag.webp!
          const poolCx = pos.x + 2.5;
          const poolCy = menY;
          const poolRx = 56.5;
          const poolRy = 11.2;
          const poolRot = -0.082;

          ctx.beginPath();
          ctx.moveTo(pos.x - 53, poolCy + 5);
          ctx.bezierCurveTo(pos.x - 58, poolCy + 34, pos.x - 63, poolCy + 64, pos.x - 58, vy + 83);
          ctx.quadraticCurveTo(pos.x - 28, vy + 88, pos.x + 6, vy + 79);
          ctx.quadraticCurveTo(pos.x + 42, vy + 71, pos.x + 61, vy + 61);
          ctx.bezierCurveTo(pos.x + 64, poolCy + 35, pos.x + 62, poolCy + 14, pos.x + 58, poolCy - 4);
          ctx.ellipse(poolCx, poolCy, poolRx, poolRy, poolRot, 0, Math.PI, true);
          ctx.closePath();

          const bagGrad = ctx.createLinearGradient(pos.x - 58, poolCy, pos.x + 60, vy + 82);
          bagGrad.addColorStop(0, ojMangoShift ? '#fbbf24' : vis.top);
          bagGrad.addColorStop(0.55, ojMangoShift ? '#f59e0b' : vis.mid);
          bagGrad.addColorStop(1, vis.bottom);
          ctx.globalAlpha = Math.max(0.76, vis.opacity * 0.9);
          ctx.fillStyle = bagGrad;
          ctx.fill();

          // Clip inside pouch for pulp, charge glow, soft bag shadows & plastic creases
          ctx.save();
          ctx.clip();
          if (vis.pulp) {
            ctx.globalAlpha = 0.48;
            ctx.fillStyle = '#fef08a';
            for (let p = 0; p < 20; p++) {
              const px = pos.x - 48 + ((p * 23) % 98);
              const py = poolCy + 10 + ((p * 17 + this.elapsed * 4) % 62);
              ctx.beginPath();
              ctx.ellipse(px, py, 2.3, 1.1, (p % 5) * 0.4, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (Math.abs(charge) > 1) {
            ctx.globalAlpha = Math.min(0.32, 0.1 + Math.log10(1 + Math.abs(charge)) * 0.06);
            ctx.fillStyle = charge > 0 ? '#ff3b5c' : vState.ionSpecies === 'HCOO-' ? '#10f5c4' : '#00d1ff';
            ctx.fillRect(pos.x - 68, poolCy - 18, 136, 114);
          }
          // Soft translucent plastic bag shading & diagonal plastic-wrap folds so bag visibly encloses liquid
          const sideShade = ctx.createLinearGradient(pos.x - 60, poolCy, pos.x + 62, poolCy);
          sideShade.addColorStop(0, 'rgba(255,255,255,0.28)');
          sideShade.addColorStop(0.12, 'rgba(0,0,0,0.14)');
          sideShade.addColorStop(0.45, 'rgba(255,255,255,0.06)');
          sideShade.addColorStop(0.82, 'rgba(0,0,0,0.14)');
          sideShade.addColorStop(0.95, 'rgba(255,255,255,0.32)');
          sideShade.addColorStop(1, 'rgba(0,0,0,0.16)');
          ctx.globalAlpha = 1;
          ctx.fillStyle = sideShade;
          ctx.fillRect(pos.x - 68, poolCy - 18, 136, 114);

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pos.x - 42, poolCy + 16);
          ctx.quadraticCurveTo(pos.x - 14, poolCy + 42, pos.x - 36, vy + 76);
          ctx.moveTo(pos.x + 28, poolCy + 10);
          ctx.quadraticCurveTo(pos.x + 8, poolCy + 44, pos.x + 36, vy + 64);
          ctx.stroke();
          ctx.restore();

          // Glossy tilted top meniscus inside the ziplock bag
          ctx.save();
          ctx.translate(poolCx, poolCy);
          ctx.rotate(poolRot);
          ctx.globalAlpha = vis.crema ? 0.94 : 0.9;
          ctx.fillStyle = ojMangoShift ? '#fde047' : vis.meniscus;
          ctx.beginPath();
          ctx.ellipse(0, 0, poolRx, poolRy, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.72;
          ctx.strokeStyle = rimHighlight;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        } else {
          // Wall-to-wall cylindrical interior fill matched to EXACT borosilicate beaker & foil-collar geometry!
          const bx = pos.x + 5;
          const halfW = isThick ? 59 : 57;
          const menRy = 17.5;
          // Foil wraps up to vy-18 on left/right sides and curves down to vy+7 at front center;
          // unfoiled glass descends to rounded borosilicate bottom at vy+66 (curved to vy+83).
          const botSideY = isSeatedInFoil ? vy - 18 : vy + 66;
          const botRx = isSeatedInFoil ? halfW : halfW * 0.94;
          const botRy = isSeatedInFoil ? 25 : 17.5;
          const fillH = Math.max(22, botSideY + botRy - (menY - menRy));

          ctx.beginPath();
          ctx.moveTo(bx - halfW, menY);
          ctx.lineTo(bx - botRx, botSideY);
          ctx.ellipse(bx, botSideY, botRx, botRy, 0, Math.PI, 0, true);
          ctx.lineTo(bx + halfW, menY);
          ctx.ellipse(bx, menY, halfW, menRy, 0, 0, Math.PI, true);
          ctx.closePath();

          const bodyGrad = ctx.createLinearGradient(bx - halfW, menY, bx + halfW, botSideY + botRy);
          bodyGrad.addColorStop(0, ojMangoShift ? '#fbbf24' : vis.top);
          bodyGrad.addColorStop(0.55, ojMangoShift ? '#f59e0b' : vis.mid);
          bodyGrad.addColorStop(1, vis.bottom);
          ctx.globalAlpha = vis.opacity;
          ctx.fillStyle = bodyGrad;
          ctx.fill();

          // Clip inside liquid body for citrus pulp flecks, charge tint, and realistic cylindrical glass shading
          ctx.save();
          ctx.clip();
          if (vis.pulp) {
            ctx.globalAlpha = 0.52;
            ctx.fillStyle = '#fef08a';
            for (let p = 0; p < 18; p++) {
              const px = bx - halfW * 0.82 + ((p * 23) % Math.floor(halfW * 1.64));
              const py = menY + 4 + ((p * 17 + this.elapsed * 4) % Math.max(14, fillH - 12));
              ctx.beginPath();
              ctx.ellipse(px, py, 2.3, 1.1, (p % 5) * 0.4, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (Math.abs(charge) > 1) {
            ctx.globalAlpha = Math.min(0.32, 0.1 + Math.log10(1 + Math.abs(charge)) * 0.06);
            ctx.fillStyle = charge > 0 ? '#ff3b5c' : vState.ionSpecies === 'HCOO-' ? '#10f5c4' : '#00d1ff';
            ctx.fillRect(bx - halfW, menY - menRy, halfW * 2, fillH + 8);
          }
          // Cylindrical glass curvature shading & vertical specular highlight
          const glassHi = ctx.createLinearGradient(bx - halfW, menY, bx + halfW, menY);
          glassHi.addColorStop(0, 'rgba(0,0,0,0.22)');
          glassHi.addColorStop(0.11, 'rgba(255,255,255,0.34)');
          glassHi.addColorStop(0.24, 'rgba(255,255,255,0.03)');
          glassHi.addColorStop(0.82, 'rgba(0,0,0,0.12)');
          glassHi.addColorStop(0.93, 'rgba(255,255,255,0.24)');
          glassHi.addColorStop(1, 'rgba(0,0,0,0.22)');
          ctx.globalAlpha = 1;
          ctx.fillStyle = glassHi;
          ctx.fillRect(bx - halfW, menY - menRy, halfW * 2, fillH + 8);
          ctx.restore();

          // Glossy top surface / crema meniscus ellipse
          ctx.globalAlpha = vis.crema ? 0.94 : 0.92;
          ctx.fillStyle = ojMangoShift ? '#fde047' : vis.meniscus;
          ctx.beginPath();
          ctx.ellipse(bx, menY, halfW, menRy, 0, 0, Math.PI * 2);
          ctx.fill();

          // Subtle meniscus rim highlight
          ctx.globalAlpha = 0.7;
          ctx.strokeStyle = rimHighlight;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Crisp silver foil-lip tuck highlight on foiled beakers + subtle outer-glass mL scale marks
          if (isSeatedInFoil) {
            ctx.globalAlpha = 0.72;
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.ellipse(bx, botSideY, botRx, botRy, 0, 0.08, Math.PI - 0.08);
            ctx.stroke();
          }
          ctx.globalAlpha = 0.62;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.lineWidth = 1.1;
          ctx.font = '600 9px Inter, system-ui, sans-serif';
          ctx.textAlign = 'left';
          const tickX = bx + 11;
          const marks = isSeatedInFoil
            ? [{ y: vy - 18, l: '500 ml' }, { y: vy + 2, l: '400' }]
            : [
                { y: vy - 18, l: '500 ml' },
                { y: vy + 2, l: '400' },
                { y: vy + 22, l: '300' },
                { y: vy + 42, l: '200' },
                { y: vy + 62, l: '100' },
              ];
          ctx.beginPath();
          ctx.moveTo(tickX, marks[0].y);
          ctx.lineTo(tickX, marks[marks.length - 1].y);
          for (const mk of marks) {
            ctx.moveTo(tickX, mk.y);
            ctx.lineTo(tickX + 10, mk.y);
            ctx.fillText(mk.l, tickX + 13, mk.y + 3);
          }
          ctx.stroke();
        }
      } else {
        // Clear water (Distilled, CO2, Tap) — preserves original translucent crystal-glass look!
        ctx.beginPath();
        ctx.ellipse(liqX, liqTop + liqH * 0.5, liqW * 0.5, liqH * 0.52, 0, 0, Math.PI * 2);
        ctx.clip();

        const liqGrad = ctx.createLinearGradient(liqX, liqTop, liqX, liqTop + liqH);
        if (charge > 0.5) {
          liqGrad.addColorStop(0, 'rgba(255, 77, 109, 0.36)');
          liqGrad.addColorStop(1, 'rgba(217, 4, 41, 0.54)');
        } else if (vState.ionSpecies === 'HCOO-') {
          liqGrad.addColorStop(0, 'rgba(16, 245, 196, 0.38)');
          liqGrad.addColorStop(1, 'rgba(5, 150, 105, 0.54)');
        } else if (charge < -0.5) {
          liqGrad.addColorStop(0, 'rgba(0, 209, 255, 0.36)');
          liqGrad.addColorStop(1, 'rgba(2, 132, 199, 0.52)');
        } else {
          liqGrad.addColorStop(0, 'rgba(147, 215, 255, 0.14)');
          liqGrad.addColorStop(1, 'rgba(56, 189, 248, 0.18)');
        }
        ctx.fillStyle = liqGrad;
        ctx.fillRect(liqX - liqW * 0.6, liqTop - 6, liqW * 1.2, liqH + 12);

        if (vState.waterType === 'co2_distilled') {
          ctx.fillStyle = 'rgba(224, 255, 250, 0.88)';
          for (let b = 0; b < 12; b++) {
            const bx = liqX - liqW * 0.34 + ((b * 19) % Math.floor(liqW * 0.68));
            const by = liqTop + liqH - 2 - ((this.elapsed * 32 + b * 13) % Math.max(14, liqH - 4));
            ctx.beginPath();
            ctx.arc(bx, by, 1.5 + (b % 2) * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();

      // Animated rising steam wisps above Hot Tea & Coffee!
      if (vis.steam) {
        ctx.save();
        for (let s = 0; s < 4; s++) {
          const phase = (this.elapsed * 0.68 + s * 0.25) % 1;
          const sx = liqX + (s - 1.5) * 18 + Math.sin(this.elapsed * 2.2 + s * 1.9) * 8;
          const sy = menY - 14 - phase * 74;
          ctx.strokeStyle = `rgba(232, 245, 255, ${((1 - phase) * 0.62).toFixed(2)})`;
          ctx.lineWidth = 4.6 - phase * 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy + 18);
          ctx.quadraticCurveTo(sx + Math.sin(this.elapsed * 2.8 + s) * 10, sy + 4, sx - 4, sy - 12);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (!wSpec.isPotion) {
        ctx.save();
        ctx.strokeStyle =
          charge > 0.5
            ? 'rgba(255, 117, 143, 0.82)'
            : vState.ionSpecies === 'HCOO-'
            ? 'rgba(94, 234, 212, 0.85)'
            : charge < -0.5
            ? 'rgba(125, 211, 252, 0.85)'
            : 'rgba(186, 230, 253, 0.45)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(liqX, menY, liqW * 0.46, 10.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (key === 'A' && this.anim.spinAnim > 0.02) {
        ctx.save();
        ctx.strokeStyle = charge > 0 ? '#ff3b5c' : '#00d1ff';
        ctx.globalAlpha = this.anim.spinAnim * 0.9;
        ctx.lineWidth = 3;
        for (let r = 0; r < 3; r++) {
          const startA = this.elapsed * (charge > 0 ? -9 : 9) + r * 2.1;
          ctx.beginPath();
          ctx.ellipse(liqX, menY, 30 - r * 7, 8 - r * 1.8, 0, startA, startA + 1.5);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Photorealistic Electrode Sprite
    if (vState.electrode) {
      const dipOff = (1 - (key === 'A' ? this.anim.dipA : this.anim.dipB)) * 58;
      const ey = pos.y - 104 - dipOff;
      const eKey =
        vState.electrode === 'bdd'
          ? 'electrode_bdd'
          : vState.electrode === 'platinum'
          ? 'electrode_platinum'
          : vState.electrode === 'copper' && this.sprites.electrode_copper
          ? 'electrode_copper'
          : vState.electrode === 'copper'
          ? null
          : 'electrode_spoon';
      if (eKey) {
        this._drawSprite(
          ctx,
          eKey,
          pos.x,
          ey,
          68,
          128,
          vState.electrode === 'bdd' ? '#10f5c4' : '#ffffff',
          vState.electrode === 'bdd' ? 12 : 5
        );
      } else {
        ctx.save();
        ctx.strokeStyle = '#d97736';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pos.x, ey - 58);
        ctx.lineTo(pos.x, ey + 42);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Visual Foil-Height rim line when adjusted away from default 65% (shows dry-rim safety margin!)
    if (isSeatedInFoil && vState.foilHeightPct !== 65) {
      const volts = v.volts;
      const maxSafe = volts >= 12000 ? 78 : volts >= 1500 ? 85 : 96;
      const dangerRim = vState.foilHeightPct >= maxSafe;
      const rimY = vy + 78 - (vState.foilHeightPct / 100) * 145;
      ctx.save();
      ctx.strokeStyle = dangerRim ? '#ff3b5c' : '#ffde32';
      ctx.lineWidth = dangerRim ? 3 : 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pos.x - 52, rimY);
      ctx.lineTo(pos.x + 52, rimY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '800 10px Inter, sans-serif';
      ctx.fillStyle = dangerRim ? '#ff4d6d' : '#ffde32';
      ctx.textAlign = 'center';
      ctx.fillText(
        dangerRim ? `⚠ Foil ${vState.foilHeightPct}% (Flashover!)` : `Foil ${vState.foilHeightPct}%`,
        pos.x,
        rimY - 7
      );
      ctx.restore();
    }

    const wMeta = vState.waterType ? WATER_SPECS[vState.waterType] : null;
    const spTag =
      wMeta?.isPotion
        ? ` · ${wMeta.shortName}${vState.ionSpecies !== 'neutral' ? ` (${vState.ionSpecies})` : ''}`
        : vState.ionSpecies !== 'neutral'
        ? ` · ${vState.ionSpecies}`
        : vState.waterType === 'co2_distilled'
        ? ' · CO₂'
        : vState.waterType === 'distilled'
        ? ' · Distilled'
        : '';
    const volTag = vState.volumeMl !== 350 ? ` · ${vState.volumeMl}mL` : '';
    this._drawPillLabel(
      ctx,
      `Vessel ${key}${volTag}${spTag}`,
      pos.x,
      pos.y + 78,
      charge > 0.5 || key === 'B'
        ? '#ff3b5c'
        : wMeta?.isPotion
        ? wMeta.visual.labelColor
        : vState.ionSpecies === 'HCOO-'
        ? '#10f5c4'
        : '#00d1ff'
    );
  }

  private _drawMeterRig(ctx: CanvasRenderingContext2D) {
    const m = this._getRigPos('meter');
    const lifted = this.dragMode === 'move' && this.dragItem === 'meter' && this.dragMoved;
    const ly = lifted ? -12 : 0;
    if (this.selectedItem === 'meter') this._drawSelectionHalo(ctx, m.x, m.y + 42, 86, 28, '#22c55e');
    this._drawShadow(ctx, m.x, m.y + 42, 82, 26, lifted);
    this._drawSprite(ctx, 'multimeter', m.x, m.y - 10 + ly, 164, 152);

    const meas = this.view!.measurement;
    const rawMv = Math.abs(meas.meterMv) >= 0.05 ? meas.meterMv : meas.lastDischargeMv || 0;
    const absMv = Math.abs(rawMv);
    const sign = rawMv > 0.05 ? '+' : rawMv < -0.05 ? '−' : '';
    const isStray = meas.meterMode === 'stray' && Math.abs(meas.meterMv) >= 0.05;

    // 1 µF capacitor: 1 mV = 1 nC, 1,000 mV = 1 V = 1 µC
    const lcdText =
      absMv >= 100000
        ? `${sign}${(absMv / 1000).toFixed(0)}V`
        : absMv >= 1000
        ? `${sign}${(absMv / 1000).toFixed(2)}V`
        : `${sign}${absMv.toFixed(1)}mV`;

    const lcdColor = isStray
      ? '#fbbf24'
      : rawMv < -0.05
      ? '#ff4d6d'
      : '#4ade80';

    ctx.save();
    ctx.fillStyle = rawMv < -0.05 && !isStray ? 'rgba(42, 12, 20, 0.92)' : 'rgba(10, 34, 24, 0.92)';
    ctx.beginPath();
    ctx.roundRect(m.x - 40, m.y - 54 + ly, 80, 28, 4);
    ctx.fill();
    ctx.fillStyle = lcdColor;
    ctx.font = 'bold 13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lcdText, m.x, m.y - 40 + ly);
    ctx.restore();

    // Water charge Q = -C * V (opposite sign to foil discharge!)
    const waterNc = -rawMv;
    const qSign = waterNc < -0.05 ? '−' : waterNc > 0.05 ? '+' : '';
    const qMag = Math.abs(waterNc);
    const qLabel =
      qMag >= 1000
        ? `${qSign}${(qMag / 1000).toFixed(2)} µC`
        : `${qSign}${qMag.toFixed(1)} nC`;
    const pillText = isStray
      ? '1µF Meter · Stray (Lift!)'
      : qMag < 0.05
      ? '1µF Meter · 0.0 nC'
      : meas.meterMode === 'faraday_cup' && meas.coulombTestResult
      ? `1µF Cup (V-${meas.coulombTestResult.target}) · ${qLabel} ${waterNc < 0 ? '(BW−)' : '(CW+)'}`
      : `1µF · ${qLabel} ${waterNc < 0 ? '(BW−)' : '(CW+)'}`;
    const pillColor = isStray ? '#ffde32' : waterNc > 0.05 ? '#ff3b5c' : '#22c55e';
    this._drawPillLabel(ctx, pillText, m.x, m.y + 66, pillColor);
  }

  private _drawGroundRig(ctx: CanvasRenderingContext2D) {
    const g = this._getRigPos('ground');
    const lifted = this.dragMode === 'move' && this.dragItem === 'ground' && this.dragMoved;
    const ly = lifted ? -12 : 0;
    if (this.selectedItem === 'ground') this._drawSelectionHalo(ctx, g.x, g.y + 46, 82, 28, '#22c55e');
    this._drawShadow(ctx, g.x, g.y + 46, 76, 26, lifted);
    this._drawSprite(ctx, 'earth_plant', g.x, g.y - 26 + ly, 170, 185);
    this._drawPillLabel(ctx, 'Earth Ground Soil ⏚', g.x, g.y + 72, '#22c55e');
  }

  private _drawPreserveRig(ctx: CanvasRenderingContext2D) {
    const pr = this._getRigPos('preserve');
    const lifted = this.dragMode === 'move' && this.dragItem === 'preserve' && this.dragMoved;
    const ly = lifted ? -12 : 0;
    const p = this.view!.preservation;
    const showCw = p.cwBottled || this.view!.mode === 'hypercharge' || this.view!.vesselB.type !== null;

    if (this.selectedItem === 'preserve') this._drawSelectionHalo(ctx, pr.x, pr.y + 30, 145, 48, '#ffde32');

    // Sleek dark slate bottling tray (left side: Blessed Water Vinolok; right side: Cursed Water HDPE / Burial Cutaway)
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 34, 0.72)';
    ctx.strokeStyle = 'rgba(255, 222, 50, 0.34)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(pr.x - 134, pr.y - 16 + ly, 268, 78, 16);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // ── LEFT: BLESSED WATER VINOLOK BOTTLE ──
    const bx = pr.x - 62;
    const by = pr.y - 46 + ly;
    const bwCol = p.bwStoredSpecies === 'HCOO-' ? '#10f5c4' : '#00d1ff';
    this._drawShadow(ctx, bx, pr.y + 38, 44, 16, lifted);

    // Subtle glowing aura behind bottle once bottled
    if (p.bwBottled) {
      ctx.save();
      const bg = ctx.createRadialGradient(bx, by + 16, 8, bx, by + 16, 72);
      bg.addColorStop(0, p.bwStoredSpecies === 'HCOO-' ? 'rgba(16,245,196,0.34)' : 'rgba(0,209,255,0.34)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx, by + 16, 72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Empty glass looks dimmer/clearer until filled!
    ctx.save();
    if (!p.bwBottled && this.anim.bwFill < 0.05) {
      ctx.globalAlpha = 0.56;
    }
    this._drawSprite(
      ctx,
      'vinolok_bottle',
      bx,
      by,
      114,
      174,
      p.bwBottled ? bwCol : null,
      p.bwBottled ? 26 : 0
    );
    ctx.restore();

    // Animated rising luminous liquid inside Vinolok bottle + floating charge motes
    if (this.anim.bwFill > 0.03) {
      ctx.save();
      const fillH = Math.round(74 * this.anim.bwFill);
      const fillTop = by + 56 - fillH;
      ctx.beginPath();
      ctx.roundRect(bx - 24, fillTop, 48, fillH, 8);
      ctx.clip();
      const lg = ctx.createLinearGradient(bx, fillTop, bx, by + 58);
      lg.addColorStop(0, p.bwStoredSpecies === 'HCOO-' ? 'rgba(16,245,196,0.42)' : 'rgba(0,209,255,0.42)');
      lg.addColorStop(1, p.bwStoredSpecies === 'HCOO-' ? 'rgba(5,150,105,0.52)' : 'rgba(2,132,199,0.52)');
      ctx.fillStyle = lg;
      ctx.fillRect(bx - 26, fillTop, 52, fillH + 4);
      // Meniscus highlight
      ctx.strokeStyle = 'rgba(224,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(bx, fillTop + 2, 22, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Animated Borosilicate Glass Funnel & Laminar Pouring Stream!
    if (this.anim.bwPour > 0.02) {
      const a = Math.min(1, this.anim.bwPour * 1.4);
      const neckY = by - 68;
      ctx.save();
      ctx.globalAlpha = a;
      // Glass funnel cone sitting cleanly in the Vinolok bottle neck
      ctx.fillStyle = 'rgba(210, 240, 255, 0.28)';
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - 24, neckY - 38);
      ctx.lineTo(bx + 24, neckY - 38);
      ctx.lineTo(bx + 5, neckY - 8);
      ctx.lineTo(bx + 5, neckY + 12);
      ctx.lineTo(bx - 5, neckY + 12);
      ctx.lineTo(bx - 5, neckY - 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing parabolic water stream pouring into funnel
      ctx.strokeStyle = bwCol;
      ctx.shadowColor = bwCol;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - 64, neckY - 76);
      ctx.quadraticCurveTo(bx - 12, neckY - 74, bx, neckY - 24);
      ctx.lineTo(bx, by + 32);
      ctx.stroke();

      // Sparkling micro-droplets around funnel rim
      ctx.fillStyle = '#e0ffff';
      for (let i = 0; i < 6; i++) {
        const t = (this.elapsed * 7 + i * 1.3) % 1;
        const dx = Math.sin(i * 2.4) * 14 * t;
        const dy = -10 * Math.sin(t * Math.PI);
        ctx.beginPath();
        ctx.arc(bx + dx, neckY - 24 + dy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Animated Vinolok Glass Cork airtight seal flash!
    if (p.vinolokSealed) {
      const corkDrop = this.anim.corkSeal * 22;
      const corkY = by - 76 - corkDrop;
      ctx.save();
      if (this.anim.corkSeal > 0.05) {
        ctx.strokeStyle = '#ffde32';
        ctx.shadowColor = '#ffde32';
        ctx.shadowBlur = 18;
        ctx.globalAlpha = this.anim.corkSeal;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(bx, by - 72, 14 + (1 - this.anim.corkSeal) * 24, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Crystal glass cork highlight ring on bottle neck
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255, 248, 220, 0.85)';
      ctx.strokeStyle = '#ffde32';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx - 12, corkY - 8, 24, 9, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      this._drawPillLabel(ctx, 'Vinolok Airtight · 6+ mo ✓', bx, by - 102, '#ffde32');
    } else if (!p.bwBottled) {
      this._drawPillLabel(ctx, 'Empty Glass (BW −)', bx, by - 96, '#64748b');
    }

    // Cobalt Blue 30 mL Pocket Dropper + Fine-Mist Spray visual
    if (p.dropperFilled && this.sprites.dropper_bottle) {
      this._drawSprite(ctx, 'dropper_bottle', bx - 54, pr.y - 4 + ly, 50, 88, '#00d1ff', 10);
    }
    if (p.sprayFilled) {
      const sx = bx - 54;
      const sy = pr.y - 2 + ly + (p.dropperFilled ? 24 : 0);
      if (!p.dropperFilled && this.sprites.dropper_bottle) {
        this._drawSprite(ctx, 'dropper_bottle', sx, sy, 48, 84, '#10f5c4', 10);
      }
      if (this.anim.sprayPuff > 0.05) {
        ctx.save();
        ctx.globalAlpha = this.anim.sprayPuff * 0.85;
        ctx.fillStyle = '#7df9ff';
        for (let i = 0; i < 14; i++) {
          const prog = 1 - this.anim.sprayPuff;
          const ang = -2.7 + (i / 14) * 0.8;
          const dist = 12 + prog * 46 + (i % 3) * 8;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(ang) * dist, sy - 38 + Math.sin(ang) * dist, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // ── RIGHT: CURSED WATER HDPE BOTTLE + SILICONE OIL + TEFLON TAPE + FROST-LINE EARTH CUTAWAY ──
    const cx = pr.x + 62;
    if (showCw) {
      const showPit = p.cwBottled || this.anim.cwBury > 0.02;

      if (showPit) {
        // Layered Earth Cross-Section Cutaway showing Topsoil, Frost Line (~1.2 m), and Deep Subsoil!
        const pitX = cx - 58;
        const pitTop = pr.y - 8 + ly;
        const pitW = 116;
        const pitH = 116;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pitX, pitTop, pitW, pitH, 10);
        ctx.clip();

        // Topsoil stratum (above frost line)
        ctx.fillStyle = '#4a2f1d';
        ctx.fillRect(pitX, pitTop, pitW, 44);
        // Deep subsoil clay stratum (below frost line)
        ctx.fillStyle = '#2d1b10';
        ctx.fillRect(pitX, pitTop + 44, pitW, 50);
        // Deep gravel bedrock bed
        ctx.fillStyle = '#1f1510';
        ctx.fillRect(pitX, pitTop + 94, pitW, 24);

        // Grass blades along the ground surface
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2;
        for (let g = 6; g < pitW - 4; g += 9) {
          ctx.beginPath();
          ctx.moveTo(pitX + g, pitTop + 2);
          ctx.lineTo(pitX + g - 2, pitTop - 5);
          ctx.moveTo(pitX + g, pitTop + 2);
          ctx.lineTo(pitX + g + 3, pitTop - 4);
          ctx.stroke();
        }

        // Excavated trench cavity (dark hollow that fills back in as cwBury -> 1!)
        const fillBack = Math.max(0, (this.anim.cwBury - 0.55) / 0.45);
        ctx.fillStyle = 'rgba(8, 5, 3, 0.78)';
        ctx.fillRect(cx - 32, pitTop + 2, 64, 106);

        // HDPE Bottle descending smoothly BELOW the Frost Line!
        const descend = Math.min(1, this.anim.cwBury / 0.62);
        const bottleScale = 1 - descend * 0.34;
        const bottleCenterY = pr.y - 34 + ly + descend * 102;
        ctx.save();
        ctx.globalAlpha = p.cwBottled ? 1 : 0.55;
        this._drawSprite(
          ctx,
          'hdpe_cw_bottle',
          cx,
          bottleCenterY,
          106 * bottleScale,
          152 * bottleScale,
          p.cwBottled && !p.cwBuried ? '#ff3b5c' : null,
          16
        );

        // Visible Amber Silicone Oil meniscus ring at bottle shoulder!
        if (p.cwSiliconeOil) {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.82)';
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(cx - 21 * bottleScale, bottleCenterY - 30 * bottleScale, 42 * bottleScale, 6 * bottleScale, 3);
          ctx.fill();
          ctx.stroke();
        }

        // Visible White Criss-Crossed PTFE Teflon Tape on cap threads!
        if (p.cwTeflonSealed) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(cx - 17 * bottleScale, bottleCenterY - 46 * bottleScale, 34 * bottleScale, 9 * bottleScale, 3);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        // Earth backfill rising smoothly over the buried bottle (cwBury 0.55 -> 1.0)!
        if (fillBack > 0.02) {
          const dirtH = Math.round(fillBack * 98);
          const dirtTop = pitTop + 106 - dirtH;
          const dg = ctx.createLinearGradient(cx, dirtTop, cx, pitTop + 108);
          dg.addColorStop(0, '#5a3a24');
          dg.addColorStop(1, '#362113');
          ctx.fillStyle = dg;
          ctx.fillRect(cx - 32, dirtTop, 64, dirtH);
          // Dirt clod speckles
          ctx.fillStyle = '#24140b';
          for (let d = 0; d < 14; d++) {
            const dx = cx - 26 + ((d * 17) % 52);
            const dy = dirtTop + 4 + ((d * 13) % Math.max(6, dirtH - 6));
            ctx.beginPath();
            ctx.arc(dx, dy, 2 + (d % 2), 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Crisp Dashed Icy-Blue FROST LINE across the earth cutaway!
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(pitX + 2, pitTop + 44);
        ctx.lineTo(pitX + pitW - 2, pitTop + 44);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '800 9px Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('❄ FROST LINE', pitX + pitW - 5, pitTop + 40);
        ctx.restore();

        // Outer frame around Earth Cutaway
        ctx.save();
        ctx.strokeStyle = p.cwBuried ? 'rgba(34, 197, 94, 0.7)' : 'rgba(255, 59, 92, 0.48)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(pitX, pitTop, pitW, pitH, 10);
        ctx.stroke();
        ctx.restore();

        // Draw HDPE bottle ABOVE the pit before it descends so its cap/neck never gets clipped!
        if (this.anim.cwBury < 0.15) {
          const bottleY = pr.y - 34 + ly + this.anim.cwBury * 55;
          this._drawSprite(ctx, 'hdpe_cw_bottle', cx, bottleY, 106, 152, p.cwBottled ? '#ff3b5c' : null, 18);
          if (p.cwSiliconeOil) {
            ctx.save();
            ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.roundRect(cx - 21, bottleY - 30, 42, 6, 3);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
          if (p.cwTeflonSealed) {
            ctx.save();
            ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(cx - 17, bottleY - 47, 34, 9, 3);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      } else {
        // Before CW is bottled: muted empty HDPE bottle standing neatly on tray
        this._drawShadow(ctx, cx, pr.y + 38, 42, 14, lifted);
        ctx.save();
        ctx.globalAlpha = 0.56;
        this._drawSprite(ctx, 'hdpe_cw_bottle', cx, pr.y - 34 + ly, 106, 152);
        ctx.restore();
        this._drawPillLabel(ctx, 'Empty HDPE (CW +)', cx, pr.y - 116 + ly, '#64748b');
      }

      // Animated Crimson Pouring Stream into HDPE Bottle!
      if (this.anim.cwPour > 0.02) {
        const a = Math.min(1, this.anim.cwPour * 1.4);
        const neckY = pr.y - 84 + ly;
        ctx.save();
        ctx.globalAlpha = a;
        // Red-tagged dedicated CW funnel
        ctx.fillStyle = 'rgba(255, 80, 110, 0.25)';
        ctx.strokeStyle = '#ff4d6d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 22, neckY - 34);
        ctx.lineTo(cx + 22, neckY - 34);
        ctx.lineTo(cx + 5, neckY - 6);
        ctx.lineTo(cx + 5, neckY + 10);
        ctx.lineTo(cx - 5, neckY + 10);
        ctx.lineTo(cx - 5, neckY - 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Crimson pour stream
        ctx.strokeStyle = '#ff3b5c';
        ctx.shadowColor = '#ff3b5c';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 54, neckY - 68);
        ctx.quadraticCurveTo(cx - 10, neckY - 66, cx, neckY - 20);
        ctx.lineTo(cx, neckY + 18);
        ctx.stroke();
        ctx.restore();
      }

      // Status pill above CW side showing exact sealing stage
      if (p.cwBuried) {
        this._drawPillLabel(ctx, 'Buried Below Frost Line ✓', cx, pr.y - 30 + ly, '#22c55e');
      } else if (p.cwTeflonSealed) {
        this._drawPillLabel(ctx, 'Oil + Teflon Sealed ✓', cx, pr.y - 118 + ly, '#ffde32');
      } else if (p.cwSiliconeOil) {
        this._drawPillLabel(ctx, 'Silicone Oil Layer ✓', cx, pr.y - 118 + ly, '#fbbf24');
      } else if (p.cwBottled) {
        this._drawPillLabel(ctx, 'CW (+) Bottled — Seal!', cx, pr.y - 118 + ly, '#ff3b5c');
      }
    }

    this._drawPillLabel(
      ctx,
      p.cwBuried
        ? 'BW Sealed · CW Buried ✓'
        : p.bwBottled
        ? 'Bottling & Burial Station'
        : 'Bottling & Burial Tray',
      pr.x,
      pr.y + (showCw && (p.cwBottled || this.anim.cwBury > 0.02) ? 124 : 74),
      '#ffde32'
    );
  }

  private _drawFlameCandle(ctx: CanvasRenderingContext2D, socks: Partial<Record<SocketId, { x: number; y: number }>>) {
    const p = this._getRigPos('power');
    const target = this.view!.measurement.flameTestTarget;
    if (!target) return;
    const deflect = this.view!.measurement.flameDeflection; // -1 = (−) on LEFT / (+) on RIGHT; +1 = (+) on LEFT / (−) on RIGHT
    const negOnLeft = target === 'pwr_neg';

    // Place the candle cleanly in open mat space below-right of power, FLANKED BY BOTH HV LEADS (− and +)!
    const cx = p.x + 215;
    const cy = p.y + 108;
    const leftTip = { x: cx - 42, y: cy - 64 };
    const rightTip = { x: cx + 42, y: cy - 64 };

    const negTip = negOnLeft ? leftTip : rightTip;
    const posTip = negOnLeft ? rightTip : leftTip;

    ctx.save();
    // 1. Draw BOTH HV leads from their exact binding posts to opposite sides of the candle flame!
    if (socks.pwr_neg) {
      const handleOff = negOnLeft ? -26 : 26;
      this._drawCableCurve(ctx, socks.pwr_neg, { x: negTip.x + handleOff, y: negTip.y + 14 }, 'black', 30, true);
    }
    if (socks.pwr_pos) {
      const handleOff = negOnLeft ? 26 : -26;
      this._drawCableCurve(ctx, socks.pwr_pos, { x: posTip.x + handleOff, y: posTip.y + 14 }, 'red', 30, true);
    }

    // Helper to draw an insulated HV probe tip pointing inward toward the candle flame
    const drawProbe = (tip: { x: number; y: number }, side: 'left' | 'right', isNeg: boolean) => {
      const dir = side === 'left' ? -1 : 1;
      const col = isNeg ? '#00d1ff' : '#ff3b5c';
      // Insulated grip handle
      ctx.strokeStyle = col;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tip.x + dir * 32, tip.y + 16);
      ctx.lineTo(tip.x + dir * 12, tip.y + 5);
      ctx.stroke();
      // Bare metal needle tip
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(tip.x + dir * 12, tip.y + 5);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      // Polarity badge on probe
      const bx = tip.x + dir * 24;
      const by = tip.y + 12;
      ctx.fillStyle = 'rgba(7, 13, 25, 0.95)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '800 13px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isNeg ? '−' : '+', bx, by + 0.5);
    };

    drawProbe(negTip, negOnLeft ? 'left' : 'right', true);
    drawProbe(posTip, negOnLeft ? 'right' : 'left', false);

    // 2. Brass candle dish + wax pillar + wick centered right between the two probes
    this._drawShadow(ctx, cx, cy + 12, 32, 11, false);
    ctx.fillStyle = '#926728';
    ctx.strokeStyle = '#f5d07a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 8, 25, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const waxGrad = ctx.createLinearGradient(cx - 12, cy, cx + 12, cy);
    waxGrad.addColorStop(0, '#f3e3b8');
    waxGrad.addColorStop(0.5, '#fffbeb');
    waxGrad.addColorStop(1, '#d8c28c');
    ctx.fillStyle = waxGrad;
    ctx.beginPath();
    ctx.roundRect(cx - 12, cy - 42, 24, 49, 4);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 42);
    ctx.lineTo(cx, cy - 49);
    ctx.stroke();

    // 3. Electric field stream lines pushing from (+) probe toward (−) probe across the flame!
    if (deflect !== 0) {
      const pullDir = negOnLeft ? -1 : 1; // flame ALWAYS bends toward the (−) probe!
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 209, 255, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(posTip.x - pullDir * 2, posTip.y + i * 6);
        ctx.lineTo(negTip.x + pullDir * 2, negTip.y + i * 6);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. Candle flame bending decisively TOWARD (−) and AWAY from (+)
    const bendDir = deflect === 0 ? 0 : negOnLeft ? -1 : 1;
    const sway = bendDir * 26 + Math.sin(this.elapsed * 18) * 2.0;
    const g = ctx.createRadialGradient(cx + sway * 0.45, cy - 64, 4, cx + sway * 0.45, cy - 64, 42);
    g.addColorStop(0, 'rgba(255, 240, 150, 0.92)');
    g.addColorStop(1, 'rgba(255, 140, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx + sway * 0.45, cy - 64, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 47);
    ctx.quadraticCurveTo(cx - 6 + sway * 0.4, cy - 72, cx + sway, cy - 84);
    ctx.quadraticCurveTo(cx + 8 + sway * 0.4, cy - 68, cx + 8, cy - 47);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 48);
    ctx.quadraticCurveTo(cx + sway * 0.3, cy - 62, cx + sway * 0.68, cy - 71);
    ctx.quadraticCurveTo(cx + 4 + sway * 0.3, cy - 60, cx + 4, cy - 48);
    ctx.closePath();
    ctx.fill();

    // 5. Crystal-clear callout right above the two-probe flame test!
    const isLive = this.view!.power.isOn;
    const callout = !isLive
      ? this.view!.power.polarityVerified
        ? 'Power OFF — Polarity Verified ✓ (Ready to Wire)'
        : 'Power is OFF — Press ⚡ POWER ON to bend flame!'
      : deflect === 0
      ? 'Low Voltage (No Deflection)'
      : negOnLeft
      ? '← LIVE: Flame bends TOWARD (−) · AWAY from (+)'
      : 'LIVE: Flame bends AWAY from (+) · TOWARD (−) →';
    const badgeCol = !isLive
      ? this.view!.power.polarityVerified
        ? '#22c55e'
        : '#ffde32'
      : deflect === 0
      ? '#ffde32'
      : '#00d1ff';
    this._drawPillLabel(ctx, callout, cx, cy - 106, badgeCol);
    ctx.restore();
  }

  private _drawLaserRefraction(ctx: CanvasRenderingContext2D) {
    const a = this._getRigPos('vesselA');
    const n = this.view!.measurement.refractionResult?.indexN ?? 1.333;
    const bend = (n - 1.333) * 420;
    ctx.save();
    ctx.globalAlpha = this.anim.laserAnim;
    ctx.strokeStyle = '#10f5c4';
    ctx.shadowColor = '#10f5c4';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x - 140, a.y - 130);
    ctx.lineTo(a.x - 12, a.y - 54);
    ctx.lineTo(a.x + 110, a.y + 12 + bend);
    ctx.stroke();
    ctx.restore();
  }

  private _drawCableCurve(
    ctx: CanvasRenderingContext2D,
    a: { x: number; y: number },
    b: { x: number; y: number },
    colorKey: WireColor,
    sag: number,
    glow: boolean
  ) {
    const pal = WIRE_PALETTE[colorKey] || WIRE_PALETTE.black;
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5 + sag;

    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + 8);
    ctx.quadraticCurveTo(mx, my + 12, b.x, b.y + 8);
    ctx.stroke();

    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 7.5;
    if (glow) {
      ctx.shadowColor = '#ffde32';
      ctx.shadowBlur = 14;
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = pal.hi;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - 1.5);
    ctx.quadraticCurveTo(mx, my - 1.5, b.x, b.y - 1.5);
    ctx.stroke();

    ctx.globalAlpha = 1;
    for (const pt of [a, b]) {
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(pt.x - 8, pt.y - 5, 16, 10, 3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private _drawWires(ctx: CanvasRenderingContext2D, socks: Partial<Record<SocketId, { x: number; y: number }>>) {
    this.view!.wires.forEach((w, idx) => {
      const a = socks[w.from];
      const b = socks[w.to];
      if (!a || !b) return;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const sag = Math.min(125, 38 + dist * 0.18) + (idx % 2) * 18;
      this._drawCableCurve(ctx, a, b, w.color, sag, this.hoveredWireId === w.id);

      if (this.hoveredWireId === w.id) {
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5 + sag * 0.5;
        ctx.save();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(midX, midY, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('×', midX, midY + 1);
        ctx.restore();
      }
    });

    // Animated Faraday Foil-Cup 1 µF measurement test lead (shows beginners how the multimeter hooks up in 2-vessel mode!)
    const cup = this.view!.measurement.coulombTestResult;
    if (this.view!.measurement.meterMode === 'faraday_cup' && cup && socks.meter_in) {
      const foilKey: SocketId = cup.target === 'B' ? 'foil_b' : 'foil_a';
      const vFallback = this._getRigPos(cup.target === 'B' ? 'vesselB' : 'vesselA');
      const fromPt = socks[foilKey] || { x: vFallback.x, y: vFallback.y + 18 };
      const toPt = socks.meter_in;
      const midX = (fromPt.x + toPt.x) * 0.5 - 24;
      const midY = (fromPt.y + toPt.y) * 0.5 + 22;
      const leadCol = cup.polarity === 'negative' ? '#10f5c4' : cup.polarity === 'positive' ? '#ff4d6d' : '#ffde32';
      ctx.save();
      ctx.strokeStyle = leadCol;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -this.elapsed * 28;
      ctx.shadowColor = leadCol;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(fromPt.x, fromPt.y);
      ctx.quadraticCurveTo(midX, midY, toPt.x, toPt.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      this._drawPillLabel(ctx, `1µF Foil-Cup → V-${cup.target}`, midX - 28, midY + 18, leadCol);
    }

    const activeFrom = this.wireFrom || this.wireClickSource;
    if (activeFrom && socks[activeFrom]) {
      const a = socks[activeFrom]!;
      const b = this.wireSnap && socks[this.wireSnap] ? socks[this.wireSnap]! : this.mouse;
      this._drawCableCurve(ctx, a, b, SOCKET_META[activeFrom].defaultWire, 42, Boolean(this.wireSnap));
    }
  }

  private _drawSockets(ctx: CanvasRenderingContext2D, socks: Partial<Record<SocketId, { x: number; y: number }>>) {
    const gw = this.guidedStep?.guideWire;
    for (const [id, pt] of Object.entries(socks) as Array<[SocketId, { x: number; y: number }]>) {
      const meta = SOCKET_META[id];
      const isSnap = this.wireSnap === id;
      const isFrom = this.wireFrom === id || this.wireClickSource === id;
      const isHov = this.hoveredSocket === id;
      const isGuided = Boolean(gw && (gw.from === id || gw.to === id));

      const pulse = isSnap || isGuided || isFrom ? 1 + Math.sin(this.elapsed * 8) * 0.12 : 1;
      const isShort = meta.short.length <= 2;

      ctx.save();
      ctx.font = '800 11px Inter, system-ui, sans-serif';
      const tw = ctx.measureText(meta.short).width;
      const ph = (isSnap || isHov ? 30 : 26) * pulse;
      const pw = isShort ? ph : Math.max(ph, tw + 16) * pulse;

      ctx.strokeStyle = isSnap || isGuided ? '#ffde32' : meta.color;
      ctx.lineWidth = isSnap || isGuided ? 3.2 : 2.4;
      ctx.shadowColor = isSnap || isGuided ? '#ffde32' : meta.color;
      ctx.shadowBlur = isSnap || isGuided ? 16 : 9;
      ctx.beginPath();
      ctx.roundRect(pt.x - pw * 0.5, pt.y - ph * 0.5, pw, ph, ph * 0.5);
      ctx.fillStyle = 'rgba(8, 14, 28, 0.94)';
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = isSnap || isGuided ? '#ffde32' : meta.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.short, pt.x, pt.y + 0.5);
      ctx.restore();
    }
  }

  private _drawWizardParticles(ctx: CanvasRenderingContext2D) {
    const v = this.view!;
    if (!v.environment.wizardVision) return;
    const pA = this._getRigPos('vesselA');
    const pB = this._getRigPos('vesselB');
    const activeA = v.vesselA.type !== null && (v.power.isOn || Math.abs(v.vesselA.netChargeNc) > 0.5);
    const activeB = v.vesselB.type !== null && (v.power.isOn || Math.abs(v.vesselB.netChargeNc) > 0.5);

    ctx.save();
    for (const pt of this.particles) {
      pt.angle += 0.022 * pt.speed * (v.power.isOn ? 1.8 : 0.8);
      if (pt.zone === 'A' && activeA) {
        const x = pA.x + Math.cos(pt.angle) * pt.rad;
        const y = pA.y - 38 - this.anim.liftA * 92 + Math.sin(pt.angle * 1.3) * 40;
        ctx.fillStyle =
          v.vesselA.netChargeNc > 1
            ? 'rgba(255,59,92,0.85)'
            : v.vesselA.ionSpecies === 'HCOO-'
            ? 'rgba(16,245,196,0.85)'
            : 'rgba(0,209,255,0.85)';
        ctx.beginPath();
        ctx.arc(x, y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.zone === 'B' && activeB) {
        const x = pB.x + Math.cos(-pt.angle) * pt.rad;
        const y = pB.y - 38 + Math.sin(pt.angle * 1.3) * 40;
        ctx.fillStyle =
          v.vesselB.netChargeNc < -1
            ? v.vesselB.ionSpecies === 'HCOO-'
              ? 'rgba(16,245,196,0.85)'
              : 'rgba(0,209,255,0.85)'
            : 'rgba(255,59,92,0.82)';
        ctx.beginPath();
        ctx.arc(x, y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private _drawBackwashAndStatusEffects(
    ctx: CanvasRenderingContext2D,
    socks: Partial<Record<SocketId, { x: number; y: number }>>
  ) {
    const v = this.view!;
    const p = this._getRigPos('power');
    const a = this._getRigPos('vesselA');
    const b = this._getRigPos('vesselB');

    // Active 2 MΩ Zapper Backwash Drain (when power is OFF while HV electrodes are still dipped!)
    const activeBleed =
      !v.power.isOn &&
      v.power.type !== null &&
      v.power.type !== 'battery_9v' &&
      !v.power.blockingDiode &&
      v.circuit.hyperReady &&
      Math.abs(v.vesselA.netChargeNc) > 1.5;

    if (activeBleed || this.anim.backwashFlash > 0.03) {
      const intensity = activeBleed ? 0.95 : Math.min(1, this.anim.backwashFlash * 1.4);
      ctx.save();
      ctx.globalAlpha = intensity;

      // Murky red-amber neutralizing swirl in Vessel A & Vessel B as charge bleeds out!
      for (const pos of [a, ...(v.vesselB.type ? [b] : [])]) {
        const g = ctx.createRadialGradient(pos.x, pos.y - 24, 6, pos.x, pos.y - 24, 64);
        g.addColorStop(0, 'rgba(255, 77, 109, 0.46)');
        g.addColorStop(0.55, 'rgba(245, 158, 11, 0.28)');
        g.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y - 24, 58, 46, 0, 0, Math.PI * 2);
        ctx.fill();

        // Swirling backwash rings rising UP out of the water toward the electrode!
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2.4;
        for (let r = 0; r < 3; r++) {
          const phase = (this.elapsed * 1.8 + r * 0.33) % 1;
          const ry = pos.y + 8 - phase * 115;
          ctx.globalAlpha = intensity * (1 - phase) * 0.9;
          ctx.beginPath();
          ctx.ellipse(pos.x, ry, 28 * (1 - phase * 0.45), 7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Reverse-draining red/amber charge orbs rushing BACK from Elec A & Elec B into the Zapper 2 MΩ bleeder!
      ctx.globalAlpha = intensity;
      const drainPaths: Array<[{ x: number; y: number }, { x: number; y: number }]> = [];
      if (socks.elec_a && socks.pwr_neg) drainPaths.push([socks.elec_a, socks.pwr_neg]);
      if (socks.elec_b && socks.pwr_pos) drainPaths.push([socks.elec_b, socks.pwr_pos]);
      for (const [fromPt, toPt] of drainPaths) {
        const mx = (fromPt.x + toPt.x) * 0.5;
        const my = (fromPt.y + toPt.y) * 0.5 + 32;
        for (let k = 0; k < 5; k++) {
          const t = (this.elapsed * 0.95 + k / 5) % 1;
          const omt = 1 - t;
          const ox = omt * omt * fromPt.x + 2 * omt * t * mx + t * t * toPt.x;
          const oy = omt * omt * fromPt.y + 2 * omt * t * my + t * t * toPt.y;
          ctx.fillStyle = k % 2 === 0 ? '#ff3b5c' : '#fbbf24';
          ctx.shadowColor = '#ff3b5c';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(ox, oy, 5.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Bold floating warning pill across top-center of the bench
      this._drawPillLabel(
        ctx,
        '⚠ 2 MΩ BACKWASH! Charge draining & neutralizing — withdraw electrodes BEFORE Power OFF!',
        (p.x + (v.vesselB.type ? b.x : a.x)) * 0.5 + 40,
        Math.min(a.y, p.y) - 210,
        '#ff3b5c'
      );
    }

    // Crisp green confirmation pills when electrodes are withdrawn SAFELY (gloves ON or 9V!)
    if (this.anim.safeWithdrawA > 0.04) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.anim.safeWithdrawA * 1.6);
      this._drawPillLabel(ctx, '✓ Elec A Clear — Charge Locked In!', a.x, a.y - 185, '#22c55e');
      ctx.restore();
    }
    if (this.anim.safeWithdrawB > 0.04 && v.vesselB.type) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.anim.safeWithdrawB * 1.6);
      this._drawPillLabel(ctx, '✓ Elec B Clear — Safe!', b.x, b.y - 185, '#22c55e');
      ctx.restore();
    }

    // Unmistakable HV Shock Banner when user touches live HV electrode bare-handed
    if (this.anim.shockBanner > 0.04) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.anim.shockBanner * 1.5);
      this._drawPillLabel(
        ctx,
        '⚡ HV SHOCK! Put ON 🧤 Gloves (top bar) before touching live HV electrodes!',
        a.x + 80,
        a.y - 218,
        '#ff3b5c'
      );
      ctx.restore();
    }
  }

  private _drawArcLightning(ctx: CanvasRenderingContext2D) {
    if (this.anim.arcFlash <= 0.02) return;
    const p = this._getRigPos('power');
    const a = this._getRigPos('vesselA');
    const isShock = this.anim.shockBanner > 0.1;
    ctx.save();
    ctx.globalAlpha = this.anim.arcFlash;
    ctx.strokeStyle = isShock ? '#ff6b6b' : '#7df9ff';
    ctx.shadowColor = isShock ? '#ff3b5c' : '#00d1ff';
    ctx.shadowBlur = 22;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 50);
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const x = p.x + (a.x - p.x) * t + (Math.random() - 0.5) * 34;
      const y = p.y - 50 + (a.y - p.y) * t - Math.sin(t * Math.PI) * 70 + (Math.random() - 0.5) * 34;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(a.x, a.y - 40);
    ctx.stroke();
    ctx.restore();
  }

  private _drawGuidedOverlays(ctx: CanvasRenderingContext2D, socks: Partial<Record<SocketId, { x: number; y: number }>>) {
    const step = this.guidedStep;
    if (!step || step.complete || step.isSandbox) return;

    if (step.guideWire && socks[step.guideWire.from] && socks[step.guideWire.to]) {
      const a = socks[step.guideWire.from]!;
      const b = socks[step.guideWire.to]!;
      const mx = (a.x + b.x) * 0.5;
      const my = Math.min(a.y, b.y) - 90;
      const col = step.guideWire.color === 'red' ? '#ff4d6d' : step.guideWire.color === 'green' ? '#4ade80' : '#00d1ff';

      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ffde32';
      ctx.shadowColor = '#ffde32';
      ctx.shadowBlur = 12;
      for (let i = 0; i < 6; i++) {
        const t = (i / 6 + this.elapsed * 0.42) % 1;
        const omt = 1 - t;
        const bx = omt * omt * a.x + 2 * omt * t * mx + t * t * b.x;
        const by = omt * omt * a.y + 2 * omt * t * my + t * t * b.y;
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    let targetPt: { x: number; y: number } | null = null;
    if (step.targetObject === 'power' || step.targetZone === 'power') {
      const p = this._getRigPos('power');
      targetPt = { x: p.x, y: p.y - 132 };
    } else if (step.targetObject === 'vesselA' || step.targetZone === 'vesselA') {
      const a = this._getRigPos('vesselA');
      targetPt = { x: a.x, y: a.y - 170 - this.anim.liftA * 92 };
    } else if (step.targetObject === 'vesselB') {
      const b = this._getRigPos('vesselB');
      targetPt = { x: b.x, y: b.y - 170 };
    } else if (step.targetObject === 'elec_a' && socks.elec_a) {
      targetPt = { x: socks.elec_a.x, y: socks.elec_a.y - 40 };
    } else if (step.targetObject === 'elec_b' && socks.elec_b) {
      targetPt = { x: socks.elec_b.x, y: socks.elec_b.y - 40 };
    } else if (step.targetObject === 'preserve') {
      const pr = this._getRigPos('preserve');
      targetPt = { x: pr.x, y: pr.y - 150 };
    } else if (step.targetObject === 'ground') {
      const g = this._getRigPos('ground');
      targetPt = { x: g.x, y: g.y - 135 };
    }

    if (targetPt) {
      const ay = targetPt.y + Math.sin(this.elapsed * 5.5) * 8;
      const ax = targetPt.x;
      ctx.save();
      ctx.fillStyle = '#ffde32';
      ctx.shadowColor = '#ffde32';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(ax, ay + 16);
      ctx.lineTo(ax - 15, ay - 6);
      ctx.lineTo(ax - 6, ay - 6);
      ctx.lineTo(ax - 6, ay - 26);
      ctx.lineTo(ax + 6, ay - 26);
      ctx.lineTo(ax + 6, ay - 6);
      ctx.lineTo(ax + 15, ay - 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  public getStats() {
    return { drawCalls: 1, spritesLoaded: this.spritesReady, totalSprites: Object.keys(SPRITE_FILES).length };
  }
}
