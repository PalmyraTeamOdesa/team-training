-- v12: feed items carry the author's section ids (for «Секція · час» under the name). Replaces two private builders only.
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
    'has_streams', full_ and l.streams is not null,
    'secs', (select coalesce(jsonb_agg(m.section_id order by m.section_id), '[]') from public.section_members m where m.athlete_id = l.athlete_id));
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
    'my_like', exists (select 1 from public.post_likes x where x.post_id = po.id and x.user_id = (select auth.uid())),
    'secs', (select coalesce(jsonb_agg(m.section_id order by m.section_id), '[]') from public.section_members m where m.athlete_id = po.author_id));
$$;

revoke all on function private.feed_log_json(public.workout_logs, timestamptz, boolean) from public, anon;
revoke all on function private.feed_post_json(public.posts) from public, anon;
