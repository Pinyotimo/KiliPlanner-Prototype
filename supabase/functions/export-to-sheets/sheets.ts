// Pure helpers for export-to-sheets, kept free of Deno APIs so they can be
// tested under Node (see sheets.test.mjs).

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export type ExportRow = Record<string, unknown>;

export const COLUMNS: [string, string][] = [
  ["report_id", "Report ID"],
  ["reported_at", "Reported at"],
  ["category", "Category"],
  ["status", "Status"],
  ["priority_level", "Priority"],
  ["priority_score", "Priority score"],
  ["description", "Description"],
  ["landmark", "Landmark"],
  ["address", "Address"],
  ["latitude", "Latitude"],
  ["longitude", "Longitude"],
  ["nearest_gate", "Nearest gate"],
  ["gate_distance_m", "Metres to gate"],
  ["support_count", "Neighbours backing"],
  ["nearby_open_count", "Open reports within 100 m"],
  ["likely_duplicate_of", "Likely duplicate of"],
  ["has_photo", "Has photo"],
  ["keywords", "Keywords"],
  ["urgency_terms", "Urgency words"],
  ["assigned_to_email", "Assigned to"],
  ["council_notes", "Council notes"],
  ["last_updated", "Last updated"],
  ["resolved_at", "Resolved at"],
  ["hours_to_resolve", "Hours to resolve"],
  ["inside_estate", "Inside estate"],
];

/** Plain-text cell. A leading = + - @ is prefixed so no sheet reads it as a formula. */
export function safeCell(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  const text = String(value).replace(/\r\n?/g, "\n").slice(0, 49000);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function buildSheetValues(rows: ExportRow[]): (string | number)[][] {
  return [COLUMNS.map(([, label]) => label), ...rows.map((row) => COLUMNS.map(([key]) => safeCell(row[key])))];
}

export function summaryValues(
  rows: ExportRow[],
  filters: { days: number | null; category: string | null; status: string | null },
): (string | number)[][] {
  const count = (key: string) => {
    const map = new Map<string, number>();
    for (const row of rows) {
      const value = String(row[key] ?? "Unknown");
      map.set(value, (map.get(value) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const out: (string | number)[][] = [
    ["KiliPlanner, Nyayo Estate: report export"],
    ["Written at", new Date().toISOString()],
    ["Period", filters.days ? `Last ${filters.days} days` : "All time"],
    ["Kind", filters.category ?? "All"],
    ["Status", filters.status ?? "All"],
    ["Reports", rows.length],
    [],
  ];
  for (const [key, title] of [["status", "By status"], ["category", "By kind"], ["nearest_gate", "By nearest gate"], ["priority_level", "By priority"]] as const) {
    out.push([title, "Reports"]);
    for (const [value, n] of count(key)) out.push([safeCell(value), n]);
    out.push([]);
  }
  return out;
}

function base64url(bytes: Uint8Array | string): string {
  const binary = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): Uint8Array {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** A signed RS256 JWT for Google's OAuth token endpoint. */
export async function signedAssertion(account: ServiceAccount, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: account.token_uri ?? "https://oauth2.googleapis.com/token",
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  };
  const encoder = new TextEncoder();
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(unsigned)));
  return `${unsigned}.${base64url(signature)}`;
}

export async function accessTokenFor(account: ServiceAccount): Promise<string> {
  if (!account.client_email || !account.private_key) throw new Error("Service account key is missing client_email or private_key.");
  const assertion = await signedAssertion(account);
  const response = await fetch(account.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`Google token ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token response had no access_token.");
  return json.access_token;
}
