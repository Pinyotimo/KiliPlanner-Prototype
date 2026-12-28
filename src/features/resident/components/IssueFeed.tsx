import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Inbox, Layers, Plus, Search, X } from "lucide-react";
import type { Issue } from "../../../types/issue";
import { CATEGORY_LABELS } from "../../../types/issue";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { sortFeedIssues } from "../lib/feedUtils";
import { IssuePost } from "./IssuePost";
import { cn } from "@/lib/utils";

export type FeedScope = "all" | "mine" | "saved";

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
  /** The row of category circles shown above the posts. */
  stories?: ReactNode;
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
  stories,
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

  const SCOPE_LABELS: Record<FeedScope, string> = { all: "Everyone", mine: "Mine", saved: "Saved" };

  return (
    <div className="mx-auto w-full max-w-[34rem] space-y-3 py-3 pb-28 sm:px-4 md:pb-10">
      {/* Slim estate strip, the feed's only header */}
      <section className="flex items-center justify-between gap-3 px-3 sm:px-0">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
            {isFocusedView ? "Report" : `${greeting()}, neighbour`}
          </p>
          <h1 className="truncate text-lg font-bold tracking-tight">
            {isFocusedView
              ? "The report you picked"
              : scope === "mine"
                ? "Your reports"
                : scope === "saved"
                  ? "Saved reports"
                  : "Nyayo Estate"}
          </h1>
        </div>
        {isFocusedView && onShowAllReports ? (
          <Button onClick={onShowAllReports} variant="outline" size="sm" className="shrink-0 gap-1.5">
            <Layers className="h-4 w-4" aria-hidden="true" />
            Show all
          </Button>
        ) : (
          totals && (
            <dl className="flex shrink-0 gap-3 text-center" aria-label="Estate totals">
              {[
                { label: "waiting", value: totals.open },
                { label: "in work", value: totals.inProgress },
                { label: "fixed", value: totals.resolved },
              ].map((tile) => (
                <div key={tile.label}>
                  <dd className="text-base font-bold leading-tight tabular-nums">{tile.value}</dd>
                  <dt className="text-[10px] text-muted-foreground">{tile.label}</dt>
                </div>
              ))}
            </dl>
          )
        )}
      </section>

      {!isFocusedView && (
        <section className="space-y-3 px-3 sm:px-0">
          {stories}
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search reports"
                aria-label="Search reports"
                className="h-9 rounded-lg bg-muted pl-9 pr-9"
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
            <Button onClick={onReportClick} size="sm" className="hidden shrink-0 gap-1.5 md:inline-flex">
              <Plus className="h-4 w-4 stroke-[3]" aria-hidden="true" /> Report
            </Button>
          </div>
          {onScopeChange && (
            <div role="tablist" aria-label="Whose reports" className="grid grid-cols-3 border-b border-border">
              {(["all", "mine", "saved"] as FeedScope[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={scope === value}
                  onClick={() => onScopeChange(value)}
                  className={cn(
                    "-mb-px cursor-pointer border-b-2 py-2 text-xs font-semibold uppercase tracking-wider transition-colors",
                    scope === value ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {SCOPE_LABELS[value]}
                </button>
              ))}
            </div>
          )}
          {filters}
          <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
            {sortedIssues.length} {sortedIssues.length === 1 ? "report" : "reports"}
          </p>
        </section>
      )}

      {sortedIssues.length === 0 ? (
        <div className="mx-3 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center sm:mx-0">
          <div className="mb-4 rounded-full bg-muted p-4 text-muted-foreground">
            <Inbox className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mb-1 text-lg font-semibold">
            {scope === "mine"
              ? "You have not reported anything yet"
              : scope === "saved"
                ? "Nothing saved yet"
                : "Nothing here yet"}
          </h2>
          <p className="mb-4 max-w-sm text-sm text-muted-foreground">
            {query
              ? "No report matches that search. Try another word."
              : scope === "mine"
                ? "When you report a problem it shows up here so you can follow it."
                : scope === "saved"
                  ? "Tap the bookmark on any report to keep it here."
                  : "No reports match these filters. Clear them, or be the first to report a problem."}
          </p>
          <Button onClick={onReportClick} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" /> Report a problem
          </Button>
        </div>
      ) : (
        <div className="space-y-3 sm:space-y-5">
          {sortedIssues.map((issue) => (
            <IssuePost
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
