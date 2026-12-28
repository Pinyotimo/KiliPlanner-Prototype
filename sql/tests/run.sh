#!/bin/sh
# Runs the estate-lock checks against a throwaway local PostgreSQL 16 database.
# Needs psql and a server you can reach, e.g. PGHOST=/tmp PGPORT=5544 PGUSER=postgres.
# Usage: npm run test:sql   (creates and drops the database "kili_test")
set -e
cd "$(dirname "$0")/../.."
psql -q -c "drop database if exists kili_test" -c "create database kili_test"
for role in anon authenticated service_role; do
  psql -q -d kili_test -c "do \$\$ begin create role $role nologin; exception when duplicate_object then null; end \$\$"
done
grep -v "^create role" sql/tests/supabase_stubs.sql | psql -q -d kili_test -v ON_ERROR_STOP=1 -f -
psql -q -d kili_test -f sql/schema.sql >/dev/null 2>&1 || true
# Rows like the live database has: Kilimani pilot reports outside the estate,
# lower-case statuses, contact details on the row, and a Green Pin.
psql -q -d kili_test -v ON_ERROR_STOP=1 -c "alter table issues drop constraint if exists issues_status_check; alter table issues add constraint issues_status_check check (status in ('open','in_progress','resolved','closed','Acknowledged')); alter table issues alter column status set default 'open'; insert into issues (id, category, description, status, lat, lng, address, photo_base64, created_at, upvotes, updated_at, is_security_alert, unsafe_time, device_id, reporter_name, reporter_email) values ('d3c50d73-0e4c-4c0d-ab27-7101324ec5fc', 'security', 'muggings', 'open', -1.29370185664898, 36.7815935611725, 'Near Kirichwa Villas, Kirichwa Road, Kilimani division', 'data:image/jpeg;base64,/9j/4AAQ', '2026-09-18 11:39:32.961245+00', 7, '2026-09-18 13:04:50.22+00', true, 'Late Night / Midnight', 'c03a0f76-76fc-4fae-a498-8e3e75747cad', 'Pilot reporter', 'pilot@x.test'), (default, 'water', 'Old pilot row inside', 'open', -1.3080, 36.9070, null, null, now(), 1, now(), false, null, null, null, null), (default, 'green_project', 'Old green idea', 'in_progress', -1.3085, 36.9075, null, null, now(), 1, now(), false, null, null, null, null), (default, 'drainage', 'Old odd status', 'Acknowledged', -1.2950, 36.7830, null, null, now(), 1, now(), false, null, null, null, null);"
# Each file run twice, as someone pasting it again would.
for f in 20261228_nyayo_launch.sql 20261228_nyayo_launch.sql 20261228_estate_lock_analysis_export.sql 20261228_estate_lock_analysis_export.sql; do
  psql -q -d kili_test -v ON_ERROR_STOP=1 -f sql/migrations/$f >/dev/null
done
echo "migrations ran twice each with old rows outside the estate: OK"
psql -q -d kili_test -At -c "select 'kilimani rows kept: ' || count(*) from issues where not inside_estate" -c "select 'statuses now: ' || string_agg(distinct status, ', ') from issues where description like 'Old%' or description = 'muggings'" -c "select 'status check: ' || pg_get_constraintdef(oid) from pg_constraint where conname = 'issues_status_check'"
psql -q -d kili_test -f sql/tests/estate_lock_test.sql 2>&1 | grep -v "^CONTEXT\|^SQL statement\|^PL/pgSQL"
psql -q -c "drop database kili_test"
