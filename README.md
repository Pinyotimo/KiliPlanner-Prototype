# KiliPlanner

KiliPlanner is a civic infrastructure reporting platform, now set up for
**Nyayo Estate, Embakasi (Nairobi)**. It started as a Kilimani Ward pilot.

## Nyayo Estate launch checklist

1. **Supabase keys on Vercel.** Set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` for Production and Preview, then redeploy.
   Without them the app still opens, but shows labelled sample reports and
   sign-in is switched off.
2. **Database.** In the Supabase SQL editor run `sql/schema.sql` (fresh
   project) or the files in `sql/migrations/` in date order (existing
   project). The last one, `20261228_nyayo_launch.sql`, adds the estate
   boundary check, roles and private contact details.
3. **Auth settings.** Authentication -> URL configuration: set the Site URL
   to the production address and add `https://<your-domain>/**` and the
   Vercel preview pattern to the redirect URLs, so email links and password
   resets come back to the app. Email + password and magic links are used.
4. **First admin.** Sign up in the app, then in the SQL editor:
   `update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}' where email = 'you@example.com';`
   After that an admin can run `select public.set_user_role('person@example.com', 'official');`
5. **Edge function.** Redeploy `supabase/functions/submit-report` so the
   server checks the Nyayo boundary (it used to check Kilimani).
6. **Old rows.** Reports outside the estate (from the Kilimani pilot) are
   hidden in the app and flagged by `issues.inside_estate = false`. Decide
   whether to archive or delete them.
7. **Estate lock, analysis and exports.** Run
   `sql/migrations/20261228_estate_lock_analysis_export.sql` after the
   launch migration. From then on reports go in only through
   `submit_report()`: a signed-in account, a pin inside the estate wall, and
   the reporter's own GPS in or within 150 m of the estate (change it in
   `estate_settings`). Every report is analysed into `report_analysis`.
8. **Google Sheets export (optional).** See "Google Sheets export" below.
   CSV download and "Copy for Sheets" work without it.

### Google Sheets export

The council desk and the admin console ("Insights & export") can write the
analysed reports into one Google Sheet. The key stays on the server.

1. In Google Cloud, create a project (or use one), enable the **Google
   Sheets API**, and create a **service account**. Under Keys, add a JSON key
   and download it.
2. Create the Google Sheet the estate will use. Share it with the service
   account's email (it ends in `iam.gserviceaccount.com`) as **Editor**.
3. In Supabase: Edge Functions -> Secrets, add
   `GOOGLE_SERVICE_ACCOUNT_JSON` (the whole JSON file) and
   `GOOGLE_SHEETS_ID` (the part of the sheet URL between `/d/` and `/edit`).
   Optionally `ALLOWED_ORIGINS`, e.g. `https://kiliplanner1.vercel.app`.
4. Deploy: `supabase functions deploy export-to-sheets`.

Each export rewrites two tabs, **Reports** (one row per report with its
priority, nearest gate, likely duplicate, keywords and council notes) and
**Summary** (counts by status, kind, gate and priority). Reporter names,
emails and GPS are never exported. Cells are written as plain text, so a
description that starts with `=` cannot run as a formula.

### Roles

The app shows three roles. The stored names (in `app_metadata.role`) stay
as they were.

| Shown as | Stored as | Who | Starts on | Can do |
| --- | --- | --- | --- | --- |
| Reporter | `resident` | anyone who signs up (default) | `/app` | report from inside the estate, back and comment, edit or delete own report while unverified |
| Council | `official` | county or estate staff | `/officials` | change status one step at a time, add notes, take or assign reports, insights, CSV / Sheets export. Cannot rewrite a report |
| Admin | `admin` | estate admins | `/planner` | everything council can do, any status, delete, roles (`/planner/roles`), settings |

Roles are read only from `app_metadata` (server-controlled). The database
enforces the same rules: row-level security, `transition_report_state()`,
and the `guard_issue_update` trigger. `set_user_role()` accepts `reporter`,
`council` or `admin`.

### Estate boundary

`src/data/nyayoEstateBoundary.ts` holds the outline of OpenStreetMap
relation 19221296 ("NSSF Nyayo Embakasi"), built from the mapped perimeter
wall and its gates. (c) OpenStreetMap contributors, ODbL 1.0; the map shows
the attribution. It is the best open outline, not a surveyed boundary. The
same ring is used by the browser, the `submit-report` function and the
`nyayo_estate_contains()` SQL function.

Sample mode: add `?demo=1` to any app URL to see labelled sample reports. It lets residents report local issues, view community reports in real time, and gives planners or officials a workspace for monitoring, filtering, exporting, and updating issue progress.

## Current Status

The project has moved beyond the original scaffold. The resident reporting flow, map, feed, analytics, planner console, and officials dashboard are now implemented in the frontend.

At the moment, the app supports these issue categories:

- Water
- Sewage
- Waste
- Environmental pollution
- Road damage
- Encroachment on infrastructure
- Other

## Built Features

Resident-facing app:

- Leaflet map of Nyayo Estate with street, satellite, hybrid and dark layers
- Nyayo Estate boundary (OpenStreetMap) with client, function and database validation
- Report issue flow from map click
- Category selection, description, optional sub-location, reporter name/email, and photo attachment
- Reverse geocoding for detected addresses
- Image compression before upload
- Community issue feed
- Category and status filters
- Issue cards with status, category, location, timestamp, photo, reporter info, comments, and endorsements
- Nearby duplicate detection with an option to endorse an existing report
- Realtime issue updates from Supabase
- Realtime comments per issue
- Analytics/stats panel
- About page

Planner console at `/planner`:

- Supabase auth-based planner login
- Dashboard with report totals and summaries
- Live infrastructure map
- Issue list and search
- Issue detail pages
- Basic status updates
- Analytics page with report trends, category counts, status counts, and hotspots
- CSV export
- Local planner settings
- Realtime/manual refresh option
- New report notifications

Officials dashboard at `/officials`:

- Assigned issue view with fallback to all issues
- Status filtering
- Status counts
- Issue cards
- Status and official notes update flow

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a Supabase project at https://supabase.com.

3. Run the database schema:

   Open the SQL Editor in Supabase and run the contents of `sql/schema.sql`.

   If the project already has the schema, run
   `sql/migrations/20260919_add_second_evidence_angle.sql` before submitting
   reports with two evidence angles.

   For existing planner databases, also run
   `sql/migrations/20260919_fix_planner_status_updates.sql` so authenticated
   planner accounts can call the protected status-transition RPC.

   To enable the full admin status control (unverify, under review, verify,
   resolved, rejected, and corroborated), also run
   `sql/migrations/20260919_allow_admin_status_actions.sql`.

4. Enable Realtime:

   In Supabase, enable Realtime for the `issues` table under Database replication settings.

5. Configure environment variables:

   ```bash
   cp .env.example .env
   ```

   Then fill in:

   ```bash
   VITE_SUPABASE_URL=
   VITE_SUPABASE_ANON_KEY=
   ```

6. Run the app:

   ```bash
   npm run dev
   ```

   The app opens at http://localhost:5173.

### Grant planner access

Planner access requires a Supabase Auth user with the server-controlled
`app_metadata.role` claim set to `admin`. Create the user under
Authentication → Users, then run this in the Supabase SQL Editor, replacing
the email with the planner account email:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
   || jsonb_build_object('role', 'admin')
where email = 'planner@example.com';
```

Sign out of the app and sign in again after changing the role so the session
JWT contains the new claim. Do not put this update in frontend code or expose
a service-role key to the browser.

## Available Routes

- `/` - resident feed, map, report form, filters, analytics, and about page
- `/planner` - planner/admin console
- `/planner/map` - planner live map
- `/planner/issues` - planner issue management
- `/planner/issues/:id` - planner issue details
- `/planner/analytics` - planner analytics
- `/planner/reports` - insights from the stored analysis, CSV and Google Sheets export
- `/planner/roles` - roles and access
- `/planner/settings` - planner preferences
- `/officials` - council desk (reports to work, insights and export, alerts)

## Database Notes

The frontend currently expects more fields and tables than the committed SQL schema defines.

The current `sql/schema.sql` includes the core `issues` table with:

- category
- description
- status
- latitude/longitude
- address
- reporter details
- base64 photo storage
- created timestamp
- public read and insert RLS policies

The app also expects newer capabilities that should be added to the schema:

- `upvotes` on `issues`
- `issue_upvotes` table
- `comments` table
- `assigned_to`
- `official_notes`
- `updated_at`
- extra statuses such as `in_progress` and `closed`
- planner/official update policies

## Recommended Next Steps

1. Update `sql/schema.sql` to match the current frontend features.
2. Add proper RLS policies for comments, upvotes, planner updates, and official updates.
3. Move photos from base64 database storage to Supabase Storage.
4. Add assignment and department workflows.
5. Add resolution timestamps for response-time analytics.
6. Replace or verify the Kilimani boundary with the final official ward boundary if needed.
7. Add tests for report submission, filtering, status updates, and schema-dependent flows.

## Scripts

```bash
npm run dev
npm run build
npm run preview
npm run lint
npm run test:sheets   # Google Sheets helpers (token signing, formula-safe cells)
npm run test:sql      # estate lock and roles, against a local PostgreSQL 16
```
