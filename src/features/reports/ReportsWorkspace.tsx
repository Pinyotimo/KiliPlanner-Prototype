import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ClipboardCopy,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import type { Issue, IssueCategory, IssueStatus } from "@/types/issue";
import { CATEGORY_LABELS, CATEGORY_SHORT_LABELS } from "@/types/issue";
import { recordConsoleActivity } from "@/admin/lib/auditLog";
import {
  downloadCsv,
  fetchExportRows,
  rowsFromIssues,
  sendToGoogleSheets,
  toTsv,
  type ExportFilters,
  type ExportRow,
  type SheetsResult,
} from "./reportExport";
import { cn } from "@/lib/utils";

interface Insights {
  generated_at: string;
  totals: {
    reports: number;
    open: number;
    resolved: number;
    rejected: number;
    likely_duplicates: number;
    urgent_open: number;
    unassigned_open: number;
    median_hours_to_resolve: number | null;
  };
  by_category: { category: IssueCategory; total: number; open: number; resolved: number; avg_priority: number | null }[];
  by_gate: { gate: string; total: number; open: number }[];
  by_priority: Partial<Record<"low" | "medium" | "high" | "urgent", number>>;
  weekly: { week: string; reported: number; resolved: number }[];
  top_open: { id: string; category: IssueCategory; description: string; priority_score: number; priority_level: string; nearest_gate: string; upvotes: number; created_at: string }[];
  oldest_open: { id: string; category: IssueCategory; description: string; nearest_gate: string; days_open: number }[];
  top_keywords: { word: string; count: number }[];
}

interface ReportsWorkspaceProps {
  /** Reports already loaded on screen, used if the database cannot answer. */
  issues: Issue[];
  audience: "council" | "admin";
}

const PRIORITY_TONE: Record<string, string> = {
  urgent: "bg-destructive text-destructive-foreground",
  high: "bg-warning text-warning-foreground",
  medium: "bg-primary/15 text-foreground",
  low: "bg-muted text-muted-foreground",
};

const STATUS_OPTIONS: { value: IssueStatus | "all"; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "UNVERIFIED", label: "Waiting for review" },
  { value: "UNDER_REVIEW", label: "Under review" },
  { value: "CORROBORATED", label: "Confirmed by neighbours" },
  { value: "VERIFIED", label: "Verified, work planned" },
  { value: "RESOLVED", label: "Fixed" },
  { value: "REJECTED", label: "Rejected" },
];

/**
 * Council and admin: what the stored analysis says about the estate, and the
 * export of the analysed reports to CSV or Google Sheets.
 */
export default function ReportsWorkspace({ issues, audience }: ReportsWorkspaceProps) {
  const [days, setDays] = useState<number>(90);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(true);

  const loadInsights = useCallback(async () => {
    setLoadingInsights(true);
    setInsightsError(null);
    const { data, error } = await supabase.rpc("report_insights", { p_days: days });
    if (error) {
      setInsights(null);
      setInsightsError(error.message);
    } else {
      setInsights(data as Insights);
    }
    setLoadingInsights(false);
  }, [days]);

  useEffect(() => {
    void loadInsights();
  }, [loadInsights]);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Estate insights</h2>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
              Every report is analysed when it is stored: a priority from its kind, urgent words, neighbours
              backing it and open reports nearby, plus the nearest gate and likely duplicates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="insight-days">
              Period
            </label>
            <select
              id="insight-days"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 12 months</option>
            </select>
            <Button variant="outline" size="sm" onClick={() => void loadInsights()} aria-label="Refresh insights">
              <RefreshCw className={cn("h-3.5 w-3.5", loadingInsights && "animate-spin")} />
            </Button>
          </div>
        </div>

        {loadingInsights ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Reading the analysis...
          </div>
        ) : insightsError || !insights ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">The stored analysis could not be read.</p>
              <p className="mt-0.5 text-muted-foreground">
                Run <code>sql/migrations/20261228_estate_lock_analysis_export.sql</code> in Supabase, and sign in
                with a council or admin account. The export below still works from the reports on screen.
              </p>
            </div>
          </div>
        ) : (
          <InsightsView insights={insights} />
        )}
      </section>

      <ExportPanel issues={issues} audience={audience} />
    </div>
  );
}

function InsightsView({ insights }: { insights: Insights }) {
  const { totals } = insights;
  const tiles = [
    { label: "Reports", value: totals.reports },
    { label: "Open", value: totals.open },
    { label: "Urgent and open", value: totals.urgent_open, tone: totals.urgent_open > 0 ? "text-destructive" : "" },
    { label: "Open, nobody on it", value: totals.unassigned_open },
    { label: "Likely duplicates", value: totals.likely_duplicates },
    {
      label: "Median time to fix",
      value: totals.median_hours_to_resolve == null ? "-" : formatHours(totals.median_hours_to_resolve),
    },
  ];
  const gateMax = Math.max(1, ...insights.by_gate.map((g) => g.total));
  const weekMax = Math.max(1, ...insights.weekly.map((w) => w.reported));

  return (
    <div className="mt-5 space-y-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-lg border border-border bg-background p-3">
            <dt className="text-[11px] font-medium text-muted-foreground">{tile.label}</dt>
            <dd className={cn("mt-1 text-xl font-bold tabular-nums", tile.tone)}>{tile.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Most urgent open reports</h3>
          {insights.top_open.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nothing open in this period.</p>
          ) : (
            <ol className="space-y-2">
              {insights.top_open.slice(0, 6).map((row) => (
                <li key={row.id} className="flex items-start gap-2 rounded-lg border border-border p-2.5">
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", PRIORITY_TONE[row.priority_level] ?? PRIORITY_TONE.low)}>
                    {row.priority_level} {row.priority_score}
                  </span>
                  <span className="min-w-0 text-xs">
                    <span className="font-semibold">{CATEGORY_SHORT_LABELS[row.category] ?? row.category}</span>
                    <span className="text-muted-foreground"> · near {row.nearest_gate} · {row.upvotes} backing</span>
                    <span className="mt-0.5 block line-clamp-2">{row.description}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="space-y-5">
          <div>
            <h3 className="mb-2 text-sm font-semibold">By nearest gate</h3>
            <ul className="space-y-1.5">
              {insights.by_gate.map((gate) => (
                <li key={gate.gate} className="grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-2 text-xs">
                  <span className="font-medium">{gate.gate}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${(gate.total / gateMax) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">
                    {gate.total} ({gate.open} open)
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Waiting longest</h3>
            <ul className="space-y-1 text-xs">
              {insights.oldest_open.map((row) => (
                <li key={row.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    <span className="font-medium">{CATEGORY_SHORT_LABELS[row.category] ?? row.category}</span>{" "}
                    <span className="text-muted-foreground">{row.description}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{row.days_open} days</span>
                </li>
              ))}
              {insights.oldest_open.length === 0 && <li className="text-muted-foreground">Nothing waiting.</li>}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="overflow-x-auto">
          <h3 className="mb-2 text-sm font-semibold">By kind of problem</h3>
          <table className="w-full text-xs">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Kind</th>
                <th className="py-1 text-right font-medium">Total</th>
                <th className="py-1 text-right font-medium">Open</th>
                <th className="py-1 text-right font-medium">Fixed</th>
                <th className="py-1 text-right font-medium">Avg priority</th>
              </tr>
            </thead>
            <tbody>
              {insights.by_category.map((row) => (
                <tr key={row.category} className="border-t border-border">
                  <td className="py-1.5">{CATEGORY_LABELS[row.category] ?? row.category}</td>
                  <td className="py-1.5 text-right tabular-nums">{row.total}</td>
                  <td className="py-1.5 text-right tabular-nums">{row.open}</td>
                  <td className="py-1.5 text-right tabular-nums">{row.resolved}</td>
                  <td className="py-1.5 text-right tabular-nums">{row.avg_priority ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-5">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Reports each week</h3>
            {insights.weekly.length === 0 ? (
              <p className="text-xs text-muted-foreground">No reports in this period.</p>
            ) : (
              <div className="flex h-24 items-end gap-1" role="img" aria-label="Reports per week">
                {insights.weekly.map((week) => (
                  <div key={week.week} className="flex flex-1 flex-col items-center gap-1" title={`Week of ${week.week}: ${week.reported} reported, ${week.resolved} fixed`}>
                    <div className="w-full rounded-t bg-primary/70" style={{ height: `${(week.reported / weekMax) * 80}px` }} />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Words residents use most</h3>
            <div className="flex flex-wrap gap-1.5">
              {insights.top_keywords.map((keyword) => (
                <span key={keyword.word} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                  {keyword.word} <span className="text-muted-foreground">{keyword.count}</span>
                </span>
              ))}
              {insights.top_keywords.length === 0 && <span className="text-xs text-muted-foreground">Not enough reports yet.</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatHours(hours: number): string {
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} days`;
}

function ExportPanel({ issues, audience }: { issues: Issue[]; audience: "council" | "admin" }) {
  const [filters, setFilters] = useState<ExportFilters>({ days: 30, category: "all", status: "all" });
  const [busy, setBusy] = useState<null | "csv" | "copy" | "sheets">(null);
  const [message, setMessage] = useState<{ tone: "ok" | "warn"; text: string; link?: string } | null>(null);

  const localCount = useMemo(() => rowsFromIssues(issues, filters).length, [issues, filters]);

  async function getRows(): Promise<{ rows: ExportRow[]; fromDatabase: boolean }> {
    try {
      return { rows: await fetchExportRows(filters), fromDatabase: true };
    } catch {
      return { rows: rowsFromIssues(issues, filters), fromDatabase: false };
    }
  }

  function logExport(kind: string, count: number) {
    recordConsoleActivity({
      type: "export",
      summary: `Exported reports (${kind})`,
      detail: `${count} rows, ${filters.days === "all" ? "all time" : `${filters.days} days`}, ${filters.category} / ${filters.status}, by ${audience}`,
    });
  }

  async function handleCsv() {
    setBusy("csv");
    setMessage(null);
    const { rows, fromDatabase } = await getRows();
    downloadCsv(rows);
    logExport("CSV", rows.length);
    setMessage({
      tone: fromDatabase ? "ok" : "warn",
      text: fromDatabase
        ? `Downloaded ${rows.length} analysed reports. Open it in Google Sheets with File > Import.`
        : `Downloaded ${rows.length} reports from this screen. Priority and duplicate columns are empty until the database migration is run.`,
    });
    setBusy(null);
  }

  async function handleCopy() {
    setBusy("copy");
    setMessage(null);
    const { rows, fromDatabase } = await getRows();
    try {
      await navigator.clipboard.writeText(toTsv(rows));
      logExport("copy for Sheets", rows.length);
      setMessage({
        tone: fromDatabase ? "ok" : "warn",
        text: `Copied ${rows.length} rows. Click cell A1 of a Google Sheet and paste.`,
      });
    } catch {
      setMessage({ tone: "warn", text: "Your browser blocked the clipboard. Use Download CSV instead." });
    }
    setBusy(null);
  }

  async function handleSheets() {
    setBusy("sheets");
    setMessage(null);
    const result: SheetsResult = await sendToGoogleSheets(filters);
    if (result.error) {
      setMessage({
        tone: "warn",
        text: result.setupNeeded
          ? `${result.error} Until it is set up, use Download CSV or Copy for Sheets.`
          : result.error,
      });
    } else {
      logExport("Google Sheets", result.rows ?? 0);
      setMessage({ tone: "ok", text: `Wrote ${result.rows ?? 0} reports to the estate's Google Sheet.`, link: result.spreadsheetUrl });
    }
    setBusy(null);
  }

  const selectClass = "mt-1.5 block w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground";

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <FileSpreadsheet className="h-4.5 w-4.5 text-primary" aria-hidden="true" /> Export reports
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
            The export carries each report with its stored analysis. It never includes reporter names,
            emails or where the reporter stood.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-medium text-muted-foreground">
          Reported in
          <select
            value={String(filters.days)}
            onChange={(event) =>
              setFilters((f) => ({ ...f, days: event.target.value === "all" ? "all" : Number(event.target.value) }))
            }
            className={selectClass}
          >
            <option value="1">The last day</option>
            <option value="7">The last 7 days</option>
            <option value="30">The last 30 days</option>
            <option value="90">The last 90 days</option>
            <option value="all">All time</option>
          </select>
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          Kind
          <select
            value={filters.category}
            onChange={(event) => setFilters((f) => ({ ...f, category: event.target.value as IssueCategory | "all" }))}
            className={selectClass}
          >
            <option value="all">All kinds</option>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          Status
          <select
            value={filters.status}
            onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value as IssueStatus | "all" }))}
            className={selectClass}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">{localCount} matching reports on screen.</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => void handleSheets()} disabled={busy !== null}>
          {busy === "sheets" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          Send to Google Sheets
        </Button>
        <Button variant="outline" onClick={() => void handleCsv()} disabled={busy !== null}>
          {busy === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Download CSV
        </Button>
        <Button variant="outline" onClick={() => void handleCopy()} disabled={busy !== null}>
          {busy === "copy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCopy className="h-4 w-4" />}
          Copy for Sheets
        </Button>
      </div>

      {message && (
        <div
          role="status"
          className={cn(
            "mt-4 flex items-start gap-2 rounded-lg border p-3 text-xs",
            message.tone === "ok" ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10",
          )}
        >
          {message.tone === "ok" ? <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>
            {message.text}
            {message.link && (
              <a href={message.link} target="_blank" rel="noreferrer noopener" className="ml-1 inline-flex items-center gap-0.5 font-semibold underline">
                Open the sheet <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </span>
        </div>
      )}
    </section>
  );
}
