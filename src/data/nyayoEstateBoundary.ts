/**
 * Nyayo Estate (NSSF Nyayo Embakasi), Embakasi, Nairobi.
 *
 * GENERATED FILE - do not edit the coordinates by hand.
 *
 * Source: OpenStreetMap relation 19221296 "NSSF Nyayo Embakasi"
 * (landuse=residential multipolygon), assembled from its six member ways:
 * the estate perimeter walls (1308477339, 1308477340, 1392950650,
 * 1392950654) and the Gate B (1308561343) and Gate D (1308561574) ways.
 * Retrieved 2026-12-27 from the OpenStreetMap API.
 *
 * Licence: (c) OpenStreetMap contributors, Open Database License (ODbL) 1.0.
 * https://www.openstreetmap.org/copyright - the attribution must stay
 * visible wherever this boundary is drawn.
 *
 * The outline follows the estate's mapped perimeter wall. It is the best
 * open boundary available, not a surveyed or gazetted one.
 *
 * The same ring is used by the server (sql/migrations/20261228_nyayo_launch.sql
 * and supabase/functions/submit-report) so the browser and the database
 * agree on what "inside the estate" means.
 */
import type { Feature, Polygon } from "geojson";

export type NyayoEstateBoundaryFeature = Feature<Polygon>;

export const NYAYO_BOUNDARY_SOURCE = {
  name: "OpenStreetMap relation 19221296 (NSSF Nyayo Embakasi)",
  url: "https://www.openstreetmap.org/relation/19221296",
  licence: "ODbL 1.0",
  licenceUrl: "https://www.openstreetmap.org/copyright",
  attribution:
    'Estate boundary &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)',
  retrieved: "2026-12-27",
} as const;

/** Area-weighted centre of the boundary, [lat, lng] for Leaflet. */
export const NYAYO_CENTER: [number, number] = [-1.307723, 36.907859];
export const NYAYO_DEFAULT_ZOOM = 16;

/** The boundary's own extent, [[south, west], [north, east]]. */
export const NYAYO_EXTENT: [[number, number], [number, number]] = [
  [-1.3153259, 36.9027510],
  [-1.3011118, 36.9132053],
];

/** Measured from the polygon: square metres and metres. */
export const NYAYO_AREA_M2 = 779347;
export const NYAYO_PERIMETER_M = 4666;

export const nyayoEstateBoundary: NyayoEstateBoundaryFeature = {
  type: "Feature",
  properties: {
    name: "Nyayo Estate",
    osm_name: "NSSF Nyayo Embakasi",
    county: "Nairobi",
    area: "Embakasi",
    source: "OpenStreetMap relation 19221296",
  },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [36.9093723, -1.3082710],
        [36.9093824, -1.3082698],
        [36.9094756, -1.3082320],
        [36.9095755, -1.3083792],
        [36.9115575, -1.3074111],
        [36.9116367, -1.3073205],
        [36.9116821, -1.3072413],
        [36.9112432, -1.3036254],
        [36.9122115, -1.3029772],
        [36.9132053, -1.3027536],
        [36.9128033, -1.3016383],
        [36.9128741, -1.3015789],
        [36.9126957, -1.3011118],
        [36.9109317, -1.3020035],
        [36.9097001, -1.3026121],
        [36.9087176, -1.3031018],
        [36.9072113, -1.3038264],
        [36.9061298, -1.3043812],
        [36.9050284, -1.3048992],
        [36.9044281, -1.3052304],
        [36.9036325, -1.3056323],
        [36.9027510, -1.3060305],
        [36.9037019, -1.3076170],
        [36.9038185, -1.3078116],
        [36.9038513, -1.3077922],
        [36.9038623, -1.3078103],
        [36.9038985, -1.3078620],
        [36.9039150, -1.3078865],
        [36.9034757, -1.3081580],
        [36.9045398, -1.3098341],
        [36.9053398, -1.3111185],
        [36.9063286, -1.3127215],
        [36.9078995, -1.3153259],
        [36.9102542, -1.3138335],
        [36.9098346, -1.3131539],
        [36.9099810, -1.3129035],
        [36.9095965, -1.3126755],
        [36.9095517, -1.3126434],
        [36.9091484, -1.3123996],
        [36.9091061, -1.3123605],
        [36.9089792, -1.3121297],
        [36.9088923, -1.3120470],
        [36.9088817, -1.3119769],
        [36.9086995, -1.3116289],
        [36.9090475, -1.3106535],
        [36.9090768, -1.3102080],
        [36.9090105, -1.3101645],
        [36.9090898, -1.3100877],
        [36.9091191, -1.3097138],
        [36.9091508, -1.3087135],
        [36.9091851, -1.3086342],
        [36.9093718, -1.3085055],
        [36.9093966, -1.3084276],
        [36.9093483, -1.3083231],
        [36.9093330, -1.3082926],
        [36.9093723, -1.3082710],
      ],
    ],
  },
};

export interface MappedGate {
  id: string;
  name: string;
  osmNode: number;
  /** [lat, lng] */
  position: [number, number];
}

/** Gates tagged barrier=gate on the estate wall in OpenStreetMap. */
export const NYAYO_GATES: MappedGate[] = [
  { id: "gate-a", name: "Gate A", osmNode: 8130391370, position: [-1.3120470, 36.9088923] },
  { id: "gate-b", name: "Gate B", osmNode: 6349400867, position: [-1.3078103, 36.9038623] },
  { id: "gate-d", name: "Gate D", osmNode: 11266135513, position: [-1.3082698, 36.9093824] },
];
