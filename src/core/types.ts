export type ProtocolId =
  | 'classic_9v_bag'
  | 'new_9v_dual'
  | 'classic_zapper_glass'
  | 'hypercharge_zapper'
  | 'bdd_formate'
  | 'super_zapper'
  | 'sandbox';

export type ModeId = 'classic' | 'hypercharge';
export type PowerId = 'battery_9v' | 'zapper' | 'super_zapper';
export type VesselId = 'plastic_bag' | 'thin_beaker' | 'thick_glass';
export type WaterId =
  | 'distilled'
  | 'co2_distilled'
  | 'tap'
  | 'raw_milk'
  | 'pasteurized_milk'
  | 'orange_juice'
  | 'tea'
  | 'coffee';
export type ElectrodeId = 'spoon' | 'copper' | 'platinum' | 'bdd';
export type IonSpecies = 'neutral' | 'OH-' | 'HCOO-' | 'H+';
export type WireColor = 'black' | 'red' | 'green';

export type SocketId =
  | 'pwr_neg'
  | 'pwr_pos'
  | 'elec_a'
  | 'foil_a'
  | 'elec_b'
  | 'foil_b'
  | 'meter_in'
  | 'ground';

export type ItemKey = 'power' | 'vesselA' | 'vesselB' | 'meter' | 'ground' | 'preserve';
export type BenchToolId = 'meter' | 'ground' | 'preserve';

export interface ProtocolSpec {
  id: ProtocolId;
  name: string;
  shortName: string;
  subtitle: string;
  mode: ModeId;
  targetUcPerL: number;
  requireSpecies: IonSpecies | null;
  requireCwBurial: boolean;
  requirePolarityCheck: boolean;
  recommendedPower: PowerId;
  recommendedVessel: VesselId;
  recommendedElectrode: ElectrodeId;
  recommendedWater: WaterId;
  description: string;
}

export interface PowerSpec {
  id: PowerId;
  name: string;
  baseVoltage: number;
  overclockVoltage?: number;
  hasBleederResistor: boolean;
  shockDamage: number;
  ozoneRate: number;
  shoppePrice: number;
}

export interface VesselSpec {
  id: VesselId;
  name: string;
  capacitanceNf: number;
  breakdownVolts: number;
  purityFactor: number;
  thicknessMm: number;
}

export interface ElectrodeSpec {
  id: ElectrodeId;
  name: string;
  leachRate: number;
  supportsFormate: boolean;
  shoppePrice: number;
}

export interface WaterVisual {
  top: string;
  mid: string;
  bottom: string;
  meniscus: string;
  labelColor: string;
  opacity: number;
  pulp?: boolean;
  steam?: boolean;
  crema?: boolean;
}

export interface WaterSpec {
  id: WaterId;
  name: string;
  shortName: string;
  basePurity: number;
  hasCo2: boolean;
  hasFluorideRisk: boolean;
  isPotion: boolean;
  pH: number;
  /** Buffering / acid-neutralization threshold (µC/L) before free negative charge rises strongly */
  bufferUcL: number;
  /** Mineral/acid conductivity multiplier on non-noble electrode leaching (spoon/copper) */
  leachMultiplier: number;
  /** Steaming hot liquid condenses moisture onto bare glass rims (HV rim hazard!) */
  isHotSteam: boolean;
  note: string;
  visual: WaterVisual;
}

export interface VesselState {
  type: VesselId | null;
  foilWrapped: boolean;
  foilHeightPct: number; // 40..95% wrap height (65% safe dry rim; >=78% at 12kV+ or >=85% at 1.5kV+ risks rim flashover!)
  plasticInsulated: boolean;
  waterType: WaterId | null;
  volumeMl: number;
  electrode: ElectrodeId | null;
  electrodeDepth: 'shallow' | 'deep';
  electrodeDipped: boolean;
  lifted: boolean;
  boundChargeNc: number;
  foilResidualNc: number;
  netChargeNc: number;
  ionSpecies: IonSpecies;
  purity: number;
  electretMemory: number;
  isCounterVessel: boolean;
}

export interface WireEdge {
  id: string;
  color: WireColor;
  from: SocketId;
  to: SocketId;
}

export interface BenchPos {
  x: number;
  z: number;
}

export interface LogEntry {
  id: number;
  tick: number;
  level: 'info' | 'success' | 'warn' | 'danger';
  text: string;
}

export interface CircuitAnalysis {
  directShort: boolean;
  elecAPol: -1 | 0 | 1;
  foilAPol: -1 | 0 | 1;
  elecBPol: -1 | 0 | 1;
  foilBPol: -1 | 0 | 1;
  foilAGrounded: boolean;
  meterInSeries: boolean;
  directGroundLoop: boolean;
  classicReady: boolean;
  hyperReady: boolean;
  polarityInvertedOnA: boolean;
}

export interface SessionGrade {
  score: number;
  letter: string;
  metCharge: boolean;
  metSpecies: boolean;
  metPreservation: boolean;
  metCwDisposal: boolean;
  bwUcL: number;
  species: IonSpecies;
  purity: number;
  shelfLifeMonths: number;
  shocks: number;
  arcs: number;
  cwExposures: number;
  backwashEvents: number;
}

export interface WorldState {
  tick: number;
  phase: 'playing' | 'win' | 'loss';
  protocol: ProtocolId;
  mode: ModeId;
  timeScale: 1 | 10 | 60;
  environment: {
    humidity: 'dry' | 'humid';
    glovesOn: boolean;
    wizardVision: boolean;
  };
  power: {
    type: PowerId | null;
    batteryCount: number;
    overclock: boolean;
    isOn: boolean;
    polarityVerified: boolean;
    diodeChecked: boolean;
    blockingDiode: boolean;
    leadSpacing: 'wide' | 'tight';
  };
  vesselA: VesselState;
  vesselB: VesselState;
  benchTools: Record<BenchToolId, boolean>;
  wires: WireEdge[];
  wireSeq: number;
  positions: Record<ItemKey, BenchPos>;
  cyclesCompleted: number;
  chargeDurationSec: number;
  measurement: {
    meterMv: number;
    lastDischargeMv: number;
    meterMode: 'idle' | 'stray' | 'lift_pulse' | 'faraday_cup';
    coulombTestResult: {
      target: 'A' | 'B';
      voltageMv: number;
      chargeNc: number;
      chargeUcL: number;
      polarity: 'negative' | 'positive' | 'neutral';
      verdict: string;
    } | null;
    flameTestTarget: 'pwr_neg' | 'pwr_pos' | null;
    flameDeflection: -1 | 0 | 1;
    spinTestResult: { cwSmoothness: number; ccwResistance: number; verdict: string } | null;
    ojTestResult: { smoothness: number; verdict: string } | null;
    cabbageTestResult: { color: string; verdict: string } | null;
    refractionResult: { indexN: number; verdict: string } | null;
    lastTestVerdict: string | null;
  };
  preservation: {
    bwBottled: boolean;
    vinolokSealed: boolean;
    dropperFilled: boolean;
    sprayFilled: boolean;
    bwShelfLifeMonths: number;
    bwStoredChargeUcL: number;
    bwStoredSpecies: IonSpecies;
    cwBottled: boolean;
    cwSiliconeOil: boolean;
    cwTeflonSealed: boolean;
    cwBuried: boolean;
    cwStoredChargeUcL: number;
  };
  safety: {
    vitality: number;
    shocks: number;
    arcs: number;
    cwExposures: number;
    backwashEvents: number;
    ozoneLevel: number;
    lastEvent: 'shock' | 'arc' | 'cw_exposure' | 'backwash' | null;
    lastEventTick: number;
  };
  completedProtocols: ProtocolId[];
  grade: SessionGrade | null;
  logSeq: number;
  logs: LogEntry[];
}

export interface LabView {
  tick: number;
  phase: WorldState['phase'];
  protocol: ProtocolId;
  protocolInfo: ProtocolSpec;
  mode: ModeId;
  timeScale: WorldState['timeScale'];
  volts: number;
  bwUcL: number;
  cwUcL: number;
  circuit: CircuitAnalysis;
  environment: WorldState['environment'];
  power: WorldState['power'];
  vesselA: VesselState;
  vesselB: VesselState;
  benchTools: WorldState['benchTools'];
  wires: WireEdge[];
  positions: WorldState['positions'];
  cyclesCompleted: number;
  chargeDurationSec: number;
  measurement: WorldState['measurement'];
  preservation: WorldState['preservation'];
  safety: WorldState['safety'];
  grade: SessionGrade | null;
  completedProtocols: ProtocolId[];
  logs: LogEntry[];
}

export interface GuidedStep {
  isSandbox?: boolean;
  stepNum: number;
  totalSteps: number;
  title: string;
  instruction: string;
  why: string;
  shelfHighlight?: string;
  recommendedTab?: 'build' | 'operate' | 'tests' | 'preserve';
  targetZone?: ItemKey;
  targetObject?: ItemKey | SocketId;
  guideWire?: { from: SocketId; to: SocketId; color: WireColor };
  assistAction?: LabAction;
  openDiodeModal?: boolean;
  complete?: boolean;
  warnings?: string[];
}

export type LabAction =
  | { type: 'tick'; dt?: number }
  | { type: 'reset'; protocol?: ProtocolId }
  | { type: 'set_protocol'; protocol: ProtocolId }
  | { type: 'set_mode'; mode: ModeId }
  | { type: 'set_time_scale'; scale: 1 | 10 | 60 }
  | { type: 'toggle_humidity' }
  | { type: 'toggle_gloves' }
  | { type: 'toggle_wizard_vision' }
  | { type: 'toggle_lead_spacing' }
  | { type: 'toggle_blocking_diode' }
  | { type: 'set_power'; power: PowerId }
  | { type: 'set_battery_count'; count: number }
  | { type: 'toggle_overclock' }
  | { type: 'toggle_power'; on?: boolean }
  | { type: 'verify_diode_polarity'; side: 'stripe' | 'plain'; polarity: 'pos' | 'neg' }
  | { type: 'set_vessel'; target?: 'A' | 'B'; vessel: VesselId }
  | { type: 'place_tool'; tool: BenchToolId; placed?: boolean }
  | { type: 'remove_item'; item: ItemKey }
  | { type: 'move_item'; item: ItemKey; x: number; z: number }
  | { type: 'toggle_foil'; target?: 'A' | 'B' }
  | { type: 'set_foil_height'; target?: 'A' | 'B'; heightPct: number }
  | { type: 'toggle_insulation'; target?: 'A' | 'B' }
  | { type: 'fill_water'; target?: 'A' | 'B'; water: WaterId }
  | { type: 'empty_water'; target?: 'A' | 'B' }
  | { type: 'set_volume'; target?: 'A' | 'B'; volumeMl: number }
  | { type: 'set_electrode'; target?: 'A' | 'B'; electrode: ElectrodeId }
  | { type: 'remove_electrode'; target?: 'A' | 'B' }
  | { type: 'swap_electrodes' }
  | { type: 'set_electrode_depth'; target?: 'A' | 'B'; depth: 'shallow' | 'deep' }
  | { type: 'toggle_dip_electrode'; target?: 'A' | 'B'; safe?: boolean }
  | { type: 'load_snapshot'; snapshot: WorldState }
  | { type: 'connect_wire'; from: SocketId; to: SocketId; color?: WireColor }
  | { type: 'disconnect_wire'; wireId: string }
  | { type: 'clear_wires' }
  | { type: 'auto_wire_recommended' }
  | { type: 'lift_vessel' }
  | { type: 'lower_vessel' }
  | { type: 'ground_foil' }
  | { type: 'measure_charge_cup'; target?: 'A' | 'B' }
  | { type: 'run_flame_test'; target?: 'pwr_neg' | 'pwr_pos' }
  | { type: 'run_spin_test' }
  | { type: 'run_oj_test' }
  | { type: 'run_cabbage_test' }
  | { type: 'run_refraction_test' }
  | { type: 'bottle_bw' }
  | { type: 'seal_vinolok' }
  | { type: 'fill_dropper' }
  | { type: 'fill_spray' }
  | { type: 'bottle_cw' }
  | { type: 'add_silicone_oil' }
  | { type: 'seal_cw_teflon' }
  | { type: 'bury_cw' }
  | { type: 'finish_session' };
