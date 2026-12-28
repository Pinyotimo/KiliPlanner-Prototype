import { updateIssueStatus as persistIssueStatus } from "./officialQueries";
import type { IssueStatus } from "@/types/issue";

export async function updateOfficialIssueStatus(
  issueId: string,
  status: IssueStatus,
  officialNotes: string,
  options: { currentStatus?: IssueStatus; assignTo?: string | null } = {},
) {
  return persistIssueStatus(issueId, status, officialNotes, options);
}
