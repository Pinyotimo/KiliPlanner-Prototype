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
psql -q -d kili_test -v ON_ERROR_STOP=1 -f sql/migrations/20261228_nyayo_launch.sql >/dev/null
# A pilot-era row with a lower-case status and a Green Pin row, to check the rename.
psql -q -d kili_test -c "alter table issues drop constraint if exists issues_status_check; alter table issues drop constraint if exists issues_inside_nyayo_estate; insert into issues (category, description, lat, lng, status) values ('water','Old pilot row', -1.3080, 36.9070, 'open'), ('green_project','Old green idea', -1.3085, 36.9075, 'in_progress');"
psql -q -d kili_test -v ON_ERROR_STOP=1 -f sql/migrations/20261228_estate_lock_analysis_export.sql >/dev/null
psql -q -d kili_test -f sql/tests/estate_lock_test.sql 2>&1 | grep -v "^CONTEXT\|^SQL statement\|^PL/pgSQL"
psql -q -c "drop database kili_test"
