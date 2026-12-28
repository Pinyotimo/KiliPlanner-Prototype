import { useMemo } from "react";
import { NYAYO_EXTENT, nyayoEstateBoundary } from "@/data/nyayoEstateBoundary";
import { NYAYO_GATES } from "@/data/nyayoLandmarks";

const W = 480;
const H = 420;
const PAD = 28;

/**
 * Nyayo Estate drawn from its real OpenStreetMap outline - not a stylised
 * shape. The pins are an illustration of how reports appear (they are not
 * live data), and the figure says so in its label.
 */
export function EstateMapGraphic({ className }: { className?: string }) {
  const { path, project } = useMemo(() => {
    const [[south, west], [north, east]] = NYAYO_EXTENT;
    // Equirectangular is exact enough at this size near the equator.
    const sx = (W - PAD * 2) / (east - west);
    const sy = (H - PAD * 2) / (north - south);
    const s = Math.min(sx, sy);
    const ox = (W - (east - west) * s) / 2;
    const oy = (H - (north - south) * s) / 2;
    const project = (lat: number, lng: number): [number, number] => [
      ox + (lng - west) * s,
      oy + (north - lat) * s,
    ];
    const ring = nyayoEstateBoundary.geometry.coordinates[0];
    const path =
      ring
        .map(([lng, lat], i) => {
          const [x, y] = project(lat, lng);
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ") + " Z";
    return { path, project };
  }, []);

  const pins: { lat: number; lng: number; color: string; label: string }[] = [
    { lat: -1.3045, lng: 36.908, color: "var(--category-water)", label: "Water" },
    { lat: -1.3075, lng: 36.906, color: "var(--category-works)", label: "Drainage" },
    { lat: -1.309, lng: 36.9075, color: "var(--category-security)", label: "Security" },
    { lat: -1.3125, lng: 36.908, color: "var(--category-environment)", label: "Green Pin" },
    { lat: -1.303, lng: 36.911, color: "var(--category-other)", label: "Road" },
  ];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={className}
      role="img"
      aria-label="Outline of Nyayo Estate, Embakasi, from OpenStreetMap, with its mapped gates and example report pins."
    >
      <defs>
        <pattern id="lp-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="var(--border)" strokeWidth="0.6" />
        </pattern>
        <linearGradient id="lp-estate-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.2" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill="var(--card)" />
      <rect width={W} height={H} fill="url(#lp-grid)" />
      <path d={path} fill="url(#lp-estate-fill)" stroke="var(--primary)" strokeWidth="3" strokeLinejoin="round" className="lp-boundary" />

      {NYAYO_GATES.map((gate) => {
        const [x, y] = project(gate.position[0], gate.position[1]);
        return (
          <g key={gate.id} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <rect x="-26" y="-11" width="52" height="20" rx="10" fill="#b45309" />
            <text y="3" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">
              {gate.name}
            </text>
          </g>
        );
      })}

      {pins.map((pin, index) => {
        const [x, y] = project(pin.lat, pin.lng);
        return (
          <g key={pin.label} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} className="lp-pin" style={{ animationDelay: `${index * 0.35}s` }}>
            <circle r="15" fill={pin.color} opacity="0.18" />
            <circle r="7.5" fill={pin.color} stroke="var(--card)" strokeWidth="2.5" />
          </g>
        );
      })}

      {/* Top left: the floating report card covers the bottom corners. */}
      <text x={14} y={22} textAnchor="start" fontSize="10" fill="var(--muted-foreground)">
        Boundary © OpenStreetMap contributors (ODbL) · pins are examples
      </text>
    </svg>
  );
}
