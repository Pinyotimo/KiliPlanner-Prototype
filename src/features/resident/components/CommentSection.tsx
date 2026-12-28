import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MessageSquare, Send, User, Loader2 } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import type { Comment } from "../../../types/issue";
import { relativeTime } from "../../../lib/relativeTime";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";

interface CommentSectionProps {
  issueId: string;
  /** "post" is the feed's photo-post layout: inline lines, no box. */
  variant?: "card" | "post";
  /** Controlled open state, so the post's comment button can open it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export default function CommentSection(props: CommentSectionProps) {
  if (String(props.issueId).startsWith("sample-")) {
    return (
      <p className="text-xs text-muted-foreground">Comments are turned off on sample reports.</p>
    );
  }
  return <LiveCommentSection {...props} />;
}

function LiveCommentSection({ issueId, variant = "card", open, onOpenChange }: CommentSectionProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [openLocal, setOpenLocal] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const showComments = open ?? openLocal;
  const setShowComments = (next: boolean) => {
    setOpenLocal(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    let isMounted = true;

    // Fetch comments immediately on mount to keep count accurate
    async function fetchComments() {
      const { data, error } = await supabase
        .from("comments")
        .select("*")
        .eq("issue_id", issueId)
        .order("created_at", { ascending: true });

      if (isMounted) {
        setLoading(false);
        if (!error && data) {
          setComments(data as Comment[]);
        }
      }
    }

    fetchComments();

    // Subscribe to real-time comment additions
    const channel = supabase
      .channel(`comments-${issueId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "comments",
          filter: `issue_id=eq.${issueId}`,
        },
        (payload) => {
          const incoming = payload.new as Comment;
          setComments((prev) =>
            prev.some((comment) => comment.id === incoming.id)
              ? prev
              : [...prev, incoming],
          );
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(channel);
    };
  }, [issueId]);

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;

    setSubmitting(true);
    setPostError(null);

    const { data, error } = await supabase.functions.invoke("add-comment", {
      body: {
        issueId,
        content: newComment.trim(),
      },
    });

    setSubmitting(false);

    if (!error) {
      setNewComment("");
      if (data?.comment) {
        setComments((current) =>
          current.some((comment) => comment.id === data.comment.id)
            ? current
            : [...current, data.comment as Comment],
        );
      }
    } else {
      console.error("Error adding comment:", error.message);
      setPostError("Your comment was not posted. Sign in with a verified account and try again.");
    }
  }

  if (variant === "post") {
    return (
      <div className="space-y-1.5">
        {!loading && comments.length > 0 && !showComments && (
          <button
            type="button"
            onClick={() => setShowComments(true)}
            className="cursor-pointer text-sm text-muted-foreground hover:text-foreground"
          >
            View {comments.length === 1 ? "1 comment" : `all ${comments.length} comments`}
          </button>
        )}
        {showComments && (
          <div className="space-y-1.5">
            {comments.length === 0 && !loading && (
              <p className="text-sm text-muted-foreground">No comments yet.</p>
            )}
            <ul className="max-h-56 space-y-1.5 overflow-y-auto">
              {comments.map((comment) => (
                <li key={comment.id} className="text-sm leading-snug text-foreground">
                  <span className="mr-1.5 font-semibold">
                    {comment.author_name || "Neighbour"}
                    {comment.is_official && (
                      <span className="ml-1 rounded bg-primary/15 px-1 py-px text-[10px] font-semibold text-primary">Council</span>
                    )}
                  </span>
                  {comment.content}
                  <span className="ml-2 text-[11px] text-muted-foreground">{relativeTime(comment.created_at)}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setShowComments(false)}
              className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
            >
              Hide comments
            </button>
          </div>
        )}
        {showComments && (
          <form onSubmit={handleAddComment} className="flex items-center gap-2 border-t border-border pt-2">
            <label className="sr-only" htmlFor={`comment-${issueId}`}>Add a comment</label>
            <input
              id={`comment-${issueId}`}
              type="text"
              placeholder="Add a comment..."
              value={newComment}
              maxLength={500}
              autoFocus
              onChange={(e) => setNewComment(e.target.value)}
              className="min-w-0 flex-1 bg-transparent py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={submitting || !newComment.trim()}
              className="cursor-pointer text-sm font-semibold text-primary disabled:cursor-default disabled:opacity-40"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Posting" /> : "Post"}
            </button>
          </form>
        )}
        {postError && <p role="alert" className="text-xs text-destructive">{postError}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 border-t border-border pt-3">
      {/* Toggle Button with Live Count */}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setShowComments(!showComments)}
        className="h-7 cursor-pointer gap-1.5 p-0 text-xs text-muted-foreground hover:bg-transparent hover:text-foreground"
      >
        <MessageSquare className="h-3.5 w-3.5" />
        {showComments
          ? "Hide Comments"
          : loading
          ? "Comments (...)"
          : `Comments (${comments.length})`}
      </Button>

      {/* Expanded Comment Box */}
      <AnimatePresence>
        {showComments && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="mt-2 space-y-3 rounded-lg border border-border bg-muted/40 p-3">
              {/* Comments List */}
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Loading comments...</span>
                </div>
              ) : comments.length === 0 ? (
                <p className="text-[11px] italic text-muted-foreground">
                  No comments yet. Be the first to comment!
                </p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {comments.map((comment) => (
                    <motion.div
                      key={comment.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-1 rounded-md border border-border bg-card p-2 text-xs shadow-soft"
                    >
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
                          <User className="h-3 w-3 text-muted-foreground" />
                          {comment.author_name}
                        </span>
                        <span className="text-[10px]">
                          {relativeTime(comment.created_at)}
                        </span>
                      </div>
                      <p className="leading-relaxed text-foreground">
                        {comment.content}
                      </p>
                    </motion.div>
                  ))}
                </div>
              )}

              {/* Add Comment Form */}
              <form
                onSubmit={handleAddComment}
                className="space-y-2 border-t border-border pt-2"
              >
                <Input
                  type="text"
                  placeholder="Write a comment..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="h-8 w-full text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting || !newComment.trim()}
                  className="h-8 w-full cursor-pointer gap-1.5 text-xs font-medium"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Posting...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Post Comment
                    </>
                  )}
                </Button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
