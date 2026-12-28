import { useEffect, useState } from "react";
import { usePlannerSession, useRoute } from "../lib/plannerAccess";
import AdminLayout from "../components/AdminLayout";
import AdminDashboard from "./AdminDashboard";
import AdminIssues from "./AdminIssues";
import AdminMap from "./AdminMap";
import AdminIssueDetails from "./AdminIssueDetails";
import AdminAnalytics from "./AdminAnalytics";
import AdminNotifications from "./AdminNotifications";
import AdminReports from "./AdminReports";
import AdminRoles from "./AdminRoles";
import AdminSettings from "./AdminSettings";
import AdminAuditLog from "./AdminAuditLog";
import AdminHealth from "./AdminHealth";
import AdminStatus from "./AdminStatus";
import { useIssues } from "../../features/resident/hooks/useIssues";
import { getPlannerSettings } from "../lib/plannerSettings";
import { canonicalStatusFilter, type PlannerStatusFilter } from "../lib/plannerStatus";
import PageSkeleton from "../../components/PageSkeleton";
import {
  getPlannerNotificationIds,
  setPlannerNotificationIds,
} from "../../lib/notificationStorage";

function routeTitle(pathname: string): string {
  if (pathname === "/planner/map") return "Live Infrastructure Map";
  if (pathname === "/planner/issues") return "Issue Management";
  if (pathname.startsWith("/planner/issues/")) return "Issue Details";
  if (pathname === "/planner/status") return "Status board";
  if (pathname === "/planner/analytics") return "Analytics and Insights";
  if (pathname === "/planner/notifications") return "Notifications";
  if (pathname === "/planner/reports") return "Insights & export";
  if (pathname === "/planner/roles") return "Roles and access";
  if (pathname === "/planner/audit") return "Audit Log";
  if (pathname === "/planner/health") return "System Health";
  if (pathname === "/planner/settings") return "Planner Settings";
  return "Admin Dashboard";
}

/**
 * The status a list view should open on, taken from the URL.
 *
 * "?" with an unknown or missing status falls back to "all" rather than to
 * a guess - a link that points at a state the data does not have must not
 * silently filter to something else.
 */
function statusFromSearch(search: string): PlannerStatusFilter {
  const value = new URLSearchParams(search).get("status");
  return value ? canonicalStatusFilter(value) : "all";
}

export default function PlannerConsole() {
  const { pathname, search } = useRoute();
  const { session, loading: sessionLoading, authState } = usePlannerSession();
  if (sessionLoading)
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-primary-foreground">
        Checking planner access...
      </div>
    );
  // The route is wrapped in <RequireRole roles={["admin"]}> in App.tsx; this
  // second check keeps the console closed if it is ever mounted elsewhere.
  if (!session || authState.state !== "ADMIN") {
    window.location.replace("/login?next=%2Fplanner");
    return null;
  }

  return (
    <AuthenticatedPlannerConsole pathname={pathname} search={search} />
  );
}

function AuthenticatedPlannerConsole({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}) {
  const settings = getPlannerSettings();
  const effectivePathname =
    pathname === "/planner" && settings.defaultMapView === "map"
      ? "/planner/map"
      : pathname;
  const {
    allIssues,
    realtimeStatus,
    realtimeVersion,
    newIssue,
    loading,
    error,
    refreshing,
    refresh,
    dataSource,
    outsideEstateCount,
  } = useIssues({ realtimeEnabled: settings.refreshBehavior === "realtime" });
  const [searchTerm, setSearchTerm] = useState("");
  const [notification, setNotification] = useState<string | null>(null);
  const [newIssueNotifications, setNewIssueNotifications] = useState<
    typeof allIssues
  >([]);

  useEffect(() => {
    const storedIds = new Set(getPlannerNotificationIds());
    if (storedIds.size === 0) return;
    setNewIssueNotifications(
      allIssues.filter((issue) => storedIds.has(issue.id)),
    );
  }, [allIssues]);

  useEffect(() => {
    if (!newIssue) return;
    setNewIssueNotifications((current) => {
      const next = current.some((issue) => issue.id === newIssue.id)
        ? current
        : [newIssue, ...current].slice(0, 10);
      setPlannerNotificationIds(next.map((issue) => issue.id));
      return next;
    });
    setNotification("New infrastructure report received.");
    const timer = window.setTimeout(() => setNotification(null), 4000);
    return () => window.clearTimeout(timer);
  }, [newIssue]);

  function markNotificationsRead() {
    setNewIssueNotifications([]);
    setPlannerNotificationIds([]);
  }

  function markNotificationRead(issueId: string) {
    setNewIssueNotifications((current) => {
      const next = current.filter((issue) => issue.id !== issueId);
      setPlannerNotificationIds(next.map((issue) => issue.id));
      return next;
    });
  }

  function handleRefresh() {
    refresh();
    setNotification("Updated just now.");
    window.setTimeout(() => setNotification(null), 4000);
  }

  useEffect(() => {
    function handleNotification(event: Event) {
      const detail = (event as CustomEvent<{ message: string }>).detail;
      setNotification(detail.message);
      window.setTimeout(() => setNotification(null), 4000);
    }
    window.addEventListener("planner-notification", handleNotification);
    return () =>
      window.removeEventListener("planner-notification", handleNotification);
  }, []);

  const issueId = pathname.startsWith("/planner/issues/")
    ? pathname.slice("/planner/issues/".length)
    : "";
  let page = loading ? (
    <PageSkeleton variant="planner" />
  ) : error ? (
    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-12 text-center text-sm text-destructive">
      {error}
    </div>
  ) : (
    <AdminDashboard issues={allIssues} />
  );
  if (!loading && !error) {
    if (effectivePathname === "/planner/map")
      page = <AdminMap issues={allIssues} />;
    else if (effectivePathname === "/planner/issues")
      page = (
        <AdminIssues
          searchTerm={searchTerm}
          refreshKey={realtimeVersion}
          initialStatus={statusFromSearch(search)}
        />
      )
    else if (effectivePathname === "/planner/status")
      page = <AdminStatus issues={allIssues} />;
    else if (effectivePathname.startsWith("/planner/issues/"))
      page = (
        <AdminIssueDetails
          issue={allIssues.find((issue) => issue.id === issueId)}
        />
      );
    else if (effectivePathname === "/planner/analytics")
      page = <AdminAnalytics issues={allIssues} />;
    else if (effectivePathname === "/planner/notifications")
      page = (
        <AdminNotifications
          issues={allIssues}
          unreadIssues={newIssueNotifications}
          onMarkAllRead={markNotificationsRead}
          onMarkRead={markNotificationRead}
        />
      );
    else if (effectivePathname === "/planner/reports")
      page = <AdminReports issues={allIssues} />;
    else if (effectivePathname === "/planner/audit")
      page = <AdminAuditLog />;
    else if (effectivePathname === "/planner/health")
      page = <AdminHealth issues={allIssues} />;
    else if (effectivePathname === "/planner/roles")
      page = <AdminRoles />;
    else if (effectivePathname === "/planner/settings")
      page = <AdminSettings />;
  }

  return (
    <>
      <AdminLayout
        title={
          effectivePathname === "/planner"
            ? "Dashboard"
            : effectivePathname === "/planner/map"
              ? "Live Map"
              : effectivePathname === "/planner/issues"
                ? "Issues"
                : effectivePathname === "/planner/analytics"
                  ? "Analytics"
                  : effectivePathname === "/planner/notifications"
                    ? "Notifications"
                    : effectivePathname === "/planner/reports"
                      ? "Insights & export"
                      : effectivePathname === "/planner/settings"
                        ? "Settings"
                        : routeTitle(effectivePathname)
        }
        showBreadcrumb={
          effectivePathname !== "/planner" &&
          effectivePathname !== "/planner/map" &&
          effectivePathname !== "/planner/issues" &&
          effectivePathname !== "/planner/status" &&
          effectivePathname !== "/planner/analytics" &&
          effectivePathname !== "/planner/notifications" &&
          effectivePathname !== "/planner/reports" &&
          effectivePathname !== "/planner/roles" &&
          effectivePathname !== "/planner/settings"
        }
        realtimeStatus={realtimeStatus}
        showSearch={effectivePathname === "/planner/issues"}
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        notifications={newIssueNotifications}
        onNotificationsRead={markNotificationsRead}
        onNotificationRead={markNotificationRead}
      >
        {(dataSource === "sample" || outsideEstateCount > 0) && (
          <div role="status" className="mb-4 space-y-1 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
            {dataSource === "sample" && (
              <p>
                <strong>Sample data.</strong> The live database could not be reached, so these are example reports, not real ones.
              </p>
            )}
            {outsideEstateCount > 0 && (
              <p>
                <strong>{outsideEstateCount} older {outsideEstateCount === 1 ? "report is" : "reports are"} outside Nyayo Estate</strong> (for
                example from the earlier Kilimani pilot) and {outsideEstateCount === 1 ? "is" : "are"} hidden from every view. Review them in the
                database before launch.
              </p>
            )}
          </div>
        )}
        {page}
      </AdminLayout>
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-xl"
        >
          {notification}
        </div>
      )}
    </>
  );
}
