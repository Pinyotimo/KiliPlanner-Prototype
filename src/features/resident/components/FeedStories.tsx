import { Plus } from "lucide-react";
import type { Issue, IssueCategory } from "../../../types/issue";
import { CATEGORY_COLORS, CATEGORY_SHORT_LABELS } from "../../../types/issue";
import { CategoryIcon } from "../../../components/CategoryIcon";
import { cn } from "@/lib/utils";

interface FeedStoriesProps {
  issues: Issue[];
  selectedCategory: IssueCategory | "all";
  onCategoryChange: (category: IssueCategory | "all") => void;
  onReportClick: () => void;
}

const OPEN = new Set(["UNVERIFIED", "UNDER_REVIEW", "CORROBORATED", "VERIFIED"]);
const DAY = 24 * 60 * 60 * 1000;

/**
 * The row of circles above the feed. Each circle is a kind of problem with
 * open reports; a coloured ring means something new in the last 24 hours.
 * Tapping a circle shows only that kind, tapping it again shows everything.
 */
export default function FeedStories({ issues, selectedCategory, onCategoryChange, onReportClick }: FeedStoriesProps) {
  const now = Date.now();
  const stats = new Map<IssueCategory, { open: number; fresh: boolean }>();
  for (const issue of issues) {
    const entry = stats.get(issue.category) ?? { open: 0, fresh: false };
    if (OPEN.has(issue.status)) entry.open += 1;
    if (now - new Date(issue.created_at).getTime() < DAY) entry.fresh = true;
    stats.set(issue.category, entry);
  }
  const categories = [...stats.entries()]
    .filter(([, entry]) => entry.open > 0 || entry.fresh)
    .sort((a, b) => Number(b[1].fresh) - Number(a[1].fresh) || b[1].open - a[1].open);

  return (
    <nav aria-label="Filter by kind of problem" className="-mx-1 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-3.5">
        <li>
          <button type="button" onClick={onReportClick} className="flex w-16 cursor-pointer flex-col items-center gap-1">
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-border-strong bg-card">
              <Plus className="h-6 w-6 text-primary" aria-hidden="true" />
            </span>
            <span className="w-full truncate text-center text-[11px] font-medium">Report</span>
          </button>
        </li>
        {categories.map(([category, entry]) => {
          const active = selectedCategory === category;
          const color = CATEGORY_COLORS[category];
          return (
            <li key={category}>
              <button
                type="button"
                onClick={() => onCategoryChange(active ? "all" : category)}
                aria-pressed={active}
                aria-label={`${CATEGORY_SHORT_LABELS[category]}: ${entry.open} open${entry.fresh ? ", new today" : ""}`}
                className="flex w-16 cursor-pointer flex-col items-center gap-1"
              >
                <span
                  className={cn("rounded-full p-[2.5px] transition-transform", active && "scale-105")}
                  style={{
                    background: entry.fresh || active
                      ? `conic-gradient(from 200deg, ${color}, var(--warning), ${color})`
                      : "var(--border)",
                  }}
                >
                  <span
                    className="relative flex h-[58px] w-[58px] items-center justify-center rounded-full border-[3px] border-background"
                    style={{ backgroundColor: `color-mix(in oklab, ${color} 16%, var(--card))`, color }}
                  >
                    <CategoryIcon category={category} className="h-6 w-6" />
                    {entry.open > 0 && (
                      <span className="absolute -bottom-1 -right-1 min-w-5 rounded-full border-2 border-background bg-foreground px-1 text-center text-[10px] font-bold leading-4 text-background tabular-nums">
                        {entry.open}
                      </span>
                    )}
                  </span>
                </span>
                <span className={cn("w-full truncate text-center text-[11px]", active ? "font-semibold" : "text-muted-foreground")}>
                  {CATEGORY_SHORT_LABELS[category]}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
