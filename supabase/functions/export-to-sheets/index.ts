// export-to-sheets: write Nyayo Estate reports, with their stored analysis,
// into a Google Sheet. Council and admin only.
//
// Who may call it is decided by the database: the function calls
// export_reports() with the caller's own token, and that SQL function
// refuses anyone who is not council or admin. Reporter names, emails and
// GPS are never in the rows.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   GOOGLE_SERVICE_ACCOUNT_JSON  the whole JSON key of a Google Cloud service account
//   GOOGLE_SHEETS_ID             the id in the sheet's URL, /spreadsheets/d/<id>/edit
//   ALLOWED_ORIGINS              optional, comma-separated, e.g. https://kiliplanner1.vercel.app
// Share the sheet with the service account's email as Editor.
//
// Deploy: supabase functions deploy export-to-sheets

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { accessTokenFor, buildSheetValues, summaryValues, type ServiceAccount } from "./sheets.ts";

const DEFAULT_ORIGINS = ["https://kiliplanner1.vercel.app", "http://localhost:5173", "http://localhost:4173"];

function corsHeaders(request: Request): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const origins = allowed.length ? allowed : DEFAULT_ORIGINS;
  const origin = request.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": origins.includes(origin) ? origin : origins[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

const CATEGORIES = new Set([
  "security", "water", "sewage", "waste", "pollution", "road_damage", "construction",
  "land_planning", "drainage", "encroachment", "green_project", "other",
]);
const STATUSES = new Set(["UNVERIFIED", "UNDER_REVIEW", "CORROBORATED", "REJECTED", "VERIFIED", "RESOLVED"]);

Deno.serve(async (request) => {
  const headers = corsHeaders(request);
  const reply = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = request.headers.get("Authorization");
  if (!supabaseUrl || !anonKey) return reply({ error: "Server is not configured." }, 500);
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "Sign in with a council or admin account." }, 401);

  const keyJson = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
  const spreadsheetId = Deno.env.get("GOOGLE_SHEETS_ID");
  if (!keyJson || !spreadsheetId) {
    return reply({ error: "Google Sheets export is not set up yet.", setupNeeded: true }, 503);
  }

  let body: { days?: number | null; category?: string | null; status?: string | null } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const days = typeof body.days === "number" && body.days > 0 && body.days <= 3650 ? Math.floor(body.days) : null;
  const category = body.category && CATEGORIES.has(body.category) ? body.category : null;
  const status = body.status && STATUSES.has(body.status) ? body.status : null;

  // Runs as the caller, so the database's own role check applies.
  const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: rows, error } = await client.rpc("export_reports", {
    p_from: days ? new Date(Date.now() - days * 86400000).toISOString() : null,
    p_to: null,
    p_category: category,
    p_status: status,
  });
  if (error) {
    const forbidden = /council or admin/i.test(error.message);
    return reply({ error: forbidden ? "Only council and admin accounts can export." : "The reports could not be read." }, forbidden ? 403 : 500);
  }

  let account: ServiceAccount;
  try {
    account = JSON.parse(keyJson);
  } catch {
    return reply({ error: "The Google service account key is not valid JSON.", setupNeeded: true }, 500);
  }

  try {
    const token = await accessTokenFor(account);
    const api = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
    const google = async (path: string, init: RequestInit = {}) => {
      const response = await fetch(`${api}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Google Sheets ${response.status}: ${text.slice(0, 300)}`);
      }
      return response.json();
    };

    // Make sure the two tabs exist.
    const meta = await google("?fields=sheets.properties.title");
    const titles = new Set<string>((meta.sheets ?? []).map((sheet: { properties: { title: string } }) => sheet.properties.title));
    const missing = ["Reports", "Summary"].filter((title) => !titles.has(title));
    if (missing.length) {
      await google(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
      });
    }

    const values = buildSheetValues(rows ?? []);
    const summary = summaryValues(rows ?? [], { days, category, status });

    await google(`/values/${encodeURIComponent("Reports!A:Z")}:clear`, { method: "POST", body: "{}" });
    await google(`/values/${encodeURIComponent("Summary!A:Z")}:clear`, { method: "POST", body: "{}" });
    // RAW: Google stores every cell as typed, so nothing is run as a formula.
    await google(`/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({
        valueInputOption: "RAW",
        data: [
          { range: "Reports!A1", values },
          { range: "Summary!A1", values: summary },
        ],
      }),
    });

    return reply({
      rows: (rows ?? []).length,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    });
  } catch (cause) {
    console.error("export-to-sheets failed", cause);
    const message = cause instanceof Error ? cause.message : String(cause);
    const permission = /\b(403|404)\b/.test(message);
    return reply(
      {
        error: permission
          ? "Google refused the sheet. Share it with the service account's email as Editor, and check GOOGLE_SHEETS_ID."
          : "Google Sheets did not accept the export. Try again in a minute.",
        setupNeeded: permission,
      },
      502,
    );
  }
});
