import { generateKeyPairSync, createVerify } from "node:crypto";
import assert from "node:assert";
// Checks the Google Sheets helpers used by supabase/functions/export-to-sheets:
// the RS256 token signature, formula-safe cells and the sheet layout.
// Run: npm run test:sheets
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const outdir = mkdtempSync(join(tmpdir(), "kili-sheets-"));
await build({ entryPoints: ["supabase/functions/export-to-sheets/sheets.ts"], outfile: join(outdir, "sheets.mjs"), format: "esm", logLevel: "error" });
const { signedAssertion, safeCell, buildSheetValues, summaryValues } = await import(pathToFileURL(join(outdir, "sheets.mjs")).href);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
// Google's JSON keys store the PEM with literal \n escapes
const jwt = await signedAssertion({ client_email: "svc@p.iam.gserviceaccount.com", private_key: pem.replace(/\n/g, "\\n") }, 1000);
const [h, c, sig] = jwt.split(".");
const claims = JSON.parse(Buffer.from(c, "base64url"));
assert.equal(claims.iss, "svc@p.iam.gserviceaccount.com"); assert.equal(claims.exp, 4600);
const v = createVerify("RSA-SHA256"); v.update(`${h}.${c}`);
assert.ok(v.verify(publicKey, Buffer.from(sig, "base64url")), "signature verifies");
assert.equal(safeCell("=HYPERLINK(\"x\")"), "'=HYPERLINK(\"x\")");
assert.equal(safeCell("+254 700"), "'+254 700");
assert.equal(safeCell("normal"), "normal"); assert.equal(safeCell(true), "Yes"); assert.equal(safeCell(3), 3); assert.equal(safeCell(null), "");
const vals = buildSheetValues([{ report_id: "a", description: "@cmd", latitude: -1.3 }]);
assert.equal(vals[0][0], "Report ID"); assert.equal(vals[1][6], "'@cmd"); assert.equal(vals[1][9], -1.3);
const s = summaryValues([{ status: "UNVERIFIED", category: "water", nearest_gate: "Gate A", priority_level: "high" }], { days: 30, category: null, status: null });
assert.equal(s[5][1], 1);
console.log("sheets helpers OK");
