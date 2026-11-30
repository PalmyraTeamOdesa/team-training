-- v18: richer manual activities (per-sport fields). Additive only.
alter table public.workout_logs
  add column if not exists moving_sec integer check (moving_sec is null or (moving_sec >= 0 and moving_sec <= 86400)),
  add column if not exists max_speed numeric check (max_speed is null or (max_speed >= 0 and max_speed <= 200)),
  add column if not exists temp_c numeric check (temp_c is null or (temp_c >= -60 and temp_c <= 60)),
  add column if not exists details jsonb;

comment on column public.workout_logs.moving_sec is 'Moving time in seconds (manual entry keeps the seconds; duration_min stays the rounded minutes).';
comment on column public.workout_logs.max_speed is 'Max speed, km/h.';
comment on column public.workout_logs.temp_c is 'Air/water temperature, °C.';
comment on column public.workout_logs.details is 'Sport-specific extras from the manual form: avg_speed, bike_type, max_cadence, kj, surface, steps, pool_m, water, stroke, strokes, swolf, feel, weather.';

-- edit tracking: also record the new and the previously untracked numeric fields
create or replace function private.workout_logs_touch_edits()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  fields text[] := '{}';
begin
  new.athlete_id := old.athlete_id;
  if auth.uid() is null then
    new.edited_by_user := old.edited_by_user; new.edited_fields := old.edited_fields; new.edited_at := old.edited_at;
    return new;
  end if;
  if auth.uid() is distinct from old.athlete_id then return new; end if;
  if new.title is distinct from old.title then fields := array_append(fields, 'title'); end if;
  if new.sport is distinct from old.sport then fields := array_append(fields, 'sport'); end if;
  if new.day is distinct from old.day then fields := array_append(fields, 'day'); end if;
  if new.started_at is distinct from old.started_at then fields := array_append(fields, 'started_at'); end if;
  if new.duration_min is distinct from old.duration_min then fields := array_append(fields, 'duration_min'); end if;
  if new.distance is distinct from old.distance then fields := array_append(fields, 'distance'); end if;
  if new.avg_power is distinct from old.avg_power then fields := array_append(fields, 'avg_power'); end if;
  if new.np is distinct from old.np then fields := array_append(fields, 'np'); end if;
  if new.max_power is distinct from old.max_power then fields := array_append(fields, 'max_power'); end if;
  if new.avg_hr is distinct from old.avg_hr then fields := array_append(fields, 'avg_hr'); end if;
  if new.max_hr is distinct from old.max_hr then fields := array_append(fields, 'max_hr'); end if;
  if new.cadence is distinct from old.cadence then fields := array_append(fields, 'cadence'); end if;
  if new.elevation_m is distinct from old.elevation_m then fields := array_append(fields, 'elevation_m'); end if;
  if new.kcal is distinct from old.kcal then fields := array_append(fields, 'kcal'); end if;
  if new.rpe is distinct from old.rpe then fields := array_append(fields, 'rpe'); end if;
  if new.pace_sec is distinct from old.pace_sec then fields := array_append(fields, 'pace_sec'); end if;
  if new.tss is distinct from old.tss then fields := array_append(fields, 'tss'); end if;
  if new.note is distinct from old.note then fields := array_append(fields, 'note'); end if;
  if new.status is distinct from old.status then fields := array_append(fields, 'status'); end if;
  if new.skip_reason is distinct from old.skip_reason then fields := array_append(fields, 'skip_reason'); end if;
  if new.moving_sec is distinct from old.moving_sec then fields := array_append(fields, 'moving_sec'); end if;
  if new.max_speed is distinct from old.max_speed then fields := array_append(fields, 'max_speed'); end if;
  if new.temp_c is distinct from old.temp_c then fields := array_append(fields, 'temp_c'); end if;
  if new.details is distinct from old.details then fields := array_append(fields, 'details'); end if;
  if fields <> '{}' then
    new.edited_by_user := true;
    new.edited_fields := (select array(select distinct unnest(coalesce(old.edited_fields, '{}'::text[]) || fields) order by 1));
    new.edited_at := now();
  else
    new.edited_by_user := old.edited_by_user; new.edited_fields := old.edited_fields; new.edited_at := old.edited_at;
  end if;
  return new;
end;
$function$;

-- feed JSON: expose the new manual fields (only when the author's numbers are visible)
create or replace function private.feed_log_json(l public.workout_logs, p_ts timestamptz, p_detail boolean)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  uid uuid := auth.uid(); full_ boolean; own boolean; kid boolean; route jsonb; j jsonb; ph text[]; cap text;
begin
  own := l.athlete_id = uid or private.is_coach();
  full_ := private.feed_full(l.athlete_id);
  select coalesce(p.age, 30) < 18 into kid from public.profiles p where p.id = l.athlete_id;
  if full_ and (own or not kid) and l.route_polyline is not null then
    route := private.poly_pts(l.route_polyline, case when own then 0 else 200 end, case when p_detail then 700 else 48 end);
  end if;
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
      'tss', l.tss, 'intensity', l.intensity, 'device', l.device,
      'moving_sec', l.moving_sec, 'max_speed', l.max_speed, 'temp_c', l.temp_c, 'rpe', l.rpe, 'details', l.details));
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
end $function$;
