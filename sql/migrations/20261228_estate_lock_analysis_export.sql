-- KiliPlanner: estate lock, report analysis, exports and tidy roles
-- Run once in the Supabase SQL editor, AFTER 20261228_nyayo_launch.sql.
-- Safe to re-run.
--
-- What it does
--   1. Reporting is locked to Nyayo Estate on the server:
--        - reports go in only through submit_report(), which needs a signed-in
--          account, a pin inside the estate, and the reporter's own GPS
--          position inside the estate (or within estate_settings.reporter_radius_m
--          of its wall, for GPS drift). Direct inserts from the browser are refused.
--        - per-account limits: estate_settings.max_reports_per_day and
--          max_reports_per_10_min.
--   2. Update guard: council staff can change only status, notes and
--      assignment; a reporter can change only their own wording and photos while
--      the report is unverified; nobody but an admin can change support counts,
--      owners or timestamps.
--   3. The public feed reads only reports inside the estate. Staff read all.
--   4. Every report is analysed when it is stored and again when it changes:
--      report_analysis holds priority score and level, nearest gate, likely
--      duplicate, nearby open reports, keywords, urgency words and, once fixed,
--      hours to resolve. Staff only.
--   5. report_insights() returns the estate summary for the admin and council
--      dashboards. export_reports() returns the rows behind CSV and Google
--      Sheets exports. Both are for council and admin only, and neither returns
--      reporter names, emails or reporter GPS.
--   6. set_user_role() also accepts the plain names 'reporter' and 'council'.
--
-- Role names in the database stay resident / official / admin (PR #25).
-- The app shows them as Reporter / Council / Admin.

-- 0. Legacy statuses -----------------------------------------------------
-- PR #25's NOT VALID check fires on any UPDATE of an older row outside the
-- estate (the Kilimani pilot rows), so it is dropped first. Section 4 puts
-- the rule back as a trigger that checks only new pins and moved pins.
alter table public.issues drop constraint if exists issues_inside_nyayo_estate;
-- Pilot rows still say open / in_progress / resolved / closed, so every
-- counter in the app read 0 for them. Rewrite them to the pipeline statuses.
-- Green Pin rows keep their status by trigger; this one-off rename is not a
-- status change, so that trigger is paused around it.
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'green_project_status_immutable') then
    alter table public.issues disable trigger green_project_status_immutable;
  end if;
end $$;
-- The live table may still carry the pilot's status check (lower-case values
-- only), so it is replaced by the pipeline check after the rename.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.issues'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ~* '\mstatus\M'
  loop
    execute format('alter table public.issues drop constraint %I', c.conname);
  end loop;
end $$;
update public.issues set status = case upper(replace(replace(trim(coalesce(status, '')), '-', '_'), ' ', '_'))
    when 'UNVERIFIED' then 'UNVERIFIED'
    when 'OPEN' then 'UNVERIFIED'
    when 'PENDING' then 'UNVERIFIED'
    when 'NEW' then 'UNVERIFIED'
    when 'REPORTED' then 'UNVERIFIED'
    when 'SUBMITTED' then 'UNVERIFIED'
    when 'UNDER_REVIEW' then 'UNDER_REVIEW'
    when 'IN_PROGRESS' then 'UNDER_REVIEW'
    when 'ACKNOWLEDGED' then 'UNDER_REVIEW'
    when 'ASSIGNED' then 'UNDER_REVIEW'
    when 'REVIEW' then 'UNDER_REVIEW'
    when 'CORROBORATED' then 'CORROBORATED'
    when 'VERIFIED' then 'VERIFIED'
    when 'RESOLVED' then 'RESOLVED'
    when 'CLOSED' then 'RESOLVED'
    when 'FIXED' then 'RESOLVED'
    when 'DONE' then 'RESOLVED'
    when 'COMPLETED' then 'RESOLVED'
    when 'REJECTED' then 'REJECTED'
    when 'INVALID' then 'REJECTED'
    when 'DUPLICATE' then 'REJECTED'
    when 'SPAM' then 'REJECTED'
    else 'UNVERIFIED' end
where status is null
   or status not in ('UNVERIFIED', 'UNDER_REVIEW', 'CORROBORATED', 'VERIFIED', 'RESOLVED', 'REJECTED');
alter table public.issues alter column status set default 'UNVERIFIED';
alter table public.issues add constraint issues_status_check
  check (status in ('UNVERIFIED', 'UNDER_REVIEW', 'CORROBORATED', 'VERIFIED', 'RESOLVED', 'REJECTED'));
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'green_project_status_immutable') then
    alter table public.issues enable trigger green_project_status_immutable;
  end if;
end $$;

-- 0b. Settings ----------------------------------------------------------
create table if not exists public.estate_settings (
  id boolean primary key default true check (id),
  reporter_radius_m numeric not null default 150 check (reporter_radius_m between 0 and 2000),
  max_gps_accuracy_m numeric not null default 200 check (max_gps_accuracy_m > 0),
  max_reports_per_day integer not null default 10 check (max_reports_per_day > 0),
  max_reports_per_10_min integer not null default 3 check (max_reports_per_10_min > 0),
  updated_at timestamptz not null default now()
);
insert into public.estate_settings (id) values (true) on conflict (id) do nothing;

alter table public.estate_settings enable row level security;
drop policy if exists "anyone reads estate settings" on public.estate_settings;
create policy "anyone reads estate settings" on public.estate_settings for select using (true);
drop policy if exists "admin edits estate settings" on public.estate_settings;
create policy "admin edits estate settings" on public.estate_settings
  for update to authenticated
  using (public.current_app_role() = 'admin')
  with check (public.current_app_role() = 'admin');

-- 1. Geometry helpers -----------------------------------------------------
create or replace function public.metres_between(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
parallel safe
as $$
  select 6371008.8 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

-- The estate wall as [lng, lat] pairs. Same ring as nyayo_estate_contains(),
-- src/data/nyayoEstateBoundary.ts and the submit-report function.
-- (c) OpenStreetMap contributors, ODbL 1.0, relation 19221296.
create or replace function public.nyayo_estate_ring()
returns double precision[]
language sql
immutable
parallel safe
as $$
  select array[
    [36.9093723,-1.3082710],[36.9093824,-1.3082698],[36.9094756,-1.3082320],[36.9095755,-1.3083792],
    [36.9115575,-1.3074111],[36.9116367,-1.3073205],[36.9116821,-1.3072413],[36.9112432,-1.3036254],
    [36.9122115,-1.3029772],[36.9132053,-1.3027536],[36.9128033,-1.3016383],[36.9128741,-1.3015789],
    [36.9126957,-1.3011118],[36.9109317,-1.3020035],[36.9097001,-1.3026121],[36.9087176,-1.3031018],
    [36.9072113,-1.3038264],[36.9061298,-1.3043812],[36.9050284,-1.3048992],[36.9044281,-1.3052304],
    [36.9036325,-1.3056323],[36.9027510,-1.3060305],[36.9037019,-1.3076170],[36.9038185,-1.3078116],
    [36.9038513,-1.3077922],[36.9038623,-1.3078103],[36.9038985,-1.3078620],[36.9039150,-1.3078865],
    [36.9034757,-1.3081580],[36.9045398,-1.3098341],[36.9053398,-1.3111185],[36.9063286,-1.3127215],
    [36.9078995,-1.3153259],[36.9102542,-1.3138335],[36.9098346,-1.3131539],[36.9099810,-1.3129035],
    [36.9095965,-1.3126755],[36.9095517,-1.3126434],[36.9091484,-1.3123996],[36.9091061,-1.3123605],
    [36.9089792,-1.3121297],[36.9088923,-1.3120470],[36.9088817,-1.3119769],[36.9086995,-1.3116289],
    [36.9090475,-1.3106535],[36.9090768,-1.3102080],[36.9090105,-1.3101645],[36.9090898,-1.3100877],
    [36.9091191,-1.3097138],[36.9091508,-1.3087135],[36.9091851,-1.3086342],[36.9093718,-1.3085055],
    [36.9093966,-1.3084276],[36.9093483,-1.3083231],[36.9093330,-1.3082926],[36.9093723,-1.3082710]
  ]::double precision[];
$$;

-- Metres from a point to the estate: 0 inside, otherwise the distance to the
-- nearest stretch of wall (flat-earth projection, fine at estate scale).
create or replace function public.nyayo_estate_distance_m(p_lat double precision, p_lng double precision)
returns double precision
language plpgsql
immutable
parallel safe
as $$
declare
  ring double precision[] := public.nyayo_estate_ring();
  n int := array_length(ring, 1);
  kx double precision := 111320 * cos(radians(-1.308));
  ky double precision := 110574;
  px double precision;
  py double precision;
  ax double precision; ay double precision; bx double precision; by_ double precision;
  dx double precision; dy double precision; t double precision;
  best double precision := 'infinity';
  d double precision;
  i int;
begin
  if p_lat is null or p_lng is null then
    return null;
  end if;
  if public.nyayo_estate_contains(p_lat, p_lng) then
    return 0;
  end if;
  px := p_lng * kx;
  py := p_lat * ky;
  for i in 1..n - 1 loop
    ax := ring[i][1] * kx; ay := ring[i][2] * ky;
    bx := ring[i + 1][1] * kx; by_ := ring[i + 1][2] * ky;
    dx := bx - ax; dy := by_ - ay;
    if dx = 0 and dy = 0 then
      t := 0;
    else
      t := greatest(0, least(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    end if;
    d := sqrt(power(px - (ax + t * dx), 2) + power(py - (ay + t * dy), 2));
    if d < best then best := d; end if;
  end loop;
  return best;
end;
$$;

-- The three gates mapped on the wall (OSM nodes), for grouping crews.
create or replace function public.nyayo_nearest_gate(p_lat double precision, p_lng double precision, out gate text, out metres double precision)
language sql
immutable
parallel safe
as $$
  select g.name, public.metres_between(p_lat, p_lng, g.lat, g.lng)
  from (values ('Gate A', -1.3120470, 36.9088923),
               ('Gate B', -1.3078103, 36.9038623),
               ('Gate D', -1.3082698, 36.9093824)) as g(name, lat, lng)
  order by public.metres_between(p_lat, p_lng, g.lat, g.lng)
  limit 1;
$$;

-- 2. Private submission context ------------------------------------------
-- Where the reporter stood and from which device. Staff only: a reporter's
-- position is personal and never shown on the public map or feed.
create table if not exists public.report_submission_context (
  issue_id uuid primary key references public.issues (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  device_id uuid,
  reporter_lat double precision,
  reporter_lng double precision,
  reporter_accuracy_m numeric,
  reporter_distance_to_estate_m numeric,
  reporter_distance_to_pin_m numeric,
  created_at timestamptz not null default now()
);
alter table public.report_submission_context enable row level security;
drop policy if exists "staff read submission context" on public.report_submission_context;
create policy "staff read submission context" on public.report_submission_context
  for select to authenticated
  using (public.current_app_role() in ('admin', 'official'));
revoke insert, update, delete on public.report_submission_context from anon, authenticated;

-- 3. Report analysis -------------------------------------------------------
create table if not exists public.report_analysis (
  issue_id uuid primary key references public.issues (id) on delete cascade,
  priority_score integer not null check (priority_score between 0 and 100),
  priority_level text not null check (priority_level in ('low', 'medium', 'high', 'urgent')),
  nearest_gate text,
  gate_distance_m integer,
  inside_estate boolean,
  duplicate_of uuid references public.issues (id) on delete set null,
  nearby_open_count integer not null default 0,
  support_count integer not null default 1,
  has_photo boolean not null default false,
  word_count integer not null default 0,
  keywords text[] not null default '{}',
  urgency_terms text[] not null default '{}',
  resolved_at timestamptz,
  hours_to_resolve numeric,
  analysed_at timestamptz not null default now()
);
create index if not exists idx_report_analysis_priority on public.report_analysis (priority_score desc);
create index if not exists idx_report_analysis_gate on public.report_analysis (nearest_gate);

alter table public.report_analysis enable row level security;
drop policy if exists "staff read analysis" on public.report_analysis;
create policy "staff read analysis" on public.report_analysis
  for select to authenticated
  using (public.current_app_role() in ('admin', 'official'));
revoke insert, update, delete on public.report_analysis from anon, authenticated;

create or replace function public.analyse_report(p_issue_id uuid)
returns public.report_analysis
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.issues;
  result public.report_analysis;
  base int;
  score int;
  gate_row record;
  dup uuid;
  nearby int;
  words text[];
  kw text[];
  urgent text[];
  open_states text[] := array['UNVERIFIED', 'UNDER_REVIEW', 'CORROBORATED', 'VERIFIED'];
  stop_words text[] := array['this','that','there','their','they','have','with','from','been','were','near','very',
    'also','just','some','what','when','which','would','could','should','about','into','over','still','since',
    'days','week','weeks','today','here','where','please','estate','nyayo','road','area','next','behind','front'];
  urgency_words text[] := array['burst','flood','flooding','fire','smoke','child','children','school','injur','danger',
    'electric','wire','collapse','sinkhole','blocked','overflow','leak','sewage','smell','attack','theft','robbery',
    'mugging','dark','urgent','emergency','accident','gas','dead','rats','mosquito'];
  resolved timestamptz;
begin
  select * into r from public.issues where id = p_issue_id;
  if r.id is null then
    return null;
  end if;

  base := case r.category
    when 'security' then 40 when 'sewage' then 30 when 'water' then 25 when 'drainage' then 22
    when 'road_damage' then 20 when 'pollution' then 20 when 'waste' then 16 when 'encroachment' then 15
    when 'construction' then 15 when 'land_planning' then 10 when 'green_project' then 5 else 10 end;

  select * into gate_row from public.nyayo_nearest_gate(r.lat, r.lng);

  -- The closest open report of the same kind, within 50 m and 30 days, filed before this one.
  select i.id into dup
  from public.issues i
  where i.id <> r.id
    and i.category = r.category
    and i.status = any(open_states)
    and i.created_at < r.created_at
    and i.created_at > r.created_at - interval '30 days'
    and public.metres_between(r.lat, r.lng, i.lat, i.lng) <= 50
  order by public.metres_between(r.lat, r.lng, i.lat, i.lng)
  limit 1;

  select count(*) into nearby
  from public.issues i
  where i.id <> r.id
    and i.status = any(open_states)
    and i.created_at > now() - interval '30 days'
    and public.metres_between(r.lat, r.lng, i.lat, i.lng) <= 100;

  words := regexp_split_to_array(lower(regexp_replace(coalesce(r.description, '') || ' ' || coalesce(r.sub_detail, ''), '[^a-zA-Z0-9 ]', ' ', 'g')), '\s+');
  select coalesce(array_agg(w order by first_pos), '{}') into kw from (
    select w, min(pos) as first_pos
    from unnest(words) with ordinality as t(w, pos)
    where length(w) >= 4 and not (w = any(stop_words))
    group by w
    order by count(*) desc, min(pos)
    limit 6
  ) k;
  select coalesce(array_agg(distinct u), '{}') into urgent
  from unnest(urgency_words) as u
  where exists (select 1 from unnest(words) w where w like u || '%');

  score := base
    + least(30, coalesce(array_length(urgent, 1), 0) * 10)
    + least(15, greatest(0, coalesce(r.upvotes, 1) - 1) * 3)
    + least(15, nearby * 5)
    + case when coalesce(length(r.photo_base64), 0) > 20 then 5 else 0 end
    + case when r.is_security_alert then 10 else 0 end;
  score := least(100, greatest(0, score));

  if r.status = 'RESOLVED' then
    select min(t.created_at) into resolved
    from public.report_state_transitions t
    where t.report_id = r.id and t.to_state = 'RESOLVED';
    resolved := coalesce(resolved, r.updated_at);
  end if;

  insert into public.report_analysis as a (
    issue_id, priority_score, priority_level, nearest_gate, gate_distance_m, inside_estate,
    duplicate_of, nearby_open_count, support_count, has_photo, word_count, keywords, urgency_terms,
    resolved_at, hours_to_resolve, analysed_at
  ) values (
    r.id, score,
    case when score >= 75 then 'urgent' when score >= 55 then 'high' when score >= 35 then 'medium' else 'low' end,
    gate_row.gate, round(gate_row.metres)::int, r.inside_estate,
    dup, nearby, coalesce(r.upvotes, 1), coalesce(length(r.photo_base64), 0) > 20,
    coalesce(array_length(array_remove(words, ''), 1), 0), kw, urgent,
    resolved,
    case when resolved is null then null else round((extract(epoch from (resolved - r.created_at)) / 3600)::numeric, 1) end,
    now()
  )
  on conflict (issue_id) do update set
    priority_score = excluded.priority_score,
    priority_level = excluded.priority_level,
    nearest_gate = excluded.nearest_gate,
    gate_distance_m = excluded.gate_distance_m,
    inside_estate = excluded.inside_estate,
    duplicate_of = excluded.duplicate_of,
    nearby_open_count = excluded.nearby_open_count,
    support_count = excluded.support_count,
    has_photo = excluded.has_photo,
    word_count = excluded.word_count,
    keywords = excluded.keywords,
    urgency_terms = excluded.urgency_terms,
    resolved_at = excluded.resolved_at,
    hours_to_resolve = excluded.hours_to_resolve,
    analysed_at = now()
  returning * into result;
  return result;
end;
$$;
revoke all on function public.analyse_report(uuid) from public, anon, authenticated;

create or replace function public.analyse_report_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.analyse_report(new.id);
  return new;
end;
$$;

drop trigger if exists trg_analyse_report on public.issues;
create trigger trg_analyse_report
  after insert or update of category, description, sub_detail, lat, lng, status, upvotes, photo_base64, is_security_alert
  on public.issues
  for each row execute function public.analyse_report_trigger();

-- Analyse what is already stored.
select public.analyse_report(id) from public.issues;

-- 4. Submitting a report -------------------------------------------------
create or replace function public.submit_report(
  p_category text,
  p_description text,
  p_lat double precision,
  p_lng double precision,
  p_reporter_lat double precision,
  p_reporter_lng double precision,
  p_reporter_accuracy_m numeric default null,
  p_sub_detail text default null,
  p_address text default null,
  p_accuracy_m numeric default null,
  p_photo text default null,
  p_photo_second text default null,
  p_unsafe_time text default null,
  p_reporter_name text default null,
  p_reporter_email text default null,
  p_device_id uuid default null
)
returns public.issues
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  s public.estate_settings;
  reporter_gap double precision;
  recent_day int;
  recent_burst int;
  new_row public.issues;
  photo_pattern text := '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$';
begin
  if uid is null then
    raise exception 'Sign in to report a problem in Nyayo Estate.' using errcode = '28000';
  end if;
  select * into s from public.estate_settings where id;

  if p_category is null or not exists (select 1 from public.report_categories c where c.slug = p_category and c.enabled) then
    raise exception 'Pick a report category.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_description, ''))) < 5 or char_length(trim(p_description)) > 280 then
    raise exception 'Describe the problem in 5 to 280 characters.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_sub_detail, '')) > 120 or char_length(coalesce(p_address, '')) > 150
     or char_length(coalesce(p_reporter_name, '')) > 100 or char_length(coalesce(p_reporter_email, '')) > 254
     or char_length(coalesce(p_unsafe_time, '')) > 40 then
    raise exception 'One of the details is too long.' using errcode = '22023';
  end if;
  if p_photo is not null and (p_photo !~ photo_pattern or length(p_photo) > 4000000) then
    raise exception 'Photos must be JPEG, PNG or WebP and under 3 MB.' using errcode = '22023';
  end if;
  if p_photo_second is not null and (p_photo_second !~ photo_pattern or length(p_photo_second) > 4000000) then
    raise exception 'Photos must be JPEG, PNG or WebP and under 3 MB.' using errcode = '22023';
  end if;

  -- The pin must be inside the estate wall.
  if not public.nyayo_estate_contains(p_lat, p_lng) then
    raise exception 'The pin must be inside Nyayo Estate.' using errcode = '22023';
  end if;

  -- The reporter must be in or right beside the estate.
  if p_reporter_lat is null or p_reporter_lng is null then
    raise exception 'Turn on location so we can confirm you are in Nyayo Estate.' using errcode = '22023';
  end if;
  if p_reporter_accuracy_m is not null and p_reporter_accuracy_m > s.max_gps_accuracy_m then
    raise exception 'Your location is too rough (about % m). Step outside or wait for a better GPS fix.', round(p_reporter_accuracy_m) using errcode = '22023';
  end if;
  reporter_gap := public.nyayo_estate_distance_m(p_reporter_lat, p_reporter_lng);
  if reporter_gap > s.reporter_radius_m then
    raise exception 'You need to be in Nyayo Estate to report. You look to be about % m outside it.', round(reporter_gap) using errcode = '42501';
  end if;

  -- Per-account limits.
  select count(*) filter (where created_at > now() - interval '24 hours'),
         count(*) filter (where created_at > now() - interval '10 minutes')
    into recent_day, recent_burst
  from public.issues where user_id = uid;
  if recent_day >= s.max_reports_per_day then
    raise exception 'You have reached today''s limit of % reports. Try again tomorrow.', s.max_reports_per_day using errcode = '53400';
  end if;
  if recent_burst >= s.max_reports_per_10_min then
    raise exception 'Please wait a few minutes before sending another report.' using errcode = '53400';
  end if;

  insert into public.issues (
    category, description, sub_detail, address, lat, lng, accuracy_meters,
    reporter_name, reporter_email, photo_base64, photo_base64_second,
    status, upvotes, is_security_alert, unsafe_time, user_id
  ) values (
    p_category, trim(p_description), nullif(trim(p_sub_detail), ''), nullif(trim(p_address), ''),
    p_lat, p_lng, p_accuracy_m,
    nullif(trim(p_reporter_name), ''), nullif(trim(p_reporter_email), ''),
    p_photo, p_photo_second,
    'UNVERIFIED', 1, p_category = 'security',
    case when p_category = 'security' then nullif(trim(p_unsafe_time), '') else null end,
    uid
  ) returning * into new_row;

  insert into public.report_submission_context (
    issue_id, user_id, device_id, reporter_lat, reporter_lng, reporter_accuracy_m,
    reporter_distance_to_estate_m, reporter_distance_to_pin_m
  ) values (
    new_row.id, uid, p_device_id, p_reporter_lat, p_reporter_lng, p_reporter_accuracy_m,
    round(reporter_gap::numeric, 1),
    round(public.metres_between(p_reporter_lat, p_reporter_lng, p_lat, p_lng)::numeric, 1)
  );

  return new_row;
end;
$$;
revoke all on function public.submit_report(text, text, double precision, double precision, double precision, double precision, numeric, text, text, numeric, text, text, text, text, text, uuid) from public, anon;
grant execute on function public.submit_report(text, text, double precision, double precision, double precision, double precision, numeric, text, text, numeric, text, text, text, text, text, uuid) to authenticated;

-- PR #25's NOT VALID check also fires on every UPDATE of an older row outside
-- the estate, so council could not even close a Kilimani pilot report. A
-- trigger keeps the rule for new pins and moved pins only.
alter table public.issues drop constraint if exists issues_inside_nyayo_estate;
create or replace function public.enforce_pin_inside_estate()
returns trigger
language plpgsql
as $$
begin
  if (tg_op = 'INSERT' or new.lat is distinct from old.lat or new.lng is distinct from old.lng)
     and not public.nyayo_estate_contains(new.lat, new.lng) then
    raise exception 'The pin must be inside Nyayo Estate.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_pin_inside_estate on public.issues;
create trigger trg_pin_inside_estate
  before insert or update of lat, lng on public.issues
  for each row execute function public.enforce_pin_inside_estate();

-- No more direct inserts from the browser: submit_report() is the only way in.
drop policy if exists "report inside the estate" on public.issues;
drop policy if exists "public insert" on public.issues;
revoke insert on public.issues from anon, authenticated;

-- 5. Who may change what ------------------------------------------------
create or replace function public.guard_issue_update()
returns trigger
language plpgsql
as $$
declare
  actor text := public.current_app_role();
begin
  -- Trusted paths: the service role, the SQL editor and SECURITY DEFINER
  -- functions such as transition_report_state() do not run as anon/authenticated.
  if current_user not in ('anon', 'authenticated') or actor = 'admin' then
    return new;
  end if;

  -- Fields that only an admin can ever change.
  if new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at
     or new.upvotes is distinct from old.upvotes
     or new.is_verified_resident is distinct from old.is_verified_resident
     or new.device_id is distinct from old.device_id then
    raise exception 'That field cannot be changed.' using errcode = '42501';
  end if;

  if actor in ('official', 'contractor') then
    -- Council works the report, it does not rewrite it.
    if new.category is distinct from old.category
       or new.description is distinct from old.description
       or new.sub_detail is distinct from old.sub_detail
       or new.lat is distinct from old.lat
       or new.lng is distinct from old.lng
       or new.photo_base64 is distinct from old.photo_base64
       or new.photo_base64_second is distinct from old.photo_base64_second
       or new.is_security_alert is distinct from old.is_security_alert then
      raise exception 'Council accounts can change status, notes and assignment only.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- A reporter editing their own report.
  if new.status is distinct from old.status
     or new.assigned_to is distinct from old.assigned_to
     or new.official_notes is distinct from old.official_notes
     or new.is_security_alert is distinct from old.is_security_alert then
    raise exception 'Only council or admin accounts can change the status or notes.' using errcode = '42501';
  end if;
  if new.description is distinct from old.description
     and (char_length(trim(new.description)) < 5 or char_length(new.description) > 280) then
    raise exception 'Describe the problem in 5 to 280 characters.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_issue_update on public.issues;
create trigger trg_guard_issue_update
  before update on public.issues
  for each row execute function public.guard_issue_update();

-- 6. Reading -------------------------------------------------------------
-- The public feed and map show only reports inside the estate. Older
-- Kilimani pilot rows stay visible to council and admin.
drop policy if exists "public read" on public.issues;
create policy "public read" on public.issues
  for select using (inside_estate or public.current_app_role() in ('admin', 'official', 'contractor'));

-- 7. Insights and exports (council and admin) -----------------------------
create or replace function public.require_staff()
returns void
language plpgsql
stable
as $$
begin
  if public.current_app_role() not in ('admin', 'official') then
    raise exception 'Council or admin access is required.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.report_insights(p_days integer default 90)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 3650)));
  result jsonb;
begin
  perform public.require_staff();
  with base as (
    select i.*, a.priority_score, a.priority_level, a.nearest_gate, a.duplicate_of, a.hours_to_resolve, a.urgency_terms, a.keywords
    from public.issues i
    left join public.report_analysis a on a.issue_id = i.id
    where i.inside_estate and i.created_at >= since
  ),
  open_rows as (
    select * from base where status in ('UNVERIFIED', 'UNDER_REVIEW', 'CORROBORATED', 'VERIFIED')
  )
  select jsonb_build_object(
    'generated_at', now(),
    'days', p_days,
    'totals', jsonb_build_object(
      'reports', (select count(*) from base),
      'open', (select count(*) from open_rows),
      'resolved', (select count(*) from base where status = 'RESOLVED'),
      'rejected', (select count(*) from base where status = 'REJECTED'),
      'likely_duplicates', (select count(*) from base where duplicate_of is not null),
      'urgent_open', (select count(*) from open_rows where priority_level = 'urgent'),
      'unassigned_open', (select count(*) from open_rows where assigned_to is null),
      'median_hours_to_resolve', (select percentile_cont(0.5) within group (order by hours_to_resolve) from base where hours_to_resolve is not null)
    ),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from base group by status) x), '{}'::jsonb),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('category', category, 'total', total, 'open', open, 'resolved', resolved, 'avg_priority', avg_priority) order by total desc)
      from (select category, count(*) total,
                   count(*) filter (where status in ('UNVERIFIED','UNDER_REVIEW','CORROBORATED','VERIFIED')) open,
                   count(*) filter (where status = 'RESOLVED') resolved,
                   round(avg(priority_score)) avg_priority
            from base group by category) x), '[]'::jsonb),
    'by_gate', coalesce((select jsonb_agg(jsonb_build_object('gate', nearest_gate, 'total', total, 'open', open) order by total desc)
      from (select coalesce(nearest_gate, 'Unknown') nearest_gate, count(*) total,
                   count(*) filter (where status in ('UNVERIFIED','UNDER_REVIEW','CORROBORATED','VERIFIED')) open
            from base group by 1) x), '[]'::jsonb),
    'by_priority', coalesce((select jsonb_object_agg(priority_level, n) from (select coalesce(priority_level, 'low') priority_level, count(*) n from open_rows group by 1) x), '{}'::jsonb),
    'weekly', coalesce((select jsonb_agg(jsonb_build_object('week', week, 'reported', reported, 'resolved', resolved) order by week)
      from (select to_char(date_trunc('week', created_at), 'YYYY-MM-DD') week, count(*) reported,
                   count(*) filter (where status = 'RESOLVED') resolved
            from base group by 1) x), '[]'::jsonb),
    'top_open', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by priority_score desc, created_at)
      from (select id, category, description, status, created_at, priority_score, priority_level, nearest_gate, upvotes, urgency_terms
            from open_rows order by priority_score desc nulls last, created_at limit 10) x), '[]'::jsonb),
    'oldest_open', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by created_at)
      from (select id, category, description, status, created_at, nearest_gate,
                   round((extract(epoch from (now() - created_at)) / 86400)::numeric, 1) days_open
            from open_rows order by created_at limit 5) x), '[]'::jsonb),
    'top_keywords', coalesce((select jsonb_agg(jsonb_build_object('word', word, 'count', n) order by n desc)
      from (select k as word, count(*) n from base, unnest(keywords) k group by k order by count(*) desc limit 12) x), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.report_insights(integer) from public, anon;
grant execute on function public.report_insights(integer) to authenticated;

create or replace function public.export_reports(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_category text default null,
  p_status text default null
)
returns table (
  report_id uuid,
  reported_at timestamptz,
  category text,
  status text,
  priority_level text,
  priority_score integer,
  description text,
  landmark text,
  address text,
  latitude double precision,
  longitude double precision,
  nearest_gate text,
  gate_distance_m integer,
  support_count integer,
  nearby_open_count integer,
  likely_duplicate_of uuid,
  has_photo boolean,
  keywords text,
  urgency_terms text,
  assigned_to_email text,
  council_notes text,
  last_updated timestamptz,
  resolved_at timestamptz,
  hours_to_resolve numeric,
  inside_estate boolean
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  perform public.require_staff();
  return query
  select i.id, i.created_at, i.category, i.status, a.priority_level, a.priority_score,
         i.description, i.sub_detail, i.address, i.lat, i.lng,
         a.nearest_gate, a.gate_distance_m, coalesce(i.upvotes, 1), coalesce(a.nearby_open_count, 0), a.duplicate_of,
         coalesce(a.has_photo, false), array_to_string(a.keywords, ', '), array_to_string(a.urgency_terms, ', '),
         u.email::text, i.official_notes, i.updated_at, a.resolved_at, a.hours_to_resolve, i.inside_estate
  from public.issues i
  left join public.report_analysis a on a.issue_id = i.id
  left join auth.users u on u.id = i.assigned_to
  where (p_from is null or i.created_at >= p_from)
    and (p_to is null or i.created_at < p_to)
    and (p_category is null or i.category = p_category)
    and (p_status is null or i.status = p_status)
  order by i.created_at desc
  limit 20000;
end;
$$;
revoke all on function public.export_reports(timestamptz, timestamptz, text, text) from public, anon;
grant execute on function public.export_reports(timestamptz, timestamptz, text, text) to authenticated;

-- 8. Roles: accept the names people use ---------------------------------
create or replace function public.set_user_role(target_email text, new_role text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  stored text := case lower(trim(new_role))
    when 'reporter' then 'resident'
    when 'council' then 'official'
    else lower(trim(new_role)) end;
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Only an admin can change roles';
  end if;
  if stored not in ('resident', 'official', 'admin') then
    raise exception 'Role must be reporter, council or admin';
  end if;
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', stored)
   where lower(email) = lower(target_email);
  if not found then
    raise exception 'No account with that email';
  end if;
end;
$$;
revoke all on function public.set_user_role(text, text) from public, anon;
grant execute on function public.set_user_role(text, text) to authenticated;

-- Admins can see who holds which role (for the roles page).
create or replace function public.list_staff_accounts()
returns table (email text, role text)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Only an admin can list roles' using errcode = '42501';
  end if;
  return query
  select u.email::text, coalesce(u.raw_app_meta_data ->> 'role', 'resident')
  from auth.users u
  where coalesce(u.raw_app_meta_data ->> 'role', 'resident') in ('official', 'contractor', 'admin')
  order by 2, 1;
end;
$$;
revoke all on function public.list_staff_accounts() from public, anon;
grant execute on function public.list_staff_accounts() to authenticated;
