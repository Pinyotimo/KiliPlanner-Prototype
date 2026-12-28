import type { Issue } from "../types/issue";

/**
 * SAMPLE DATA - not real reports.
 *
 * Shown only when the live database cannot be reached (or the build has no
 * Supabase keys), so the map, feed and charts can still be tried. Every
 * record is marked: the id starts with "sample-", the description says it
 * is a sample, and the app shows a banner while these are on screen.
 * Positions were checked to fall inside the estate boundary.
 */
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

const base = {
  address: "Nyayo Estate, Embakasi",
  accuracy_meters: 12,
  sub_detail: null,
  reporter_name: null,
  reporter_email: null,
  photo_base64: null,
} as const;

export const SAMPLE_ISSUES: Issue[] = [
  { ...base, id: "sample-1", category: "water", status: "UNVERIFIED", lat: -1.3045, lng: 36.908, created_at: hoursAgo(3), upvotes: 4, description: "Sample report: water pipe leaking onto the footpath." },
  { ...base, id: "sample-2", category: "waste", status: "UNDER_REVIEW", lat: -1.306, lng: 36.9065, created_at: hoursAgo(20), upvotes: 2, description: "Sample report: rubbish not collected this week." },
  { ...base, id: "sample-3", category: "road_damage", status: "VERIFIED", lat: -1.303, lng: 36.911, created_at: hoursAgo(50), upvotes: 6, description: "Sample report: pothole on the internal road." },
  { ...base, id: "sample-4", category: "drainage", status: "CORROBORATED", lat: -1.3075, lng: 36.906, created_at: hoursAgo(30), upvotes: 3, description: "Sample report: blocked drain floods after rain." },
  { ...base, id: "sample-5", category: "security", status: "UNVERIFIED", lat: -1.309, lng: 36.9075, created_at: hoursAgo(5), upvotes: 1, is_security_alert: true, description: "Sample report: street light out, area is dark at night." },
  { ...base, id: "sample-6", category: "sewage", status: "RESOLVED", lat: -1.311, lng: 36.907, created_at: hoursAgo(120), upvotes: 5, description: "Sample report: manhole overflowing (now fixed)." },
  { ...base, id: "sample-7", category: "green_project", status: "UNVERIFIED", lat: -1.3125, lng: 36.908, created_at: hoursAgo(70), upvotes: 7, description: "Sample proposal: plant trees along the open strip." },
  { ...base, id: "sample-8", category: "pollution", status: "UNDER_REVIEW", lat: -1.314, lng: 36.9085, created_at: hoursAgo(10), upvotes: 2, description: "Sample report: burning rubbish near the wall." },
  { ...base, id: "sample-9", category: "water", status: "RESOLVED", lat: -1.307, lng: 36.9095, created_at: hoursAgo(200), upvotes: 3, description: "Sample report: no water pressure in the evenings (now fixed)." },
  { ...base, id: "sample-10", category: "other", status: "REJECTED", lat: -1.31, lng: 36.906, created_at: hoursAgo(90), upvotes: 0, description: "Sample report: duplicate of an earlier report." },
];

export const isSampleIssue = (issue: Pick<Issue, "id">) =>
  String(issue.id).startsWith("sample-");
