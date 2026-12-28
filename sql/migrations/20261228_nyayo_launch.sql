-- KiliPlanner: launch for Nyayo Estate, Embakasi
-- Run once in the Supabase SQL editor, after sql/schema.sql. Safe to re-run.
--
-- What it does
--   1. Adds nyayo_estate_contains(lat, lng): the estate boundary from
--      OpenStreetMap relation 19221296 ("NSSF Nyayo Embakasi", the mapped
--      perimeter wall). (c) OpenStreetMap contributors, ODbL 1.0.
--      Plain PL/pgSQL point-in-polygon, so PostGIS is not required.
--   2. Rejects new reports outside the estate, even from the service role.
--      Existing rows (e.g. from the Kilimani pilot) are kept but flagged
--      by the generated column inside_estate.
--   3. Brings the category list in line with the app (12 categories).
--   4. Links reports to accounts (user_id) and sets row-level security for
--      the three roles: resident, official, admin. Roles live in
--      auth.users.raw_app_meta_data ->> 'role', which users cannot edit.
--   5. Moves reporter name/email out of the public issues table into
--      issue_contacts, readable only by officials and admins, so the app's
--      promise ("not shown on the public map or feed") holds.
--   6. Adds set_user_role(email, role) so an admin can promote accounts.

-- 1. Boundary ------------------------------------------------------------
create or replace function public.nyayo_estate_contains(p_lat double precision, p_lng double precision)
returns boolean
language plpgsql
immutable
parallel safe
as $$
declare
  -- [lng, lat] pairs, counter-clockwise, first = last.
  ring double precision[][] := array[
    [36.9093723,-1.3082710],
    [36.9093824,-1.3082698],
    [36.9094756,-1.3082320],
    [36.9095755,-1.3083792],
    [36.9115575,-1.3074111],
    [36.9116367,-1.3073205],
    [36.9116821,-1.3072413],
    [36.9112432,-1.3036254],
    [36.9122115,-1.3029772],
    [36.9132053,-1.3027536],
    [36.9128033,-1.3016383],
    [36.9128741,-1.3015789],
    [36.9126957,-1.3011118],
    [36.9109317,-1.3020035],
    [36.9097001,-1.3026121],
    [36.9087176,-1.3031018],
    [36.9072113,-1.3038264],
    [36.9061298,-1.3043812],
    [36.9050284,-1.3048992],
    [36.9044281,-1.3052304],
    [36.9036325,-1.3056323],
    [36.9027510,-1.3060305],
    [36.9037019,-1.3076170],
    [36.9038185,-1.3078116],
    [36.9038513,-1.3077922],
    [36.9038623,-1.3078103],
    [36.9038985,-1.3078620],
    [36.9039150,-1.3078865],
    [36.9034757,-1.3081580],
    [36.9045398,-1.3098341],
    [36.9053398,-1.3111185],
    [36.9063286,-1.3127215],
    [36.9078995,-1.3153259],
    [36.9102542,-1.3138335],
    [36.9098346,-1.3131539],
    [36.9099810,-1.3129035],
    [36.9095965,-1.3126755],
    [36.9095517,-1.3126434],
    [36.9091484,-1.3123996],
    [36.9091061,-1.3123605],
    [36.9089792,-1.3121297],
    [36.9088923,-1.3120470],
    [36.9088817,-1.3119769],
    [36.9086995,-1.3116289],
    [36.9090475,-1.3106535],
    [36.9090768,-1.3102080],
    [36.9090105,-1.3101645],
    [36.9090898,-1.3100877],
    [36.9091191,-1.3097138],
    [36.9091508,-1.3087135],
    [36.9091851,-1.3086342],
    [36.9093718,-1.3085055],
    [36.9093966,-1.3084276],
    [36.9093483,-1.3083231],
    [36.9093330,-1.3082926],
    [36.9093723,-1.3082710]
  ];
  n int;
  i int;
  j int;
  inside boolean := false;
begin
  if p_lat is null or p_lng is null then
    return false;
  end if;
  n := array_length(ring, 1);
  j := n;
  for i in 1..n loop
    if ((ring[i][2] > p_lat) <> (ring[j][2] > p_lat))
       and (p_lng < (ring[j][1] - ring[i][1]) * (p_lat - ring[i][2]) / (ring[j][2] - ring[i][2]) + ring[i][1]) then
      inside := not inside;
    end if;
    j := i;
  end loop;
  return inside;
end;
$$;

comment on function public.nyayo_estate_contains is
  'True when (lat, lng) is inside Nyayo Estate. Boundary: OpenStreetMap relation 19221296, (c) OpenStreetMap contributors, ODbL.';

-- 2. Issues: estate flag, account link, defaults --------------------------
alter table public.issues add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.issues add column if not exists assigned_to uuid references auth.users (id) on delete set null;
alter table public.issues add column if not exists official_notes text;
alter table public.issues add column if not exists inside_estate boolean
  generated always as (public.nyayo_estate_contains(lat, lng)) stored;
alter table public.issues alter column status set default 'UNVERIFIED';

create index if not exists idx_issues_user_id on public.issues (user_id);
create index if not exists idx_issues_inside_estate on public.issues (inside_estate);

-- New rows must be inside the estate. NOT VALID keeps older rows as they are.
alter table public.issues drop constraint if exists issues_inside_nyayo_estate;
alter table public.issues add constraint issues_inside_nyayo_estate
  check (public.nyayo_estate_contains(lat, lng)) not valid;

-- 3. Categories -----------------------------------------------------------
insert into public.report_categories (slug, name, requires_live_photo, requires_geofence, requires_admin_review, minimum_corrobation, allowed_radius_meters, impact_class)
values ('green_project', 'Green Pin', false, true, true, 0, 50, 'NORMAL')
on conflict (slug) do nothing;

alter table public.issues drop constraint if exists issues_category_check;
alter table public.issues add constraint issues_category_check check (
  category in ('security','water','sewage','waste','pollution','road_damage','construction',
               'land_planning','drainage','encroachment','green_project','other')
);

-- 4. Roles and row-level security ----------------------------------------
create or replace function public.current_app_role()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', case when auth.uid() is null then 'anon' else 'resident' end);
$$;

alter table public.issues enable row level security;

drop policy if exists "public read" on public.issues;
create policy "public read" on public.issues
  for select using (true);

drop policy if exists "public insert" on public.issues;
drop policy if exists "report inside the estate" on public.issues;
create policy "report inside the estate" on public.issues
  for insert to anon, authenticated
  with check (
    public.nyayo_estate_contains(lat, lng)
    and status = 'UNVERIFIED'
    and (user_id is null or user_id = auth.uid())
    and assigned_to is null
    and official_notes is null
  );

drop policy if exists "owner edits while unverified" on public.issues;
create policy "owner edits while unverified" on public.issues
  for update to authenticated
  using (user_id = auth.uid() and status = 'UNVERIFIED')
  with check (user_id = auth.uid() and status = 'UNVERIFIED' and public.nyayo_estate_contains(lat, lng));

drop policy if exists "staff update" on public.issues;
create policy "staff update" on public.issues
  for update to authenticated
  using (public.current_app_role() in ('admin', 'official', 'contractor'))
  with check (public.current_app_role() in ('admin', 'official', 'contractor'));

drop policy if exists "owner or admin delete" on public.issues;
create policy "owner or admin delete" on public.issues
  for delete to authenticated
  using (user_id = auth.uid() or public.current_app_role() = 'admin');

-- 5. Private contact details ---------------------------------------------
create table if not exists public.issue_contacts (
  issue_id uuid primary key references public.issues (id) on delete cascade deferrable initially deferred,
  reporter_name text,
  reporter_email text,
  created_at timestamptz not null default now()
);
alter table public.issue_contacts enable row level security;

drop policy if exists "staff read contacts" on public.issue_contacts;
create policy "staff read contacts" on public.issue_contacts
  for select to authenticated
  using (public.current_app_role() in ('admin', 'official'));

create or replace function public.move_issue_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.reporter_name, '') <> '' or coalesce(new.reporter_email, '') <> '' then
    insert into public.issue_contacts (issue_id, reporter_name, reporter_email)
    values (new.id, nullif(new.reporter_name, ''), nullif(new.reporter_email, ''))
    on conflict (issue_id) do update
      set reporter_name = excluded.reporter_name, reporter_email = excluded.reporter_email;
  end if;
  new.reporter_name := null;
  new.reporter_email := null;
  return new;
end;
$$;

drop trigger if exists trg_move_issue_contact on public.issues;
create trigger trg_move_issue_contact
  before insert or update of reporter_name, reporter_email on public.issues
  for each row execute function public.move_issue_contact();

-- Move contact details already stored on public rows.
insert into public.issue_contacts (issue_id, reporter_name, reporter_email)
select id, nullif(reporter_name, ''), nullif(reporter_email, '')
from public.issues
where coalesce(reporter_name, '') <> '' or coalesce(reporter_email, '') <> ''
on conflict (issue_id) do nothing;
-- The estate check above would refuse this update on older rows outside the
-- estate, so it is lifted for the update and put back straight after.
alter table public.issues drop constraint if exists issues_inside_nyayo_estate;
update public.issues set reporter_name = null, reporter_email = null
where reporter_name is not null or reporter_email is not null;
alter table public.issues add constraint issues_inside_nyayo_estate
  check (public.nyayo_estate_contains(lat, lng)) not valid;

-- 6. Role management ------------------------------------------------------
-- Bootstrap the first admin in the SQL editor (runs as the owner):
--   update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'
--   where email = 'planner@example.com';
-- After that, admins can call: select public.set_user_role('someone@example.com', 'official');
create or replace function public.set_user_role(target_email text, new_role text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Only an admin can change roles';
  end if;
  if new_role not in ('resident', 'official', 'admin') then
    raise exception 'Role must be resident, official or admin';
  end if;
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new_role)
   where lower(email) = lower(target_email);
  if not found then
    raise exception 'No account with that email';
  end if;
end;
$$;

revoke all on function public.set_user_role(text, text) from public, anon;
grant execute on function public.set_user_role(text, text) to authenticated;
