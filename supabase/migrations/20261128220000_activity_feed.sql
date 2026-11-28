-- v12: activity feed («Стрічка»). ADDITIVE ONLY: new nullable/defaulted columns, new tables, new functions, new policies.
-- Data for teammates flows only through SECURITY DEFINER RPCs that check private.is_member() (active member or admin);
-- pending/blocked users get an empty result. Private fields (note, rpe, skip reason, files) are never returned.

-- ---------- columns ----------
alter table public.workout_logs add column if not exists streams jsonb;            -- downsampled series (~300 pts): {v,t,d,p,h,s,a,c}
alter table public.posts add column if not exists log_id bigint references public.workout_logs(id) on delete set null;
alter table public.posts add column if not exists photo_paths text[] not null default '{}';
create index if not exists posts_log_id_idx on public.posts(log_id) where log_id is not null;
create index if not exists posts_created_at_idx on public.posts(created_at desc);
create index if not exists workout_logs_day_done_idx on public.workout_logs(day desc) where status = 'done';

-- a post may only be linked to its author's own workout
create or replace function private.posts_log_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.log_id is not null and not exists (select 1 from public.workout_logs l where l.id = new.log_id and l.athlete_id = new.author_id) then
    raise exception 'log_not_owned' using errcode = '42501';
  end if;
  if coalesce(array_length(new.photo_paths, 1), 0) > 6 then raise exception 'too_many_photos' using errcode = '22023'; end if;
  return new;
end $$;
drop trigger if exists posts_log_guard on public.posts;
create trigger posts_log_guard before insert or update of log_id, photo_paths, author_id on public.posts
  for each row execute function private.posts_log_guard();

-- ---------- visibility helper ----------
-- a «done» workout of an active member (or admin) is visible to every active member / admin
create or replace function private.log_visible(p_log bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member() and exists (
    select 1 from public.workout_logs l join public.profiles p on p.id = l.athlete_id
    where l.id = p_log and l.status = 'done'
      and (p.status = 'active' or exists (select 1 from public.coaches c where c.user_id = p.id)));
$$;
grant execute on function private.log_visible(bigint) to authenticated;

-- ---------- reactions / comments on workouts ----------
create table if not exists public.workout_reactions (
  log_id bigint not null references public.workout_logs(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('like','kudos')),
  created_at timestamptz not null default now(),
  primary key (log_id, user_id, kind)
);
create index if not exists workout_reactions_user_idx on public.workout_reactions(user_id);
alter table public.workout_reactions enable row level security;
create policy blocked_deny on public.workout_reactions as restrictive for all to authenticated
  using (not (select private.is_locked())) with check (not (select private.is_locked()));
create policy wr_select on public.workout_reactions for select to authenticated using (private.log_visible(log_id));
create policy wr_insert on public.workout_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.log_visible(log_id));
create policy wr_delete on public.workout_reactions for delete to authenticated using (user_id = (select auth.uid()));

create table if not exists public.workout_comments (
  id bigint generated always as identity primary key,
  log_id bigint not null references public.workout_logs(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists workout_comments_log_idx on public.workout_comments(log_id, created_at);
create index if not exists workout_comments_author_idx on public.workout_comments(author_id);
alter table public.workout_comments enable row level security;
create policy blocked_deny on public.workout_comments as restrictive for all to authenticated
  using (not (select private.is_locked())) with check (not (select private.is_locked()));
create policy wc_select on public.workout_comments for select to authenticated using (private.log_visible(log_id));
create policy wc_insert on public.workout_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and private.log_visible(log_id));
create policy wc_delete on public.workout_comments for delete to authenticated
  using (author_id = (select auth.uid()) or (select private.is_coach()));

create or replace function private.on_workout_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a uuid; n text;
begin
  select athlete_id into a from public.workout_logs where id = new.log_id;
  if a is not null and a <> new.author_id then
    select full_name into n from public.profiles where id = new.author_id;
    insert into public.notifications (user_id, kind, title, body, link)
    values (a, 'comment', coalesce(n, '') || ' прокоментував ваше тренування', left(new.body, 140), jsonb_build_object('t', 'flog', 'id', new.log_id));
  end if;
  return new;
end $$;
drop trigger if exists workout_comments_notify on public.workout_comments;
create trigger workout_comments_notify after insert on public.workout_comments
  for each row execute function private.on_workout_comment();

-- ---------- follows («Підписки») ----------
create table if not exists public.follows (
  follower_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on public.follows(followee_id);
alter table public.follows enable row level security;
create policy blocked_deny on public.follows as restrictive for all to authenticated
  using (not (select private.is_locked())) with check (not (select private.is_locked()));
create policy follows_select on public.follows for select to authenticated using (follower_id = (select auth.uid()));
create policy follows_insert on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and (select private.is_member()));
create policy follows_delete on public.follows for delete to authenticated using (follower_id = (select auth.uid()));

-- ---------- route: decode Google polyline, trim both ends for privacy, downsample ----------
-- returns {p:[[lat,lng],...], o: metres trimmed at the start, t: full length in metres} or null (no route / too short to anonymise)
create or replace function private.poly_pts(p text, trim_m double precision, max_pts int) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  bs bytea; n int; i int := 0; b int; sh int; r bigint; lat bigint := 0; lng bigint := 0;
  la double precision[] := '{}'; lo double precision[] := '{}'; cum double precision[] := '{}';
  cnt int; tot double precision; s int; e int; k int; dx double precision; dy double precision; res jsonb;
begin
  if p is null or length(p) < 4 then return null; end if;
  bs := convert_to(p, 'UTF8'); n := length(bs);
  while i < n loop
    r := 0; sh := 0;
    loop b := get_byte(bs, i) - 63; i := i + 1; r := r | ((b & 31)::bigint << sh); sh := sh + 5; exit when b < 32 or i >= n; end loop;
    lat := lat + case when r & 1 = 1 then ~(r >> 1) else r >> 1 end;
    if i >= n then exit; end if;
    r := 0; sh := 0;
    loop b := get_byte(bs, i) - 63; i := i + 1; r := r | ((b & 31)::bigint << sh); sh := sh + 5; exit when b < 32 or i >= n; end loop;
    lng := lng + case when r & 1 = 1 then ~(r >> 1) else r >> 1 end;
    la := la || (lat / 1e5)::double precision; lo := lo || (lng / 1e5)::double precision;
  end loop;
  cnt := coalesce(array_length(la, 1), 0);
  if cnt < 2 then return null; end if;
  cum := array[0::double precision];
  for k in 2..cnt loop
    dy := (la[k] - la[k-1]) * 110540; dx := (lo[k] - lo[k-1]) * 111320 * cos(radians(la[k]));
    cum := cum || (cum[k-1] + sqrt(dx*dx + dy*dy));
  end loop;
  tot := cum[cnt]; s := 1; e := cnt;
  if trim_m > 0 then
    if tot < trim_m * 3 then return null; end if;
    while s < cnt and cum[s] < trim_m loop s := s + 1; end loop;
    while e > 1 and cum[e] > tot - trim_m loop e := e - 1; end loop;
    if e - s < 1 then return null; end if;
  end if;
  select jsonb_agg(jsonb_build_array(round(la[x]::numeric, 5), round(lo[x]::numeric, 5)) order by x) into res
  from (select distinct case when e - s + 1 <= max_pts then g else s + round(g * (e - s)::numeric / (max_pts - 1))::int end as x
        from generate_series(case when e - s + 1 <= max_pts then s else 0 end, case when e - s + 1 <= max_pts then e else max_pts - 1 end) g) q;
  return jsonb_build_object('p', res, 'o', round(cum[s]::numeric), 't', round(tot::numeric));
end $$;

-- ---------- feed item builders ----------
-- viewer may see full detail (numbers, route, streams) of an author's workout
create or replace function private.feed_full(p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_author = (select auth.uid()) or private.is_coach()
      or exists (select 1 from public.profiles p where p.id = p_author and not p.hide_numbers);
$$;

create or replace function private.feed_log_json(l public.workout_logs, p_ts timestamptz, p_detail boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); full_ boolean; own boolean; kid boolean; route jsonb; j jsonb; ph text[]; cap text;
begin
  own := l.athlete_id = uid or private.is_coach();
  full_ := private.feed_full(l.athlete_id);
  select coalesce(p.age, 30) < 18 into kid from public.profiles p where p.id = l.athlete_id;
  if full_ and (own or not kid) and l.route_polyline is not null then
    route := private.poly_pts(l.route_polyline, case when own then 0 else 200 end, case when p_detail then 700 else 48 end);
  end if;
  -- photos + caption from the author's posts linked to this workout (explicit log_id, or a legacy «share» post of the same day/sport/title)
  select coalesce(array_agg(x order by o), '{}'), (array_agg(cp order by o) filter (where cp is not null and cp <> ''))[1] into ph, cap
  from (select unnest(case when array_length(po.photo_paths, 1) > 0 then po.photo_paths when po.photo_path is not null then array[po.photo_path] else '{}' end) x, po.created_at o, po.body cp
        from public.posts po
        where po.author_id = l.athlete_id and (po.log_id = l.id or (po.log_id is null and po.kind = 'workout' and po.source = 'app' and po.sport = l.sport
              and po.title = l.title and (po.created_at at time zone 'Europe/Kyiv')::date = l.day))) q;
  j := jsonb_build_object(
    'type', 'log', 'id', l.id, 'key', l.id, 'ts', p_ts, 'author', l.athlete_id, 'day', l.day, 'sport', l.sport, 'title', l.title,
    'source', l.source, 'started_at', l.started_at, 'full', full_, 'kid', kid,
    'duration_min', l.duration_min, 'photos', to_jsonb(ph), 'caption', cap,
    'route', route,
    'likes', (select count(*) from public.workout_reactions r where r.log_id = l.id and r.kind = 'like'),
    'kudos', (select count(*) from public.workout_reactions r where r.log_id = l.id and r.kind = 'kudos'),
    'comments', (select count(*) from public.workout_comments c where c.log_id = l.id),
    'my_like', exists (select 1 from public.workout_reactions r where r.log_id = l.id and r.kind = 'like' and r.user_id = uid),
    'my_kudos', exists (select 1 from public.workout_reactions r where r.log_id = l.id and r.kind = 'kudos' and r.user_id = uid),
    'has_streams', full_ and l.streams is not null);
  if full_ then
    j := j || jsonb_strip_nulls(jsonb_build_object('distance', l.distance, 'avg_power', l.avg_power, 'np', l.np, 'max_power', l.max_power,
      'avg_hr', l.avg_hr, 'max_hr', l.max_hr, 'cadence', l.cadence, 'elevation_m', l.elevation_m, 'kcal', l.kcal, 'pace_sec', l.pace_sec,
      'tss', l.tss, 'intensity', l.intensity, 'device', l.device));
  end if;
  if p_detail then
    if full_ then j := j || jsonb_build_object('streams', l.streams); end if;
    j := j || jsonb_build_object(
      'comment_list', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'author', c.author_id, 'body', c.body, 'created_at', c.created_at) order by c.created_at)
                                from public.workout_comments c where c.log_id = l.id), '[]'),
      'like_users', coalesce((select jsonb_agg(r.user_id) from public.workout_reactions r where r.log_id = l.id and r.kind = 'like'), '[]'),
      'kudos_users', coalesce((select jsonb_agg(r.user_id) from public.workout_reactions r where r.log_id = l.id and r.kind = 'kudos'), '[]'));
  end if;
  return j;
end $$;

create or replace function private.feed_post_json(po public.posts) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('type', 'post', 'id', po.id, 'key', -po.id, 'ts', po.created_at, 'author', po.author_id, 'kind', po.kind,
    'sport', po.sport, 'title', po.title, 'body', po.body, 'stats', po.stats, 'section_id', po.section_id, 'board', po.board_post_id is not null,
    'photos', to_jsonb(case when array_length(po.photo_paths, 1) > 0 then po.photo_paths when po.photo_path is not null then array[po.photo_path] else '{}'::text[] end),
    'likes', (select count(*) from public.post_likes x where x.post_id = po.id),
    'comments', (select count(*) from public.post_comments x where x.post_id = po.id),
    'my_like', exists (select 1 from public.post_likes x where x.post_id = po.id and x.user_id = (select auth.uid())));
$$;

-- feed timestamp of a workout: start time, else creation time if logged the same day, else noon (Kyiv) of that day
create or replace function private.log_ts(l public.workout_logs) returns timestamptz
language sql stable set search_path = '' as $$
  select coalesce(l.started_at, case when (l.created_at at time zone 'Europe/Kyiv')::date = l.day then l.created_at
                                     else (l.day + time '12:00') at time zone 'Europe/Kyiv' end);
$$;

-- ---------- public RPCs ----------
-- one page of the feed, newest first; keyset = (ts, key) where key = log id or -post id
create or replace function public.feed_page(p_scope text default 'team', p_sport text default null, p_athlete uuid default null,
  p_before_ts timestamptz default null, p_before_key bigint default null, p_limit int default 15, p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); res jsonb; since timestamptz;
begin
  if uid is null or not private.is_member() then return '[]'::jsonb; end if;
  p_limit := least(greatest(coalesce(p_limit, 15), 1), 40);
  since := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 60));
  with vis as (
    select p.id from public.profiles p
    where (p.status = 'active' or exists (select 1 from public.coaches c where c.user_id = p.id))
      and (p_athlete is null or p.id = p_athlete)
      and (p_athlete is not null or coalesce(p_scope, 'team') = 'team' or p.id = uid
        or (p_scope = 'section' and (
              exists (select 1 from public.section_members a join public.section_members b on b.section_id = a.section_id where a.athlete_id = p.id and b.athlete_id = uid)
           or exists (select 1 from public.section_members a join public.section_coaches b on b.section_id = a.section_id where a.athlete_id = p.id and b.user_id = uid)
           or exists (select 1 from public.section_coaches a join public.section_members b on b.section_id = a.section_id where a.user_id = p.id and b.athlete_id = uid)))
        or (p_scope = 'follow' and exists (select 1 from public.follows f where f.follower_id = uid and f.followee_id = p.id)))
  ), logs as (
    select l, private.log_ts(l) ts from public.workout_logs l join vis on vis.id = l.athlete_id
    where l.status = 'done' and l.day >= (since at time zone 'Europe/Kyiv')::date - 1
      and (p_sport is null or l.sport = p_sport)
  ), items as (
    select 'log' t, (x.l).id key, x.ts, x.l lrow, null::public.posts prow from logs x where x.ts > since
    union all
    select 'post', -po.id, po.created_at, null::public.workout_logs, po from public.posts po join vis on vis.id = po.author_id
    where po.created_at > since and po.log_id is null and (p_sport is null or po.sport = p_sport)
      and not (po.kind = 'workout' and po.source = 'app' and exists (
        select 1 from public.workout_logs l where l.athlete_id = po.author_id and l.status = 'done' and l.sport = po.sport
          and l.title = po.title and l.day = (po.created_at at time zone 'Europe/Kyiv')::date))
  ), pg as (
    select * from items
    where p_before_ts is null or (ts, key) < (p_before_ts, coalesce(p_before_key, 9223372036854775807))
    order by ts desc, key desc limit p_limit
  )
  select coalesce(jsonb_agg(case when t = 'log' then private.feed_log_json(lrow, ts, false) else private.feed_post_json(prow) end order by ts desc, key desc), '[]')
  into res from pg;
  return res;
end $$;

-- one workout with route (700 pts), streams, photos, comments and reactions
create or replace function public.feed_log(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.workout_logs;
begin
  if not private.log_visible(p_id) then return null; end if;
  select * into l from public.workout_logs where id = p_id;
  return private.feed_log_json(l, private.log_ts(l), true);
end $$;

-- athletes with a workout or post in the last 24 h (story row), newest first
create or replace function public.feed_stories() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a, 'ts', ts) order by ts desc), '[]') from (
    select a, max(ts) ts from (
      select l.athlete_id a, private.log_ts(l) ts from public.workout_logs l where l.status = 'done' and l.day >= current_date - 2
      union all select po.author_id, po.created_at from public.posts po where po.created_at > now() - interval '1 day') z
    join public.profiles p on p.id = z.a
    where private.is_member() and ts > now() - interval '1 day' and ts <= now() + interval '1 hour'
      and (p.status = 'active' or exists (select 1 from public.coaches c where c.user_id = p.id))
    group by a) q;
$$;

-- athlete profile header: totals over p_days (numbers hidden when the athlete hides them), follow state
create or replace function public.feed_profile(p_user uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
      'followers', (select count(*) from public.follows f where f.followee_id = p_user))
    from public.workout_logs l where l.athlete_id = p_user and l.status = 'done' and l.day > current_date - d);
end $$;

revoke all on function public.feed_page(text, text, uuid, timestamptz, bigint, int, int) from public, anon;
revoke all on function public.feed_log(bigint) from public, anon;
revoke all on function public.feed_stories() from public, anon;
revoke all on function public.feed_profile(uuid, int) from public, anon;
grant execute on function public.feed_page(text, text, uuid, timestamptz, bigint, int, int) to authenticated;
grant execute on function public.feed_log(bigint) to authenticated;
grant execute on function public.feed_stories() to authenticated;
grant execute on function public.feed_profile(uuid, int) to authenticated;
revoke all on function private.feed_log_json(public.workout_logs, timestamptz, boolean) from public, anon;
revoke all on function private.feed_post_json(public.posts) from public, anon;
revoke all on function private.poly_pts(text, double precision, int) from public, anon;

-- realtime for live counters is not needed; the feed refreshes on pull-to-refresh
