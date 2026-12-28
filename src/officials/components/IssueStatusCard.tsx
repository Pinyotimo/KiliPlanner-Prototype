import React, { useState } from "react";
import {
  ShieldAlert,
  Clock,
  Building2,
  Loader2,
  Send,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import type { OfficialIssue, IssueStatus } from "../types/official";
import { CATEGORY_LABELS, canonicalStatus } from "../../types/issue";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Button } from "../../components/ui/button";
import { cn } from "@/lib/utils";

interface IssueStatusCardProps {
  issue: OfficialIssue;
  /** The signed-in council account, for "Take this report". */
  currentUserId?: string;
  /** Admins may move a report to any status; council follows the steps. */
  isAdmin?: boolean;
  onUpdateStatus: (
    issueId: string,
    status: IssueStatus,
    notes: string,
    options: { currentStatus: IssueStatus; assignTo?: string | null },
  ) => Promise<void>;
}

const STATUS_LABELS: Record<IssueStatus, string> = {
  UNVERIFIED: "Waiting for review",
  UNDER_REVIEW: "Under review",
  CORROBORATED: "Confirmed by neighbours",
  VERIFIED: "Verified, work planned",
  RESOLVED: "Fixed",
  REJECTED: "Rejected",
};

/** The next steps council may take, the same rules as transition_report_state(). */
const NEXT_STEPS: Record<IssueStatus, IssueStatus[]> = {
  UNVERIFIED: ["UNDER_REVIEW", "REJECTED"],
  UNDER_REVIEW: ["CORROBORATED", "REJECTED"],
  CORROBORATED: ["VERIFIED", "REJECTED"],
  VERIFIED: ["RESOLVED"],
  RESOLVED: [],
  REJECTED: [],
};
const ALL_STATUSES = Object.keys(STATUS_LABELS) as IssueStatus[];

/**
 * Verification states sit on the ordered status ramp, so each takes one
 * rung of `--status-1` ... `--status-5`. The label beside it carries the
 * meaning, so the colour is a supporting cue rather than the only signal.
 */
const VERIFICATION_STEPS: Record<string, { label: string; step: number }> = {
  UNVERIFIED: { label: "Under Verification", step: 1 },
  UNDER_REVIEW: { label: "Under Review", step: 2 },
  CORROBORATED: { label: "Corroborated", step: 3 },
  VERIFIED: { label: "Verified Issue", step: 4 },
  REJECTED: { label: "Rejected", step: 0 },
};

export const IssueStatusCard: React.FC<IssueStatusCardProps> = ({
  issue,
  currentUserId,
  isAdmin = false,
  onUpdateStatus,
}) => {
  const currentStatus = canonicalStatus(issue.status as string);
  const [status, setStatus] = useState<IssueStatus>(currentStatus);
  const verificationStatus = status;
  const [notes, setNotes] = useState(issue.official_notes || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const assignedToMe = Boolean(currentUserId && issue.assigned_to === currentUserId);
  const [takeIt, setTakeIt] = useState(assignedToMe);
  const choices = isAdmin ? ALL_STATUSES : [currentStatus, ...(NEXT_STEPS[currentStatus] ?? [])];

  const isSecurity = issue.is_security_alert || issue.category === "security";
  const isGreenProject = issue.category === "green_project";
  const photoSource = (issue as any).photo_base64 || (issue as any).photo_url;

  const verification = VERIFICATION_STEPS[verificationStatus] ?? {
    label: verificationStatus,
    step: 1,
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSaveError(null);
    try {
      await onUpdateStatus(issue.id, status, notes, {
        currentStatus,
        assignTo: takeIt === assignedToMe ? undefined : takeIt ? currentUserId ?? null : null,
      });
    } catch (error) {
      setSaveError((error as { message?: string } | null)?.message || "The change was not saved.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <article
      className={cn(
        "space-y-4 rounded-xl border bg-card p-5 shadow-soft transition-shadow",
        isSecurity
          ? "border-destructive/60 ring-1 ring-destructive/20"
          : "border-border hover:shadow-lifted",
      )}
    >
      {/* Security alert priority banner */}
      {isSecurity && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-destructive px-3 py-2 text-xs font-bold text-destructive-foreground">
          <span className="flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>TOP PRIORITY SAFETY ALERT</span>
          </span>
          {issue.unsafe_time && (
            <span className="rounded-md bg-destructive-foreground/15 px-2 py-0.5 text-[11px] font-medium">
              Unsafe: {issue.unsafe_time}
            </span>
          )}
        </div>
      )}

      {/* Card header */}
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-foreground">
            <CategoryIcon category={issue.category} className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-foreground sm:text-base">
              {issue.summary ||
                CATEGORY_LABELS[issue.category as keyof typeof CATEGORY_LABELS] ||
                issue.category}
            </h3>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {new Date(issue.created_at).toLocaleDateString("en-KE", {
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <span aria-hidden="true">•</span>
              <span className="truncate">{issue.address || "Location pinned"}</span>
            </div>
          </div>
        </div>

        {!isGreenProject && (
          <span className="shrink-0 rounded-lg border border-border bg-muted px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-foreground">
            {status.replace("_", " ")}
          </span>
        )}
      </div>

      {/* Description */}
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
        {issue.description}
      </p>

      {/* Photo evidence */}
      {photoSource && (
        <div className="relative max-h-72 overflow-hidden rounded-xl border border-border bg-muted">
          <img
            src={photoSource}
            alt="Report evidence"
            className="h-full max-h-72 w-full object-cover"
          />
        </div>
      )}

      {/* Verification and status controls */}
      <form
        onSubmit={handleSubmit}
        className="space-y-3 border-t border-border pt-3"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor={`status-${issue.id}`}
              className="flex items-center gap-1 text-xs font-semibold text-foreground"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Status
            </label>
            <select
              id={`status-${issue.id}`}
              value={status}
              disabled={isGreenProject || choices.length <= 1}
              onChange={(e) => setStatus(e.target.value as IssueStatus)}
              className="w-full cursor-pointer rounded-lg border border-input bg-card p-2.5 text-xs text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-default disabled:opacity-70"
            >
              {choices.map((value) => (
                <option key={value} value={value}>
                  {value === currentStatus ? `${STATUS_LABELS[value]} (now)` : STATUS_LABELS[value]}
                </option>
              ))}
            </select>
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    verification.step === 0
                      ? "var(--destructive)"
                      : `var(--status-${Math.min(5, verification.step)})`,
                }}
                aria-hidden="true"
              />
              {isGreenProject
                ? "Green Pin ideas keep their status; add planning notes."
                : choices.length <= 1
                  ? "No further steps for this report."
                  : isAdmin
                    ? "Admins can set any status."
                    : "Council moves a report one step at a time."}
            </p>
          </div>

          {currentUserId && (
            <div className="space-y-1">
              <span className="flex items-center gap-1 text-xs font-semibold text-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Who is on it
              </span>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-input bg-card p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={takeIt}
                  onChange={(e) => setTakeIt(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                {assignedToMe ? "Assigned to you" : issue.assigned_to ? "Take over this report" : "Take this report"}
              </label>
            </div>
          )}
        </div>

        {/* Resolution / planning notes */}
        <div className="space-y-1">
          <label
            htmlFor={`notes-${issue.id}`}
            className="flex items-center gap-1 text-xs font-semibold text-foreground"
          >
            <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {isGreenProject
              ? "Council planning notes (shown to residents)"
              : "Council notes (shown to residents)"}
          </label>
          <textarea
            id={`notes-${issue.id}`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2.5}
            placeholder="Add internal or public update notes for the community..."
            className="w-full resize-none rounded-lg border border-input bg-card p-2.5 text-xs text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </div>

        {saveError && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
            {saveError}
          </p>
        )}
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Saving updates...</span>
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              <span>{isGreenProject ? "Save Planning Notes" : "Save Changes"}</span>
            </>
          )}
        </Button>
      </form>
    </article>
  );
};
