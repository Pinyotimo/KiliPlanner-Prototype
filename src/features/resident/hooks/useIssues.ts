import { useState, useEffect, useCallback } from "react";
import { isSupabaseConfigured, supabase } from "../../../lib/supabaseClient";
import { SAMPLE_ISSUES } from "../../../data/sampleIssues";
import { isInsideEstate } from "../../../lib/estate";
import type { Issue, IssueCategory, IssueStatus } from "../../../types/issue";
import { deleteIssue as deleteIssueRecord } from "../lib/deleteIssue";
import { editIssue } from "../lib/editIssue";

interface UseIssuesOptions {
  realtimeEnabled?: boolean;
  /**
   * Keep reports whose pin is outside the estate. Residents never see them;
   * the planner console does, flagged, so old or stray records can be
   * cleaned up rather than silently disappearing.
   */
  includeOutsideEstate?: boolean;
}

/** Where the reports on screen came from. */
export type IssueDataSource = "live" | "cache" | "sample";

const CACHE_KEY = "kiliplanner_nyayo_issues_cache";
const forceSample = () =>
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("demo") === "1";

export function useIssues({
  realtimeEnabled = true,
  includeOutsideEstate = false,
}: UseIssuesOptions = {}) {
  // 1. Initialize state from LocalStorage for instant rendering
  const [issues, setIssues] = useState<Issue[]>(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      return cached ? JSON.parse(cached) : [];
    } catch (e) {
      console.error("Failed to parse cached issues", e);
      return [];
    }
  });

  const [selectedCategory, setSelectedCategory] = useState<IssueCategory | "all">("all");
  const [selectedStatus, setSelectedStatus] = useState<IssueStatus | "all">("all");
  
  // 2. Only show loading screen if there is no cached data
  const [loading, setLoading] = useState<boolean>(() => {
    return !localStorage.getItem(CACHE_KEY);
  });
  const [error, setError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<IssueDataSource>(() =>
    localStorage.getItem(CACHE_KEY) ? "cache" : "live",
  );

  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const [realtimeVersion, setRealtimeVersion] = useState<number>(0);
  const [newIssue, setNewIssue] = useState<Issue | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [refreshVersion, setRefreshVersion] = useState<number>(0);

  // 3. Keep cache continuously in sync with any state changes
  useEffect(() => {
    // Never save sample reports as if they were the estate's records.
    const real = issues.filter((issue) => !String(issue.id).startsWith("sample-"));
    if (real.length > 0) {
      localStorage.setItem(CACHE_KEY, JSON.stringify(real));
    }
  }, [issues]);

  const fetchIssues = useCallback(async () => {
    setError(null);

    if (!isSupabaseConfigured || forceSample()) {
      setIssues(SAMPLE_ISSUES);
      setDataSource("sample");
      setLoading(false);
      return;
    }

    // Give up after 8 seconds: a paused or unreachable database otherwise
    // leaves people on a loading skeleton for half a minute.
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const { data, error: supabaseError } = await supabase
      .from("issues")
      .select("*")
      .order("created_at", { ascending: false })
      .abortSignal(controller.signal);
    window.clearTimeout(timer);

    if (supabaseError) {
      console.error("Error fetching issues:", supabaseError);
      setError(
        "We could not reach the live reports, so you are seeing the last saved copy or sample reports.",
      );
      // Keep a real saved copy if there is one; otherwise show labelled samples.
      setIssues((current) => {
        const real = current.filter((issue) => !String(issue.id).startsWith("sample-"));
        if (real.length > 0) {
          setDataSource("cache");
          return real;
        }
        setDataSource("sample");
        return SAMPLE_ISSUES;
      });
    } else if (data) {
      setIssues(data as Issue[]);
      localStorage.setItem(CACHE_KEY, JSON.stringify(data)); // Force cache update
      setLastUpdatedAt(new Date().toISOString());
      setDataSource("live");
    }

    setLoading(false); // Clear loading state silently
  }, []);

  useEffect(() => {
    fetchIssues();
  }, [fetchIssues, refreshVersion]);

  useEffect(() => {
    function handleLocalIssueUpdate(event: Event) {
      const detail = (event as CustomEvent<{ id: string; status: IssueStatus }>).detail;
      setIssues((current) =>
        current.map((issue) =>
          issue.id === detail.id ? { ...issue, status: detail.status } : issue,
        ),
      );
      setLastUpdatedAt(new Date().toISOString());
      setRealtimeVersion((v) => v + 1);
    }

    window.addEventListener("planner-issue-updated", handleLocalIssueUpdate);

    if (!realtimeEnabled || !isSupabaseConfigured || forceSample()) {
      setRealtimeStatus("offline");
      return () => {
        window.removeEventListener("planner-issue-updated", handleLocalIssueUpdate);
      };
    }

    setRealtimeStatus("connecting");

    const channel = supabase
      .channel("realtime-issues")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "issues" },
        (payload) => {
          const inserted = payload.new as Issue;
          setIssues((current) => [inserted, ...current]);
          setNewIssue(inserted);
          setRealtimeVersion((v) => v + 1);
          setLastUpdatedAt(new Date().toISOString());
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "issues" },
        (payload) => {
          const updated = payload.new as Partial<Issue> & { id: string };
          setIssues((current) =>
            current.map((item) => {
              if (item.id === updated.id) {
                return {
                  ...item,
                  ...updated,
                  photo_base64: updated.photo_base64 ?? item.photo_base64,
                };
              }
              return item;
            }),
          );
          setRealtimeVersion((v) => v + 1);
          setLastUpdatedAt(new Date().toISOString());
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "issues" },
        (payload) => {
          const deleted = payload.old as { id: string };
          setIssues((current) => current.filter((item) => item.id !== deleted.id));
          setRealtimeVersion((v) => v + 1);
          setLastUpdatedAt(new Date().toISOString());
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("live");
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setRealtimeStatus("offline");
        }
      });

    return () => {
      window.removeEventListener("planner-issue-updated", handleLocalIssueUpdate);
      supabase.removeChannel(channel);
    };
  }, [realtimeEnabled]);

  const updateIssue = async (issueId: string, updates: Partial<Issue>) => {
    if (!issueId.startsWith("sample-")) await editIssue(issueId, updates);
    setIssues((current) =>
      current.map((item) => (item.id === issueId ? { ...item, ...updates } : item)),
    );
  };

  const deleteIssue = async (issueId: string) => {
    if (!issueId.startsWith("sample-")) await deleteIssueRecord(issueId);
    setIssues((current) => current.filter((item) => item.id !== issueId));
  };

  const refresh = useCallback(() => {
    setRefreshing(true);
    setRefreshVersion((v) => v + 1);
    window.setTimeout(() => setRefreshing(false), 500);
  }, []);

  const scopedIssues = includeOutsideEstate
    ? issues
    : issues.filter(isInsideEstate);
  const outsideEstateCount = issues.length - issues.filter(isInsideEstate).length;

  const filteredIssues = scopedIssues.filter((issue) => {
    const matchesCategory = selectedCategory === "all" || issue.category === selectedCategory;
    const matchesStatus = selectedStatus === "all" || issue.status === selectedStatus;
    return matchesCategory && matchesStatus;
  });

  return {
    issues: filteredIssues,
    allIssues: scopedIssues,
    outsideEstateCount,
    dataSource,
    loading,
    error,
    realtimeStatus,
    realtimeVersion,
    newIssue,
    lastUpdatedAt,
    refreshing,
    refresh,
    selectedCategory,
    setSelectedCategory,
    selectedStatus,
    setSelectedStatus,
    refetch: fetchIssues,
    updateIssue,
    deleteIssue,
    setIssues,
  };
}