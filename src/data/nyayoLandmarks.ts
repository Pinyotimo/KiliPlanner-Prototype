/**
 * Named places on the Nyayo Estate map.
 *
 * Only what is actually mapped is listed here. The gates come from the
 * estate wall in OpenStreetMap (see nyayoEstateBoundary.ts for the source
 * and licence). Earlier drafts of this file carried hand-drawn "zones" and
 * a "Gate C" that no open dataset confirms; they were removed rather than
 * shown to residents as fact. Add a landmark only with a source for it.
 */
import {
  NYAYO_GATES as MAPPED_GATES,
  type MappedGate,
} from "./nyayoEstateBoundary";

export interface EstateGate extends MappedGate {
  description: string;
}

export const NYAYO_GATES: EstateGate[] = MAPPED_GATES.map((gate) => ({
  ...gate,
  description: `Gate on the estate wall, mapped in OpenStreetMap (node ${gate.osmNode}).`,
}));

/** Distance in metres between two [lat, lng] points. */
export function metresBetween(
  a: [number, number],
  b: [number, number],
): number {
  const R = 6371008.8;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * The mapped gate closest to a point, and how far it is.
 *
 * Used to group reports for crews ("which gate do we go in by?") - a
 * grouping anyone can check on the map, unlike invented zones.
 */
export function nearestGate(
  lat: number,
  lng: number,
): { gate: EstateGate; metres: number } {
  let best = NYAYO_GATES[0];
  let bestDistance = Infinity;
  for (const gate of NYAYO_GATES) {
    const distance = metresBetween([lat, lng], gate.position);
    if (distance < bestDistance) {
      best = gate;
      bestDistance = distance;
    }
  }
  return { gate: best, metres: bestDistance };
}
