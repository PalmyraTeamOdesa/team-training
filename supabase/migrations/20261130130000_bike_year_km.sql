-- v19: yearly cycling distance per athlete (current calendar year, Europe/Kyiv), with a manual offset. Additive only.
create table if not exists public.bike_year_offsets (
  athlete_id uuid not null references auth.users(id) on delete cascade,
  year int not null check (year between 2000 and 2100),
  offset_km numeric not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (athlete_id, year)
);
create index if not exists bike_year_offsets_updated_by_idx on public.bike_year_offsets(updated_by);
alter table public.bike_year_offsets enable row level security;
-- read: own row or the admin coach; writes go only through public.set_bike_year() (security definer)
drop policy if exists bike_year_offsets_select on public.bike_year_offsets;
create policy bike_year_offsets_select on public.bike_year_offsets for select to authenticated
  using (athlete_id = (select auth.uid()) or (select private.is_coach()));
revoke all on public.bike_year_offsets from anon;
grant select on public.bike_year_offsets to authenticated;

create or replace function private.kyiv_year() returns int language sql stable set search_path = '' as $$
  select extract(year from (now() at time zone 'Europe/Kyiv'))::int $$;

-- sum of bike distance (km) for one athlete and year, all sources incl. indoor trainer;
-- a ride is skipped when another bike log of the same athlete has the same external_id,
-- or starts within ±5 min with a similar duration (same rule as the file import), keeping the
-- higher-priority source (strava > file/garmin > board/manual), then the older row.
create or replace function private.bike_year_calc(p_user uuid, p_year int) returns numeric
language sql stable security definer set search_path = '' as $$
  with b as (
    select l.id, l.distance, l.started_at, l.duration_min, l.external_id,
           case l.source when 'strava' then 3 when 'file' then 2 when 'garmin' then 2 else 1 end pr
    from public.workout_logs l
    where l.athlete_id = p_user and l.sport = 'bike' and l.status = 'done'
      and l.day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
      and coalesce(l.distance, 0) > 0)
  select round(coalesce(sum(b.distance), 0)::numeric, 1) from b
  where not exists (
    select 1 from b b2 where b2.id <> b.id and (
      (b.external_id is not null and b2.external_id = b.external_id and b2.id < b.id)
      or (b.started_at is not null and b2.started_at is not null
          and abs(extract(epoch from (b2.started_at - b.started_at))) <= 300
          and (b.duration_min is null or b2.duration_min is null
               or abs(b2.duration_min - b.duration_min) <= greatest(5, b2.duration_min * 0.15))
          and (b2.pr > b.pr or (b2.pr = b.pr and b2.id < b.id)))))
$$;

-- what a viewer may see: null for pending/blocked viewers, or when the athlete hides numbers from the feed
create or replace function public.bike_year(p_user uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); u uuid := coalesce(p_user, auth.uid()); y int := private.kyiv_year(); auto_ numeric; off numeric; upd timestamptz;
begin
  if uid is null or not private.is_member() then return null; end if;
  if not exists (select 1 from public.profiles p where p.id = u and (p.status = 'active' or exists (select 1 from public.coaches c where c.user_id = p.id))) then return null; end if;
  if not private.feed_full(u) then return jsonb_build_object('year', y, 'hidden', true); end if;
  auto_ := private.bike_year_calc(u, y);
  select o.offset_km, o.updated_at into off, upd from public.bike_year_offsets o where o.athlete_id = u and o.year = y;
  return jsonb_build_object('year', y, 'km', greatest(0, round(auto_ + coalesce(off, 0), 1)), 'auto_km', auto_,
    'manual', off is not null, 'offset_km', off, 'updated_at', upd,
    'can_edit', u = uid or private.is_coach());
end $$;

-- set the total to show (p_total) for the current year; null resets to the automatic sum
create or replace function public.set_bike_year(p_user uuid, p_total numeric) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid(); y int := private.kyiv_year(); auto_ numeric;
begin
  if uid is null or not private.is_member() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_user is distinct from uid and not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_total is null then
    delete from public.bike_year_offsets where athlete_id = p_user and year = y;
  else
    if p_total < 0 or p_total > 200000 then raise exception 'bad total' using errcode = '22023'; end if;
    auto_ := private.bike_year_calc(p_user, y);
    insert into public.bike_year_offsets(athlete_id, year, offset_km, updated_at, updated_by)
    values (p_user, y, round(p_total - auto_, 1), now(), uid)
    on conflict (athlete_id, year) do update set offset_km = excluded.offset_km, updated_at = now(), updated_by = uid;
  end if;
  return public.bike_year(p_user);
end $$;

revoke all on function public.bike_year(uuid) from public, anon;
revoke all on function public.set_bike_year(uuid, numeric) from public, anon;
revoke all on function private.bike_year_calc(uuid, int) from public, anon;
grant execute on function public.bike_year(uuid) to authenticated;
grant execute on function public.set_bike_year(uuid, numeric) to authenticated;
grant execute on function private.kyiv_year() to authenticated;
grant execute on function private.bike_year_calc(uuid, int) to authenticated;

-- feed profile: add the yearly cycling number (only when the numbers are visible)
create or replace function public.feed_profile(p_user uuid, p_days integer default 30)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare uid uuid := auth.uid(); full_ boolean; d int := least(greatest(coalesce(p_days, 30), 1), 60);
begin
  if uid is null or not private.is_member() then return null; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user and (p.status = 'active' or exists (select 1 from public.coaches c where c.user_id = p.id))) then return null; end if;
  full_ := private.feed_full(p_user);
  return (select jsonb_build_object('id', p_user, 'days', d, 'full', full_,
      'count', count(*), 'minutes', case when full_ then coalesce(sum(l.duration_min), 0) end,
      'km', case when full_ then round(coalesce(sum(case when l.sport = 'swim' then l.distance / 1000.0 else l.distance end), 0)::numeric, 1) end,
      'sections', (select coalesce(jsonb_agg(m.section_id), '[]') from public.section_members m where m.athlete_id = p_user),
      'following', exists (select 1 from public.follows f where f.follower_id = uid and f.followee_id = p_user),
      'followers', (select count(*) from public.follows f where f.followee_id = p_user),
      'bike_year', case when full_ then public.bike_year(p_user) end)
    from public.workout_logs l where l.athlete_id = p_user and l.status = 'done' and l.day > current_date - d);
end $function$;
