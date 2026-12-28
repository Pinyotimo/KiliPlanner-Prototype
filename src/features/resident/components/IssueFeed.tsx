import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Inbox, Layers, Plus, Search, X } from "lucide-react";
import type { Issue } from "../../../types/issue";
import { CATEGORY_LABELS } from "../../../types/issue";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { sortFeedIssues } from "../lib/feedUtils";
import { IssueCard } from "./IssueCard";
import { cn } from "@/lib/utils";

export type FeedScope = "all" | "mine";

interface IssueFeedProps {
  issues: Issue[];
  onReportClick: () => void;
  targetIssueId?: string | null;
  isFocusedView?: boolean;
  onShowAllReports?: () => void;
  onUpdateIssue?: (issueId: string, updates: Partial<Issue>) => Promise<void>;
  onDeleteIssue?: (issueId: string) => Promise<void>;
  onShowOnMap?: (issue: Issue) => void;
  /** Category and status filters, rendered under the header. */
  filters?: ReactNode;
  scope?: FeedScope;
  onScopeChange?: (scope: FeedScope) => void;
  /** Counts for the whole estate, not just the filtered list. */
  totals?: { open: number; inProgress: number; resolved: number };
}

const OPEN = new Set(["UNVERIFIED"]);
const IN_PROGRESS = new Set(["UNDER_REVIEW", "CORROBORATED", "VERIFIED"]);

export function feedTotals(issues: Issue[]) {
  return {
    open: issues.filter((i) => OPEN.has(i.status)).length,
    inProgress: issues.filter((i) => IN_PROGRESS.has(i.status)).length,
    resolved: issues.filter((i) => i.status === "RESOLVED").length,
  };
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function IssueFeed({
  issues,
  onReportClick,
  targetIssueId: controlledTargetIssueId,
  isFocusedView = false,
  onShowAllReports,
  onUpdateIssue,
  onDeleteIssue,
  onShowOnMap,
  filters,
  scope = "all",
  onScopeChange,
  totals,
}: IssueFeedProps) {
  const [urlTargetIssueId, setUrlTargetIssueId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const targetIssueId = controlledTargetIssueId ?? urlTargetIssueId;

  const sortedIssues = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted = sortFeedIssues(issues);
    if (!needle) return sorted;
    return sorted.filter((issue) =>
      [issue.description, issue.address, issue.sub_detail, CATEGORY_LABELS[issue.category]]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(needle)),
    );
  }, [issues, query]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const issueParam = params.get("issue");
    if (issueParam) {
      setUrlTargetIssueId(issueParam);
      const timer = setTimeout(() => {
        document
          .getElementById(`issue-${issueParam}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [issues]);

  const tiles = totals
    ? [
        { label: "Waiting for review", value: totals.open, tone: "bg-warning/15 text-foreground" },
        { label: "Being worked on", value: totals.inProgress, tone: "bg-primary/10 text-foreground" },
        { label: "Fixed", value: totals.resolved, tone: "bg-success/15 text-foreground" },
      ]
    : [];

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-5 pb-28 md:pb-10">
      {/* Header */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
              {isFocusedView ? "Report" : `${greeting()}, neighbour`}
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {isFocusedView
                ? "The report you picked"
                : scope === "mine"
                  ? "Your reports"
                  : "What's happening in Nyayo Estate"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {isFocusedView
                ? "Only this report is shown. Go back to see everything."
                : scope === "mine"
                  ? "Reports sent from this device or your account."
                  : "Problems your neighbours have pinned inside the estate, newest and most urgent first."}
            </p>
          </div>
          {isFocusedView && onShowAllReports ? (
            <Button onClick={onShowAllReports} variant="outline" className="shrink-0 gap-1.5">
              <Layers className="h-4 w-4" aria-hidden="true" />
              Show all reports
            </Button>
          ) : (
            <Button onClick={onReportClick} className="hidden shrink-0 gap-2 shadow-lifted md:inline-flex">
              <Plus className="h-4 w-4 stroke-[3]" aria-hidden="true" /> Report a problem
            </Button>
          )}
        </div>

        {!isFocusedView && tiles.length > 0 && (
          <dl className="grid grid-cols-3 gap-px border-t border-border bg-border">
            {tiles.map((tile) => (
              <div key={tile.label} className="bg-card px-3 py-3 text-center sm:px-4">
                <dd className={cn("mx-auto w-fit rounded-full px-2.5 py-0.5 text-lg font-bold tabular-nums", tile.tone)}>
                  {tile.value}
                </dd>
                <dt className="mt-1 text-[11px] font-medium leading-tight text-muted-foreground">{tile.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </section>

      {!isFocusedView && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search reports, e.g. water, pothole"
                aria-label="Search reports"
                className="h-10 rounded-full pl-9 pr-9"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {onScopeChange && (
              <div role="tablist" aria-label="Whose reports" className="flex shrink-0 rounded-full border border-border bg-card p-1">
                {(["all", "mine"] as FeedScope[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={scope === value}
                    onClick={() => onScopeChange(value)}
                    className={cn(
                      "cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                      scope === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {value === "all" ? "Everyone" : "Mine"}
                  </button>
                ))}
              </div>
            )}
          </div>
          {filters}
          <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
            {sortedIssues.length} {sortedIssues.length === 1 ? "report" : "reports"} shown
          </p>
        </section>
      )}

      {sortedIssues.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <div className="mb-4 rounded-full bg-muted p-4 text-muted-foreground">
            <Inbox className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mb-1 text-lg font-semibold">
            {scope === "mine" ? "You have not reported anything yet" : "Nothing here yet"}
          </h2>
          <p className="mb-4 max-w-sm text-sm text-muted-foreground">
            {query
              ? "No report matches that search. Try another word."
              : scope === "mine"
                ? "When you report a problem it shows up here so you can follow it."
                : "No reports match these filters. Clear them, or be the first to report a problem."}
          </p>
          <Button onClick={onReportClick} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" /> Report a problem
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {sortedIssues.map((issue) => (
            <IssueCard
              key={issue.id}
              issue={issue}
              isTargeted={String(issue.id) === targetIssueId}
              onUpdate={onUpdateIssue}
              onDelete={onDeleteIssue}
              onShowOnMap={onShowOnMap}
            />
          ))}
        </div>
      )}
    </div>
  );
}
