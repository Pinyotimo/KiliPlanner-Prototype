import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DoorOpen } from "lucide-react";
import type { Issue } from "@/types/issue";
import { NYAYO_GATES, nearestGate } from "@/data/nyayoLandmarks";
import { useChartTokens } from "@/lib/chartTheme";
import { cn } from "@/lib/utils";

const OPEN = new Set(["UNVERIFIED", "UNDER_REVIEW", "CORROBORATED", "VERIFIED"]);

/** Count reports by the mapped gate each one is closest to. */
export function gateBreakdown(issues: Issue[]) {
  const rows = NYAYO_GATES.map((gate) => ({ gate: gate.name, open: 0, fixed: 0, other: 0 }));
  for (const issue of issues) {
    const { gate } = nearestGate(issue.lat, issue.lng);
    const row = rows.find((r) => r.gate === gate.name);
    if (!row) continue;
    if (OPEN.has(issue.status)) row.open += 1;
    else if (issue.status === "RESOLVED") row.fixed += 1;
    else row.other += 1;
  }
  return rows;
}

/**
 * "Which gate do crews go in by?" - open and fixed reports grouped by the
 * nearest mapped gate. A grouping anyone can check on the map, which is
 * why it is used instead of hand-drawn zones.
 */
export function GateBreakdownCard({ issues, className }: { issues: Issue[]; className?: string }) {
  const tokens = useChartTokens();
  const rows = useMemo(() => gateBreakdown(issues), [issues]);
  const busiest = [...rows].sort((a, b) => b.open - a.open)[0];

  return (
    <section className={cn("rounded-xl border border-border bg-card p-5 text-card-foreground shadow-soft", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <DoorOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            Reports by nearest gate
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Each report is counted at the mapped gate closest to its pin, so crews know which way in to take.
          </p>
        </div>
        {busiest && busiest.open > 0 && (
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
            Most open: {busiest.gate} ({busiest.open})
          </span>
        )}
      </div>
      <div className="mt-4 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke={tokens.grid} vertical={false} />
            <XAxis dataKey="gate" tick={{ fill: tokens.axis, fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: tokens.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: tokens.cursor }}
              contentStyle={{ background: tokens.surface, border: `1px solid ${tokens.border}`, borderRadius: 10, color: tokens.ink, fontSize: 12 }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: tokens.inkMuted }} />
            <Bar dataKey="open" name="Open" stackId="a" fill="var(--warning)" maxBarSize={64} />
            <Bar dataKey="fixed" name="Fixed" stackId="a" fill="var(--success)" maxBarSize={64} />
            <Bar dataKey="other" name="Rejected" stackId="a" fill={tokens.border} maxBarSize={64} radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
