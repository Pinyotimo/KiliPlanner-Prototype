import { supabase } from "@/lib/supabaseClient";
import type { Issue } from "@/types/issue";
import type { IssueStatus } from "@/types/issue";
import { normalizeIssue } from "@/types/issue";

/** Every report council can see. The desk splits it into "mine" and the rest. */
export async function getAssignedIssues(_officialId?: string) {
  const { data, error } = await supabase
    .from("issues")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching issues:", error);
    throw error;
  }

  return (data as Issue[]).map(normalizeIssue);
}

/**
 * Save council's work on a report.
 *
 * A status change goes through transition_report_state(), which checks the
 * allowed next step for the role and writes the audit trail. Notes and the
 * assignee are plain columns council may change (the update guard in the
 * database refuses anything else).
 */
export async function updateIssueStatus(
  issueId: string | number,
  status: IssueStatus,
  officialNotes?: string,
  options: { currentStatus?: IssueStatus; assignTo?: string | null } = {},
) {
  if (options.currentStatus && status !== options.currentStatus) {
    const { error: transitionError } = await supabase.rpc("transition_report_state", {
      target_report_id: issueId,
      next_state: status,
      transition_reason: officialNotes?.trim() || null,
    });
    if (transitionError) throw transitionError;
  }

  const patch: Record<string, unknown> = {
    official_notes: officialNotes?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  if (options.assignTo !== undefined) patch.assigned_to = options.assignTo;

  const { data, error } = await supabase
    .from("issues")
    .update(patch)
    .eq("id", issueId)
    .select()
    .single();

  if (error) {
    console.error("Error updating issue:", error.message, error.details);
    throw error;
  }

  return data as Issue | null;
}

// Add an official update comment to the issue
export async function addOfficialComment(
  issueId: string | number,
  authorId: string,
  commentText: string,
) {
  const { data, error } = await supabase
    .from("comments")
    .insert([
      {
        issue_id: issueId,
        user_id: authorId,
        content: commentText,
        is_official: true,
        created_at: new Date().toISOString(),
      },
    ])
    .select()
    .single();

  if (error) {
    console.error(
      "Error adding official comment:",
      error.message,
      error.details,
    );
    throw error;
  }

  return data;
}