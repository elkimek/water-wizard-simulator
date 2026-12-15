/**
 * Real Studio Acoustic Music Player (Handpan, Live Hang & Crystal Sound Bath) + Tactile Lab SFX.
 * Streams genuine Creative Commons studio MP3 recordings from ./audio/ with smooth crossfades.
 */

const MUSIC_TRACKS = {
  handpan: {
    src: './audio/handpan_sirenity.m4a',
    label: '🥁 Handpan',
    title: 'Sirenity (Acoustic Hang & Halo) — Aaron Ximm',
    targetVol: 0.44,
  },
  hang: {
    src: './audio/handpan_idle.m4a',
    label: '🪘 Hang Solo',
    title: 'Idle Hands (Acoustic Handpan) — Aaron Ximm',
    targetVol: 0.44,
  },
  bowls: {
    src: './audio/sound_bath.m4a',
    label: '🪷 Sound Bath',
    title: 'Studio Sound Bath — Gordon Rosenberg',
    targetVol: 0.44,
  },
};

export class LabAudio {
  constructor() {
    this.ctx = null;
    this.sfxMuted = false;
    this.musicMode = 'handpan'; // 'handpan' | 'hang' | 'bowls' | 'off'
    this.musicEnabled = true;
    this.players = {};
    this.fadeTimers = {};
    this.userUnlocked = false;
    this.humOsc = null;
    this.humSubOsc = null;
    this.humGain = null;
    this.chargeEnergy = 0;
  }

  ensure() {
    this.userUnlocked = true;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this._initContinuousHum();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.musicEnabled && this.musicMode !== 'off') {
      this._ensurePlaying(this.musicMode);
    }
    return this.ctx;
  }

  _getPlayer(mode) {
    const spec = MUSIC_TRACKS[mode];
    if (!spec) return null;
    if (!this.players[mode]) {
      const el = new Audio(spec.src);
      el.loop = true;
      el.preload = 'none';
      el.volume = 0;
      this.players[mode] = el;
    }
    return this.players[mode];
  }

  _fadePlayer(mode, targetVol, durationMs = 900, pauseAtZero = false) {
    const el = this.players[mode];
    if (!el) return;
    if (this.fadeTimers[mode]) {
      window.clearInterval(this.fadeTimers[mode]);
      delete this.fadeTimers[mode];
    }
    const startVol = el.volume;
    const steps = Math.max(1, Math.round(durationMs / 40));
    let cur = 0;
    this.fadeTimers[mode] = window.setInterval(() => {
      cur += 1;
      const t = Math.min(1, cur / steps);
      el.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
      if (t >= 1) {
        window.clearInterval(this.fadeTimers[mode]);
        delete this.fadeTimers[mode];
        if (pauseAtZero && targetVol <= 0.001) {
          el.pause();
        }
      }
    }, 40);
  }

  _ensurePlaying(mode) {
    const spec = MUSIC_TRACKS[mode];
    if (!spec) return;
    const el = this._getPlayer(mode);
    if (!el) return;
    if (el.paused) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Browser blocked autoplay until next user gesture
        });
      }
    }
    this._fadePlayer(mode, spec.targetVol, 1100, false);
  }

  _initContinuousHum() {
    const now = this.ctx.currentTime;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.setValueAtTime(0.0001, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(210, now);
    filter.Q.setValueAtTime(3.2, now);

    this.humOsc = this.ctx.createOscillator();
    this.humOsc.type = 'sawtooth';
    this.humOsc.frequency.setValueAtTime(120, now);

    this.humSubOsc = this.ctx.createOscillator();
    this.humSubOsc.type = 'triangle';
    this.humSubOsc.frequency.setValueAtTime(60, now);

    this.humOsc.connect(filter);
    this.humSubOsc.connect(filter);
    filter.connect(this.humGain);
    this.humGain.connect(this.ctx.destination);

    this.humOsc.start(now);
    this.humSubOsc.start(now);
  }

  setMusicMode(mode) {
    const prevMode = this.musicMode;
    this.musicMode = mode;
    this.musicEnabled = mode !== 'off';

    // Fade out any other playing tracks smoothly
    for (const k of Object.keys(this.players)) {
      if (k !== mode) {
        this._fadePlayer(k, 0, 650, true);
      }
    }

    if (mode !== 'off' && (this.userUnlocked || prevMode !== mode)) {
      this._ensurePlaying(mode);
    }
  }

  cycleMusicMode() {
    const order = ['handpan', 'hang', 'bowls', 'off'];
    const next = order[(order.indexOf(this.musicMode) + 1) % order.length];
    this.setMusicMode(next);
    const label = next === 'off' ? '🎵 Off' : MUSIC_TRACKS[next].label;
    return { mode: next, label, enabled: next !== 'off' };
  }

  setMusicEnabled(enabled) {
    this.setMusicMode(enabled ? (this.musicMode === 'off' ? 'handpan' : this.musicMode) : 'off');
  }

  setSfxMuted(m) {
    this.sfxMuted = m;
    if (this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
    }
  }

  setChargeEnergy(e) {
    this.chargeEnergy = Math.max(0, Math.min(1, e));
  }

  updateHvHum(isOn, volts) {
    if (!this.ctx || !this.humGain || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    if (!isOn || volts < 100) {
      this.humGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }
    const intensity = volts >= 12000 ? 0.05 : 0.022;
    const freq = volts >= 20000 ? 220 : volts >= 12000 ? 175 : 120;
    this.humOsc.frequency.setTargetAtTime(freq, now, 0.1);
    this.humSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.1);
    this.humGain.gain.setTargetAtTime(intensity, now, 0.08);
  }

  _sfxCtx() {
    if (this.sfxMuted) return null;
    return this.ensure();
  }

  playPickup() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.05);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playPlaceWood() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.07);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playClipSnap() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1700, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.045);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playGlassClink() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [1880, 2840].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(i === 0 ? 0.08 : 0.04, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    });
  }

  playWaterPour(fizzy = false) {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.48);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(fizzy ? 2600 : 880, now);
    filter.frequency.exponentialRampToValueAtTime(fizzy ? 4400 : 1500, now + 0.42);
    filter.Q.setValueAtTime(2.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  playArcZap() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const burst = i % 90 < 40 ? 1 : 0.2;
      data[i] = (Math.random() * 2 - 1) * burst * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1100, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  playLiftChime(positive = false) {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = positive ? [264, 198] : [528, 660, 792, 1056];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = positive ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      g.gain.setValueAtTime(0.075, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.06 + 0.34);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.36);
    });
  }

  playCorkPop() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playMeterBeep() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1046, now);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playBurialThud() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playBackwashDrain() {
    const ctx = this._sfxCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.52);
    osc2.frequency.setValueAtTime(220, now);
    osc2.frequency.exponentialRampToValueAtTime(55, now + 0.52);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(g);
    osc2.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.6);
    osc2.stop(now + 0.6);
  }
}
