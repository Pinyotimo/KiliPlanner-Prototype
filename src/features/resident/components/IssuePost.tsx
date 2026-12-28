import { memo, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Building2,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Send,
  ShieldAlert,
  Timer,
  Trash2,
  BadgeCheck,
} from "lucide-react";
import type { Issue } from "../../../types/issue";
import { CATEGORY_COLORS, CATEGORY_LABELS, CATEGORY_SHORT_LABELS } from "../../../types/issue";
import { nearestGate } from "../../../data/nyayoLandmarks";
import { isSampleIssue } from "../../../data/sampleIssues";
import { relativeTime } from "@/lib/relativeTime";
import { useAuth } from "@/auth/AuthProvider";
import { CategoryIcon } from "../../../components/CategoryIcon";
import { deleteIssue } from "../lib/deleteIssue";
import { editIssue } from "../lib/editIssue";
import { upvoteIssue } from "../lib/upvoteIssue";
import { getWasteSlaState, WASTE_SLA_HOURS } from "../lib/sla";
import { getStatusConfig } from "../lib/statusConfig";
import { isSaved, onSavedChange, toggleSaved } from "../lib/savedPosts";
import CommentSection from "./CommentSection";
import IssueEditForm from "./IssueEditForm";
import { cn } from "@/lib/utils";

interface IssuePostProps {
  issue: Issue;
  isTargeted: boolean;
  onUpdate?: (issueId: string, updates: Partial<Issue>) => Promise<void>;
  onDelete?: (issueId: string) => Promise<void>;
  onShowOnMap?: (issue: Issue) => void;
}

const MY_ISSUES_KEY = "kili_my_issue_ids";

function photosOf(issue: Issue): string[] {
  return [issue.photo_base64, issue.photo_base64_second].filter(
    (photo): photo is string => typeof photo === "string" && photo.length > 20,
  );
}

/**
 * One report in the feed, laid out like a photo post: who and where on top,
 * the photo (or a coloured card when there is none) square in the middle,
 * then the actions, the support count, the caption and the comments.
 *
 * Double-tapping the photo adds "I see this too", the same as the heart.
 */
export const IssuePost = memo(function IssuePost({
  issue,
  isTargeted,
  onUpdate,
  onDelete,
  onShowOnMap,
}: IssuePostProps) {
  const { user } = useAuth();
  const sample = isSampleIssue(issue);
  const gate = nearestGate(issue.lat, issue.lng);
  const photos = photosOf(issue);
  const categoryColor = CATEGORY_COLORS[issue.category];
  const statusConfig = getStatusConfig(issue.status);

  const [supported, setSupported] = useState(false);
  const [supportCount, setSupportCount] = useState(issue.upvotes || 1);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [upvoting, setUpvoting] = useState(false);
  const [burst, setBurst] = useState(false);
  const [saved, setSaved] = useState(() => isSaved(issue.id));
  const [slide, setSlide] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSupportCount(issue.upvotes || 1), [issue.upvotes]);
  useEffect(() => onSavedChange(() => setSaved(isSaved(issue.id))), [issue.id]);

  const isOwner =
    !sample &&
    (Boolean(user && issue.user_id && issue.user_id === user.id) ||
      (JSON.parse(localStorage.getItem(MY_ISSUES_KEY) || "[]") as string[]).includes(String(issue.id)));

  const isSecurity = (issue.is_security_alert || issue.category === "security") && issue.status !== "RESOLVED";
  const wasteSla = getWasteSlaState(issue, now);
  const isWasteOverdue = wasteSla?.overdue === true;

  useEffect(() => {
    if (!wasteSla || wasteSla.completed) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [wasteSla?.completed]);

  async function support() {
    if (upvoting || supported) return;
    setSupportError(null);
    setUpvoting(true);
    setSupported(true);
    setSupportCount((count) => count + 1);
    try {
      if (!sample) await upvoteIssue(issue.id);
    } catch (error) {
      setSupported(false);
      setSupportCount((count) => Math.max(1, count - 1));
      setSupportError(
        error instanceof Error && /already/i.test(error.message)
          ? "You already back this report."
          : "Sign in with a verified account to back reports.",
      );
    } finally {
      setUpvoting(false);
    }
  }

  function handleDoubleTap() {
    setBurst(true);
    window.setTimeout(() => setBurst(false), 700);
    void support();
  }

  async function share() {
    const url = `${window.location.origin}/app?issue=${encodeURIComponent(issue.id)}`;
    const title = `${CATEGORY_LABELS[issue.category]} in Nyayo Estate`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: issue.description, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareNote("Link copied");
    } catch {
      setShareNote(null);
      return;
    }
    window.setTimeout(() => setShareNote(null), 2000);
  }

  function goToSlide(index: number) {
    const track = trackRef.current;
    if (!track) return;
    const next = Math.max(0, Math.min(photos.length - 1, index));
    track.scrollTo({ left: next * track.clientWidth, behavior: "smooth" });
  }

  async function handleSaveEdit(updates: Partial<Issue>) {
    if (onUpdate) await onUpdate(issue.id, updates);
    else await editIssue(issue.id, updates);
    setIsEditing(false);
    setShowMenu(false);
  }

  async function handleDelete() {
    if (!window.confirm("Delete this report? This cannot be undone.")) return;
    if (onDelete) await onDelete(issue.id);
    else await deleteIssue(issue.id);
    const stored: string[] = JSON.parse(localStorage.getItem(MY_ISSUES_KEY) || "[]");
    localStorage.setItem(MY_ISSUES_KEY, JSON.stringify(stored.filter((id) => id !== String(issue.id))));
  }

  const long = issue.description.length > 120;
  const caption = !long || expanded ? issue.description : `${issue.description.slice(0, 110).trimEnd()}...`;

  return (
    <article
      id={`issue-${issue.id}`}
      aria-label={`${CATEGORY_LABELS[issue.category]} report`}
      className={cn(
        "overflow-hidden border-y border-border bg-card text-card-foreground sm:rounded-xl sm:border",
        isTargeted && "ring-2 ring-primary/50",
        isSecurity && "border-destructive/50",
        !isSecurity && isWasteOverdue && "border-warning/60",
      )}
    >
      {/* Header: who (the category) and where */}
      <header className="flex items-center gap-3 px-3 py-2.5">
        <span
          className="rounded-full p-[2px]"
          style={{ background: `conic-gradient(from 210deg, ${categoryColor}, color-mix(in oklab, ${categoryColor} 35%, transparent), ${categoryColor})` }}
          aria-hidden="true"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-card bg-card" style={{ color: categoryColor }}>
            <CategoryIcon category={issue.category} className="h-4.5 w-4.5" />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold leading-tight">{CATEGORY_LABELS[issue.category]}</h3>
            {issue.is_verified_resident && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Verified resident" />}
            {sample && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-1.5 py-px text-[10px] font-semibold">
                <FlaskConical className="h-3 w-3" aria-hidden="true" /> Sample
              </span>
            )}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {issue.address || `Near ${gate.gate.name}`}
            {issue.sub_detail ? ` · ${issue.sub_detail}` : ""}
          </p>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", statusConfig.color)}>
          {statusConfig.icon}
          {statusConfig.label}
        </span>
        {isOwner && !isEditing && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowMenu(!showMenu)}
              aria-label="Report actions"
              aria-expanded={showMenu}
              className="cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
            {showMenu && (
              <div className="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-floating">
                <button type="button" onClick={() => setIsEditing(true)} className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-accent">
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button type="button" onClick={handleDelete} className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-destructive hover:bg-destructive/10">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {isEditing ? (
        <div className="px-3 pb-3">
          <IssueEditForm issue={issue} onSave={handleSaveEdit} onCancel={() => setIsEditing(false)} />
        </div>
      ) : (
        <>
          {/* Media: square photo carousel, or a coloured text card */}
          <div
            className={cn("relative w-full touch-manipulation select-none bg-muted", photos.length > 0 ? "aspect-square" : "aspect-[4/3]")}
            onDoubleClick={handleDoubleTap}
          >
            {photos.length > 0 ? (
              <div
                ref={trackRef}
                onScroll={(event) => {
                  const track = event.currentTarget;
                  setSlide(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
                }}
                className="flex h-full w-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {photos.map((photo, index) => (
                  <img
                    key={index}
                    src={photo}
                    alt={`Photo ${index + 1} of ${photos.length} for the ${CATEGORY_SHORT_LABELS[issue.category]} report`}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full shrink-0 snap-center object-cover"
                  />
                ))}
              </div>
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center gap-4 p-8 text-center"
                style={{
                  background: `linear-gradient(145deg, color-mix(in oklab, ${categoryColor} 85%, black), color-mix(in oklab, ${categoryColor} 55%, black))`,
                }}
              >
                <CategoryIcon category={issue.category} className="h-10 w-10 text-white/90" />
                <p className="line-clamp-6 max-w-sm text-lg font-semibold leading-snug text-white sm:text-xl">
                  &ldquo;{issue.description}&rdquo;
                </p>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/75">
                  Near {gate.gate.name} · {Math.round(gate.metres / 10) * 10} m
                </p>
              </div>
            )}

            {isSecurity && (
              <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-[11px] font-semibold text-white shadow-lifted">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Safety alert{issue.unsafe_time ? ` · ${issue.unsafe_time}` : ""}
              </div>
            )}

            {photos.length > 1 && (
              <>
                <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {slide + 1}/{photos.length}
                </span>
                <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5" aria-hidden="true">
                  {photos.map((_, index) => (
                    <span
                      key={index}
                      className={cn(
                        "h-1.5 w-1.5 rounded-full shadow transition-all",
                        index === slide ? "w-3 bg-white" : "bg-white/55",
                      )}
                    />
                  ))}
                </div>
                {slide > 0 && (
                  <button type="button" onClick={() => goToSlide(slide - 1)} aria-label="Previous photo" className="absolute left-2 top-1/2 hidden -translate-y-1/2 cursor-pointer rounded-full bg-white/85 p-1 text-black shadow sm:block">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                )}
                {slide < photos.length - 1 && (
                  <button type="button" onClick={() => goToSlide(slide + 1)} aria-label="Next photo" className="absolute right-2 top-1/2 hidden -translate-y-1/2 cursor-pointer rounded-full bg-white/85 p-1 text-black shadow sm:block">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </>
            )}

            {burst && (
              <Heart
                className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 animate-in zoom-in-50 fade-in fill-white text-white drop-shadow-lg duration-300"
                aria-hidden="true"
              />
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-1 px-2 pt-1.5">
            <button
              type="button"
              onClick={() => void support()}
              disabled={upvoting}
              aria-pressed={supported}
              aria-label={supported ? "You see this too" : "I see this too"}
              className="cursor-pointer rounded-full p-2 transition-transform hover:text-muted-foreground active:scale-90"
            >
              {upvoting ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Heart className={cn("h-6 w-6", supported && "fill-destructive text-destructive")} />
              )}
            </button>
            <button type="button" onClick={() => setCommentsOpen((v) => !v)} aria-label="Comments" aria-expanded={commentsOpen} className="cursor-pointer rounded-full p-2 hover:text-muted-foreground">
              <MessageCircle className="h-6 w-6 -scale-x-100" />
            </button>
            <button type="button" onClick={() => void share()} aria-label="Share this report" className="cursor-pointer rounded-full p-2 hover:text-muted-foreground">
              <Send className="h-6 w-6" />
            </button>
            {onShowOnMap && (
              <button type="button" onClick={() => onShowOnMap(issue)} aria-label="Show on the map" className="cursor-pointer rounded-full p-2 hover:text-muted-foreground">
                <MapPin className="h-6 w-6" />
              </button>
            )}
            {shareNote && <span className="text-xs text-muted-foreground" role="status">{shareNote}</span>}
            <button
              type="button"
              onClick={() => setSaved(toggleSaved(issue.id))}
              aria-pressed={saved}
              aria-label={saved ? "Remove from saved" : "Save this report"}
              className="ml-auto cursor-pointer rounded-full p-2 hover:text-muted-foreground"
            >
              <Bookmark className={cn("h-6 w-6", saved && "fill-foreground")} />
            </button>
          </div>

          <div className="space-y-1.5 px-3 pb-3">
            <p className="text-sm font-semibold">
              {supportCount} {supportCount === 1 ? "neighbour sees" : "neighbours see"} this
            </p>
            {supportError && <p role="alert" className="text-xs text-destructive">{supportError}</p>}

            {photos.length > 0 && (
              <p className="whitespace-pre-wrap text-sm leading-snug">
                <span className="mr-1.5 font-semibold">{CATEGORY_SHORT_LABELS[issue.category]}</span>
                {caption}
                {long && !expanded && (
                  <button type="button" onClick={() => setExpanded(true)} className="ml-1 cursor-pointer text-muted-foreground">
                    more
                  </button>
                )}
              </p>
            )}

            {wasteSla && (
              <div className={cn("rounded-lg border px-3 py-2", isWasteOverdue ? "border-warning/50 bg-warning/10" : "border-border bg-muted/40")}>
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> {WASTE_SLA_HOURS}h collection target</span>
                  <span className="text-muted-foreground">{wasteSla.label}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div className={cn("h-full rounded-full", isWasteOverdue ? "bg-warning" : "bg-primary")} style={{ width: `${wasteSla.progressPercent}%` }} />
                </div>
              </div>
            )}

            {issue.official_notes && (
              <p className="text-sm leading-snug">
                <span className="mr-1.5 inline-flex items-center gap-1 font-semibold text-primary">
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" /> Council
                </span>
                {issue.official_notes}
              </p>
            )}

            <CommentSection issueId={issue.id} variant="post" open={commentsOpen} onOpenChange={setCommentsOpen} />
            {!commentsOpen && !sample && (
              <button
                type="button"
                onClick={() => setCommentsOpen(true)}
                className="block cursor-pointer text-sm text-muted-foreground hover:text-foreground"
              >
                Add a comment...
              </button>
            )}

            <time
              dateTime={issue.created_at}
              title={new Date(issue.created_at).toLocaleString("en-KE")}
              className="block text-[11px] uppercase tracking-wide text-muted-foreground"
            >
              {relativeTime(issue.created_at)} · near {gate.gate.name}
            </time>
          </div>
        </>
      )}
    </article>
  );
});
