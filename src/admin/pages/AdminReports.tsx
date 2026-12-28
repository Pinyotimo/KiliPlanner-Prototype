import type { Issue } from "../../types/issue";
import ReportsWorkspace from "@/features/reports/ReportsWorkspace";

type AdminReportsProps = {
  issues: Issue[];
};

/** Insights from the stored analysis, and the CSV / Google Sheets export. */
export default function AdminReports({ issues }: AdminReportsProps) {
  return <ReportsWorkspace issues={issues} audience="admin" />;
}
