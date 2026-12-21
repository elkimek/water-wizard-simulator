export {
  ENGINE_META as meta,
  PROTOCOLS,
  POWER_SPECS,
  VESSEL_SPECS,
  ELECTRODE_SPECS,
  WATER_SPECS,
  VALID_SOCKETS,
} from './catalog.ts';
export { analyzeCircuit, hasWireBetween, findConnectedSet } from './circuit.ts';
export {
  setup,
  validateAction,
  applyAction,
  isGameOver,
  viewFor,
  summarize,
  getEffectiveVoltage,
  getUcPerLiter,
} from './physics.ts';
export { getGuidedStep, referenceRoute } from './lessons.ts';
export { getCachedPoissonMetrics, solveAxisymmetricPoisson } from './poissonSolver.ts';
export type * from './types.ts';
