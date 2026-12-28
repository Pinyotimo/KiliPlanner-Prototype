import { supabase } from "@/lib/supabaseClient";
import { nearestGate } from "@/data/nyayoLandmarks";
import type { Issue, IssueCategory, IssueStatus } from "@/types/issue";
import { CATEGORY_LABELS } from "@/types/issue";

/** One row of an export, as export_reports() returns it. */
export interface ExportRow {
  report_id: string;
  reported_at: string;
  category: string;
  status: string;
  priority_level: string | null;
  priority_score: number | null;
  description: string;
  landmark: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
  nearest_gate: string | null;
  gate_distance_m: number | null;
  support_count: number;
  nearby_open_count: number;
  likely_duplicate_of: string | null;
  has_photo: boolean;
  keywords: string | null;
  urgency_terms: string | null;
  assigned_to_email: string | null;
  council_notes: string | null;
  last_updated: string | null;
  resolved_at: string | null;
  hours_to_resolve: number | null;
  inside_estate: boolean | null;
}

export interface ExportFilters {
  days: number | "all";
  category: IssueCategory | "all";
  status: IssueStatus | "all";
}

export const EXPORT_COLUMNS: { key: keyof ExportRow; label: string }[] = [
  { key: "report_id", label: "Report ID" },
  { key: "reported_at", label: "Reported at" },
  { key: "category", label: "Category" },
  { key: "status", label: "Status" },
  { key: "priority_level", label: "Priority" },
  { key: "priority_score", label: "Priority score" },
  { key: "description", label: "Description" },
  { key: "landmark", label: "Landmark" },
  { key: "address", label: "Address" },
  { key: "latitude", label: "Latitude" },
  { key: "longitude", label: "Longitude" },
  { key: "nearest_gate", label: "Nearest gate" },
  { key: "gate_distance_m", label: "Metres to gate" },
  { key: "support_count", label: "Neighbours backing" },
  { key: "nearby_open_count", label: "Open reports within 100 m" },
  { key: "likely_duplicate_of", label: "Likely duplicate of" },
  { key: "has_photo", label: "Has photo" },
  { key: "keywords", label: "Keywords" },
  { key: "urgency_terms", label: "Urgency words" },
  { key: "assigned_to_email", label: "Assigned to" },
  { key: "council_notes", label: "Council notes" },
  { key: "last_updated", label: "Last updated" },
  { key: "resolved_at", label: "Resolved at" },
  { key: "hours_to_resolve", label: "Hours to resolve" },
  { key: "inside_estate", label: "Inside estate" },
];

/**
 * The stored, analysed rows from the database. Council and admin only; the
 * function refuses anyone else. Reporter names, emails and GPS are never in it.
 */
export async function fetchExportRows(filters: ExportFilters): Promise<ExportRow[]> {
  const from =
    filters.days === "all" ? null : new Date(Date.now() - filters.days * 86400000).toISOString();
  const { data, error } = await supabase.rpc("export_reports", {
    p_from: from,
    p_to: null,
    p_category: filters.category === "all" ? null : filters.category,
    p_status: filters.status === "all" ? null : filters.status,
  });
  if (error) throw error;
  return (data ?? []) as ExportRow[];
}

/**
 * The same columns built from reports already on screen, for when the
 * database cannot be reached or the migration has not been run yet. Priority
 * and duplicate fields are left empty because only the database computes them.
 */
export function rowsFromIssues(issues: Issue[], filters: ExportFilters): ExportRow[] {
  const since = filters.days === "all" ? 0 : Date.now() - filters.days * 86400000;
  return issues
    .filter(
      (issue) =>
        new Date(issue.created_at).getTime() >= since &&
        (filters.category === "all" || issue.category === filters.category) &&
        (filters.status === "all" || issue.status === filters.status),
    )
    .map((issue) => {
      const gate = nearestGate(issue.lat, issue.lng);
      return {
        report_id: issue.id,
        reported_at: issue.created_at,
        category: issue.category,
        status: issue.status,
        priority_level: null,
        priority_score: null,
        description: issue.description,
        landmark: issue.sub_detail,
        address: issue.address,
        latitude: issue.lat,
        longitude: issue.lng,
        nearest_gate: gate.gate.name,
        gate_distance_m: Math.round(gate.metres),
        support_count: issue.upvotes ?? 1,
        nearby_open_count: 0,
        likely_duplicate_of: null,
        has_photo: Boolean(issue.photo_base64 && issue.photo_base64.length > 20),
        keywords: null,
        urgency_terms: null,
        assigned_to_email: null,
        council_notes: issue.official_notes ?? null,
        last_updated: issue.updated_at ?? null,
        resolved_at: null,
        hours_to_resolve: null,
        inside_estate: true,
      };
    });
}

/**
 * Make a cell safe for a spreadsheet. Text that starts with = + - @ (or a tab
 * or carriage return) is read as a formula by Sheets and Excel, which lets a
 * resident's description run code in a council officer's spreadsheet. Such
 * text gets a leading apostrophe so it stays plain text.
 */
export function safeCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value).replace(/\r\n?/g, "\n");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return text;
}

function displayValue(row: ExportRow, key: keyof ExportRow): unknown {
  if (key === "category") return CATEGORY_LABELS[row.category as IssueCategory] ?? row.category;
  return row[key];
}

export function toCsv(rows: ExportRow[]): string {
  const quote = (text: string) => (/[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  const lines = [
    EXPORT_COLUMNS.map((column) => quote(column.label)).join(","),
    ...rows.map((row) =>
      EXPORT_COLUMNS.map((column) => quote(safeCell(displayValue(row, column.key)))).join(","),
    ),
  ];
  // The byte-order mark makes Excel read it as UTF-8; Sheets ignores it.
  return `\uFEFF${lines.join("\r\n")}`;
}

/** Tab-separated, for pasting straight into a Google Sheet. */
export function toTsv(rows: ExportRow[]): string {
  const clean = (text: string) => text.replace(/[\t\n]+/g, " ");
  return [
    EXPORT_COLUMNS.map((column) => column.label).join("\t"),
    ...rows.map((row) =>
      EXPORT_COLUMNS.map((column) => clean(safeCell(displayValue(row, column.key)))).join("\t"),
    ),
  ].join("\n");
}

export function downloadCsv(rows: ExportRow[], name = "kiliplanner-nyayo-reports"): void {
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${stamp}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export interface SheetsResult {
  spreadsheetUrl?: string;
  rows?: number;
  error?: string;
  setupNeeded?: boolean;
}

/**
 * Write the export into the estate's Google Sheet through the
 * export-to-sheets function. The service-account key stays on the server;
 * the browser only sends the filters.
 */
export async function sendToGoogleSheets(filters: ExportFilters): Promise<SheetsResult> {
  const { data, error } = await supabase.functions.invoke("export-to-sheets", {
    body: {
      days: filters.days === "all" ? null : filters.days,
      category: filters.category === "all" ? null : filters.category,
      status: filters.status === "all" ? null : filters.status,
    },
  });
  if (error) {
    let detail: SheetsResult | null = null;
    try {
      const response = (error as { context?: Response }).context;
      if (response && typeof response.json === "function") detail = (await response.json()) as SheetsResult;
    } catch {
      detail = null;
    }
    return detail ?? { error: "The Google Sheets export is not reachable. Is the export-to-sheets function deployed?", setupNeeded: true };
  }
  return data as SheetsResult;
}
