import type { CircuitAnalysis, SocketId, WireEdge, WorldState } from './types.ts';

export function hasWireBetween(wires: WireEdge[], a: SocketId, b: SocketId): boolean {
  return wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a));
}

export function findConnectedSet(wires: WireEdge[], start: SocketId): Set<SocketId> {
  const visited = new Set<SocketId>([start]);
  const queue: SocketId[] = [start];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const w of wires) {
      if (w.from === cur && !visited.has(w.to)) {
        visited.add(w.to);
        queue.push(w.to);
      } else if (w.to === cur && !visited.has(w.from)) {
        visited.add(w.from);
        queue.push(w.from);
      }
    }
  }
  return visited;
}

/**
 * Pure deterministic circuit topology solver.
 * Automatically detects direct shorts, inverted polarity, 1-vessel Classic Lift,
 * and 2-vessel cross-wired Hypercharging without requiring a manual mode toggle.
 */
export function analyzeCircuit(state: WorldState): CircuitAnalysis {
  const wires = state.wires;
  const negNet = findConnectedSet(wires, 'pwr_neg');
  const posNet = findConnectedSet(wires, 'pwr_pos');

  const directShort = negNet.has('pwr_pos');

  const elecAPol: -1 | 0 | 1 = negNet.has('elec_a') ? -1 : posNet.has('elec_a') ? 1 : 0;
  const foilAPol: -1 | 0 | 1 = negNet.has('foil_a') ? -1 : posNet.has('foil_a') ? 1 : 0;
  const elecBPol: -1 | 0 | 1 = negNet.has('elec_b') ? -1 : posNet.has('elec_b') ? 1 : 0;
  const foilBPol: -1 | 0 | 1 = negNet.has('foil_b') ? -1 : posNet.has('foil_b') ? 1 : 0;

  const foilAGrounded =
    hasWireBetween(wires, 'foil_a', 'ground') ||
    (hasWireBetween(wires, 'foil_a', 'meter_in') && hasWireBetween(wires, 'meter_in', 'ground'));

  const meterInSeries =
    hasWireBetween(wires, 'foil_a', 'meter_in') && hasWireBetween(wires, 'meter_in', 'ground');

  const directGroundLoop =
    (hasWireBetween(wires, 'foil_a', 'ground') || hasWireBetween(wires, 'foil_b', 'ground')) &&
    !meterInSeries &&
    state.vesselB.type !== null;

  const hyperReady =
    state.vesselA.type !== null &&
    state.vesselA.foilWrapped &&
    state.vesselA.waterType !== null &&
    state.vesselA.electrode !== null &&
    state.vesselA.electrodeDipped &&
    state.vesselB.type !== null &&
    state.vesselB.foilWrapped &&
    state.vesselB.waterType !== null &&
    state.vesselB.electrode !== null &&
    state.vesselB.electrodeDipped &&
    elecAPol !== 0 &&
    foilAPol === -elecAPol &&
    elecBPol === -elecAPol &&
    foilBPol === elecAPol &&
    !directShort;

  const classicReady =
    !hyperReady &&
    state.vesselA.type !== null &&
    state.vesselA.foilWrapped &&
    state.vesselA.waterType !== null &&
    state.vesselA.electrode !== null &&
    state.vesselA.electrodeDipped &&
    !state.vesselA.lifted &&
    elecAPol !== 0 &&
    foilAPol === -elecAPol &&
    !directShort;

  return {
    directShort,
    elecAPol,
    foilAPol,
    elecBPol,
    foilBPol,
    foilAGrounded,
    meterInSeries,
    directGroundLoop,
    classicReady,
    hyperReady,
    polarityInvertedOnA: elecAPol === 1 && foilAPol === -1,
  };
}
