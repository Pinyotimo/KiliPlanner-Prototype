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
psql -q -d kili_test -v ON_ERROR_STOP=1 -c "alter table issues drop constraint if exists issues_status_check; insert into issues (category, description, lat, lng, status, reporter_name, reporter_email) values ('security','Old Kilimani row', -1.29370185664898, 36.7815935611725, 'open', 'Pilot reporter', 'pilot@x.test'), ('water','Old pilot row inside', -1.3080, 36.9070, 'open', null, null), ('green_project','Old green idea', -1.3085, 36.9075, 'in_progress', null, null);"
# Each file run twice, as someone pasting it again would.
for f in 20261228_nyayo_launch.sql 20261228_nyayo_launch.sql 20261228_estate_lock_analysis_export.sql 20261228_estate_lock_analysis_export.sql; do
  psql -q -d kili_test -v ON_ERROR_STOP=1 -f sql/migrations/$f >/dev/null
done
echo "migrations ran twice each with old rows outside the estate: OK"
psql -q -d kili_test -At -c "select 'kilimani rows kept: ' || count(*) from issues where not inside_estate"
psql -q -d kili_test -f sql/tests/estate_lock_test.sql 2>&1 | grep -v "^CONTEXT\|^SQL statement\|^PL/pgSQL"
psql -q -c "drop database kili_test"
