import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { GeoJSON, Marker, Polygon, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import { DoorOpen, Maximize } from "lucide-react";
import {
  NYAYO_BOUNDARY_SOURCE,
  NYAYO_EXTENT,
  nyayoEstateBoundary,
} from "@/data/nyayoEstateBoundary";
import { NYAYO_GATES } from "@/data/nyayoLandmarks";

const ESTATE_RING: [number, number][] =
  nyayoEstateBoundary.geometry.coordinates[0].map(
    ([lng, lat]) => [lat, lng] as [number, number],
  );

/**
 * The estate outline, plus a soft shade over everything outside it, so the
 * covered area is obvious on every base map - including satellite, where a
 * thin line alone disappears into the rooftops.
 */
export function EstateBoundary({ dimOutside = true }: { dimOutside?: boolean }) {
  // A world-sized ring with the estate cut out of it.
  const mask = useMemo<[number, number][][]>(
    () => [
      [
        [-1.6, 36.5],
        [-1.6, 37.3],
        [-1.0, 37.3],
        [-1.0, 36.5],
      ],
      ESTATE_RING,
    ],
    [],
  );

  return (
    <>
      {dimOutside && (
        <Polygon
          positions={mask}
          interactive={false}
          pathOptions={{
            stroke: false,
            fillColor: "#0b1210",
            fillOpacity: 0.28,
          }}
        />
      )}
      <GeoJSON
        data={nyayoEstateBoundary}
        attribution={NYAYO_BOUNDARY_SOURCE.attribution}
        interactive={false}
        style={{
          color: "#16a34a",
          weight: 3,
          opacity: 0.95,
          fillColor: "#16a34a",
          fillOpacity: 0.06,
        }}
      />
    </>
  );
}

const gateIcon = (name: string) =>
  L.divIcon({
    className: "estate-gate-icon",
    html: `<span class="estate-gate-pill" aria-hidden="true"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.56v16.32a1 1 0 0 1-1.24.97L5 20V5.56a2 2 0 0 1 1.52-1.94l4-1A2 2 0 0 1 13 4.56Z"/></svg>${name}</span>`,
    iconSize: [70, 22],
    iconAnchor: [35, 11],
  });

/** Gates mapped on the estate wall in OpenStreetMap. */
export function EstateGates() {
  return (
    <>
      {NYAYO_GATES.map((gate) => (
        <Marker key={gate.id} position={gate.position} icon={gateIcon(gate.name)}>
          <Popup>
            <div className="min-w-[180px] space-y-1 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {gate.name}
              </p>
              <p className="leading-snug text-muted-foreground">{gate.description}</p>
              <p className="font-mono text-[10px] text-muted-foreground">
                {gate.position[0].toFixed(5)}, {gate.position[1].toFixed(5)}
              </p>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

/** Brings the whole estate back into view. */
export function FitEstateButton() {
  const map = useMap();
  return (
    <button
      type="button"
      onClick={() => map.fitBounds(NYAYO_EXTENT, { padding: [24, 24] })}
      className="leaflet-control map-chrome flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card/95 px-2.5 text-[11px] font-semibold text-foreground shadow-lifted backdrop-blur-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
      title="Show the whole estate"
    >
      <Maximize className="h-3.5 w-3.5" aria-hidden="true" />
      Whole estate
    </button>
  );
}

/** Frame the whole estate once, when the map first opens. */
export function FitEstateOnLoad({ skip = false }: { skip?: boolean }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || skip) return;
    done.current = true;
    map.fitBounds(NYAYO_EXTENT, { padding: [16, 16] });
  }, [map, skip]);
  return null;
}

/**
 * The map's own control column. Clicks and scrolls on these buttons must
 * not reach the map underneath, or pressing "Hybrid" also drops a pin (or
 * shows "That point is outside the estate").
 */
export function MapControlStack({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);
  return (
    <div ref={ref} className="leaflet-top leaflet-right z-[1000] !mt-3 !mr-3 flex flex-col items-end gap-2">
      {children}
    </div>
  );
}
