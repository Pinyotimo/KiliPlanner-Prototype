\set ON_ERROR_STOP 0
insert into auth.users (id, email, raw_app_meta_data) values
 ('11111111-1111-1111-1111-111111111111','rep@x.test','{}'),
 ('22222222-2222-2222-2222-222222222222','council@x.test','{"role":"official"}'),
 ('33333333-3333-3333-3333-333333333333','admin@x.test','{"role":"admin"}'),
 ('44444444-4444-4444-4444-444444444444','rep2@x.test','{}') on conflict do nothing;
-- an old Kilimani row inserted by owner (bypasses NOT VALID check? no - check applies to new rows). Use a disabled-constraint trick:
alter table issues disable trigger trg_pin_inside_estate; alter table issues drop constraint if exists issues_inside_nyayo_estate;
insert into issues (category, description, lat, lng) values ('water','Old Kilimani pilot pipe burst', -1.2935, 36.7845);
alter table issues enable trigger trg_pin_inside_estate;

create or replace function pg_temp.as_user(uid text, role text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'app_metadata', json_build_object('role', role))::text, false);
end $$;

\echo '--- anon direct insert (expect refused)'
set role anon;
insert into issues (category, description, lat, lng) values ('water','Pipe leaking near gate', -1.3080, 36.9070);
\echo '--- anon submit_report (expect refused)'
select id from submit_report('water','Pipe leaking near gate', -1.3080, 36.9070, -1.3080, 36.9070);
\echo '--- anon reads (expect 0 kilimani rows)'
select count(*) as anon_visible, count(*) filter (where not inside_estate) as outside from issues;
reset role;

\echo '--- reporter direct insert (expect refused)'
select pg_temp.as_user('11111111-1111-1111-1111-111111111111','');
set role authenticated;
insert into issues (category, description, lat, lng) values ('water','Pipe leaking near gate', -1.3080, 36.9070);
\echo '--- reporter outside estate pin (expect refused)'
select id from submit_report('water','Pipe leaking near gate', -1.2935, 36.7845, -1.3080, 36.9070);
\echo '--- reporter standing in Kilimani (expect refused)'
select id from submit_report('water','Pipe leaking near gate', -1.3080, 36.9070, -1.2935, 36.7845);
\echo '--- reporter inside the estate (expect two ok)'
select category, status, user_id is not null as has_user from submit_report('water','Burst pipe flooding the road near the gate, water everywhere', -1.3080, 36.9070, -1.3080, 36.9070, 15);
select category from submit_report('water','Burst pipe flooding near the gate again today', -1.30801, 36.90701, -1.3080, 36.9070, 20, 'By the kiosk');
\echo '--- bad photo (expect refused)'
select id from submit_report('waste','Rubbish piled up', -1.3080, 36.9070, -1.3080, 36.9070, 10, null, null, null, 'javascript:alert(1)');
\echo '--- burst limit: 3rd ok, 4th refused'
select category from submit_report('waste','Rubbish piled up at the corner', -1.3085, 36.9075, -1.3080, 36.9070);
select category from submit_report('waste','Rubbish piled up at the corner again', -1.3085, 36.9075, -1.3080, 36.9070);
\echo '--- reporter reads analysis (expect 0 rows, staff only)'
select count(*) from report_analysis;
select count(*) from report_submission_context;
\echo '--- reporter edits own: change status (expect refused), inflate upvotes (refused), edit wording (ok)'
update issues set status='RESOLVED' where user_id = auth.uid();
update issues set upvotes=999 where user_id = auth.uid();
update issues set description='Burst pipe flooding the road near Gate D' where user_id = auth.uid() and category='water' and sub_detail is null returning description;
\echo '--- reporter insights (expect refused)'
select report_insights();
reset role;

\echo '--- other reporter edits someones report (expect 0 rows)'
select pg_temp.as_user('44444444-4444-4444-4444-444444444444','');
set role authenticated;
update issues set description='hacked hacked' where user_id='11111111-1111-1111-1111-111111111111';
reset role;

\echo '--- council'
select pg_temp.as_user('22222222-2222-2222-2222-222222222222','official');
set role authenticated;
select count(*) as council_visible, count(*) filter (where not inside_estate) outside from issues;
update issues set description='rewritten by council' where category='water';
update issues set official_notes='Crew sent', assigned_to='22222222-2222-2222-2222-222222222222' where category='water' returning official_notes, inside_estate;
select priority_level, priority_score, nearest_gate, duplicate_of is not null as dup, nearby_open_count, keywords, urgency_terms from report_analysis a join issues i on i.id=a.issue_id where i.inside_estate order by created_at;
select (report_insights(30))->'totals';
select report_id is not null, category, priority_level, nearest_gate, assigned_to_email from export_reports() limit 5;
select set_user_role('rep2@x.test','council');
reset role;

\echo '--- admin'
select pg_temp.as_user('33333333-3333-3333-3333-333333333333','admin');
set role authenticated;
select set_user_role('rep2@x.test','council');
select * from list_staff_accounts();
select (transition_report_state((select id from issues where category='waste' limit 1), 'RESOLVED', 'done')).status;
select status, hours_to_resolve is not null as has_hours from report_analysis a join issues i on i.id=a.issue_id where i.category='waste';
reset role;

\echo '--- legacy status rows are rewritten by the migration (expect 0 lower-case left)'
select count(*) as lower_case_left from issues where status <> upper(status);
