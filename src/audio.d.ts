export class LabAudio {
  sfxMuted: boolean;
  musicEnabled: boolean;
  musicMode: 'handpan' | 'hang' | 'bowls' | 'off';
  ensure(): AudioContext | null;
  setMusicEnabled(enabled: boolean): void;
  setMusicMode(mode: 'handpan' | 'hang' | 'bowls' | 'off'): void;
  cycleMusicMode(): { mode: 'handpan' | 'hang' | 'bowls' | 'off'; label: string; enabled: boolean };
  setSfxMuted(muted: boolean): void;
  updateHvHum(isOn: boolean, volts: number): void;
  setChargeEnergy(level: number): void;
  playPickup(): void;
  playPlaceWood(): void;
  playClipSnap(): void;
  playGlassClink(): void;
  playWaterPour(fizzy?: boolean): void;
  playLiftChime(isPositive?: boolean): void;
  playMeterBeep(): void;
  playCorkPop(): void;
  playBurialThud(): void;
  playArcZap(): void;
  playBackwashDrain(): void;
}
