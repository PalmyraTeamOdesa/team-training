-- v21: «Навантаження секцій» for the admin and section coaches. Additive only: one read-only RPC.
-- Admin (public.coaches) sees every section; a section coach sees only the sections in public.section_coaches.
-- Privacy matches RLS: a section coach sees an athlete's other sports and own plan only when the athlete
-- has show_full for that coach (private.coach_sees_full); otherwise only logs of the section's sport and
-- the section board count. Load = tss, or duration·RPE²/60·1.1 (RPE 5 by default), same as the client.
-- Duplicates (same athlete+sport: same external_id, or start within ±5 min with a similar duration) are
-- counted once, keeping strava > file/garmin > manual/board, then the older row (same rule as bike_year_calc).
create or replace function public.section_load(p_period text default 'week') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); adm boolean;
  today date := (now() at time zone 'Europe/Kyiv')::date;
  ws date := date_trunc('week', (now() at time zone 'Europe/Kyiv'))::date;
  f date; t date; res jsonb;
begin
  if uid is null or not private.is_member() then raise exception 'not allowed' using errcode = '42501'; end if;
  adm := private.is_coach();
  if not adm and not exists (select 1 from public.section_coaches c where c.user_id = uid) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  if p_period = 'last' then f := ws - 7; t := ws - 1;
  elsif p_period = '4w' then f := ws - 21; t := today;
  else p_period := 'week'; f := ws; t := today; end if;

  with secs as (
    select s.* from public.sections s
    where adm or exists (select 1 from public.section_coaches c where c.section_id = s.id and c.user_id = uid)),
  mem as (
    select s.id sec, s.sport ssport, m.athlete_id a, p.full_name nm, p.paused,
           (adm or private.coach_sees_full(m.athlete_id)) full_
    from secs s join public.section_members m on m.section_id = s.id
    join public.profiles p on p.id = m.athlete_id
    where p.status = 'active' and not exists (select 1 from public.coaches c where c.user_id = m.athlete_id)),
  lg as (
    select l.id, l.athlete_id, l.day, l.sport, l.started_at, l.duration_min, l.external_id,
           coalesce(l.tss, round(coalesce(l.duration_min, 0) * power(coalesce(l.rpe, 5), 2) / 60.0 * 1.1))::numeric ld,
           case l.source when 'strava' then 3 when 'file' then 2 when 'garmin' then 2 else 1 end pr
    from public.workout_logs l
    where l.athlete_id in (select a from mem) and l.status = 'done' and l.day between today - 90 and today),
  dl as (
    select b.* from lg b where not exists (
      select 1 from lg b2 where b2.athlete_id = b.athlete_id and b2.sport = b.sport and b2.id <> b.id and (
        (b.external_id is not null and b2.external_id = b.external_id and b2.id < b.id)
        or (b.started_at is not null and b2.started_at is not null
            and abs(extract(epoch from (b2.started_at - b.started_at))) <= 300
            and (b.duration_min is null or b2.duration_min is null
                 or abs(b2.duration_min - b.duration_min) <= greatest(5, b2.duration_min * 0.15))
            and (b2.pr > b.pr or (b2.pr = b.pr and b2.id < b.id)))))),
  vl as (select m.sec, m.a, d.* from mem m join dl d on d.athlete_id = m.a and (m.full_ or d.sport = m.ssport)),
  agg as (
    select m.sec, m.a,
      coalesce(sum(v.duration_min) filter (where v.day between f and t), 0) mins,
      coalesce(sum(v.ld) filter (where v.day between f and t), 0) tss,
      coalesce(sum(v.ld * power(41.0/42, today - v.day) / 42) filter (where v.day > today - 84), 0) ctl,
      coalesce(sum(v.ld * power(6.0/7, today - v.day) / 7) filter (where v.day > today - 84), 0) atl,
      coalesce(sum(v.ld) filter (where v.day > today - 7), 0) w7,
      coalesce(sum(v.ld) filter (where v.day between today - 35 and today - 8), 0) / 4.0 base4,
      max(v.day) last_day
    from mem m left join vl v on v.sec = m.sec and v.a = m.a group by m.sec, m.a),
  pdays as (
    select m.sec, m.a, (pw.week_start + (d->>'i')::int) dd
    from mem m join public.plan_weeks pw on pw.athlete_id = m.a and m.full_
      and pw.week_start between f - 6 and least(t, today)
    cross join lateral jsonb_array_elements(coalesce(pw.days, '[]'::jsonb)) d
    where jsonb_array_length(coalesce(d->'items', '[]'::jsonb)) > 0 and not coalesce((d->>'rest')::boolean, false)
    union
    select m.sec, m.a, bp.day from mem m
    join public.board_lines bl on bl.athlete_id = m.a
    join public.board_posts bp on bp.id = bl.post_id and bp.section_id = m.sec),
  pl as (
    select p.sec, p.a, count(*) planned,
      count(*) filter (where exists (select 1 from vl v where v.sec = p.sec and v.a = p.a and v.day = p.dd)
        or exists (select 1 from public.board_posts bp join public.board_marks k on k.post_id = bp.id
                   where bp.section_id = p.sec and bp.day = p.dd and k.athlete_id = p.a and k.status in ('done','alt'))) done
    from pdays p where p.dd between f and least(t, today) group by p.sec, p.a),
  rows_ as (
    select m.sec, m.a, m.nm, m.paused, m.full_, g.mins, round(g.tss) tss, round(g.ctl, 1) ctl, round(g.atl, 1) atl,
      round(g.ctl - g.atl, 1) tsb, round(g.w7) w7, round(g.base4) base4, g.last_day,
      coalesce(pl.planned, 0) planned, coalesce(pl.done, 0) done,
      case when coalesce(pl.planned, 0) > 0 then round(100.0 * pl.done / pl.planned)::int end pct
    from mem m join agg g on g.sec = m.sec and g.a = m.a left join pl on pl.sec = m.sec and pl.a = m.a),
  fl as (
    select r.*,
      (r.tsb < -30 or (r.base4 >= 30 and r.w7 > 1.5 * r.base4)) over_,
      ((r.planned >= 2 and coalesce(r.pct, 0) < 50) or r.last_day is null or r.last_day < today - 7) under_
    from rows_ r)
  select jsonb_build_object('period', p_period, 'from', f, 'to', t, 'today', today, 'admin', adm,
    'sections', coalesce((select jsonb_agg(x.j order by x.o desc, x.sort) from (
      select s.sort, coalesce((select count(*) from fl where fl.sec = s.id and fl.over_), 0) o,
        jsonb_build_object('id', s.id, 'name', s.name, 'sport', s.sport, 'color', s.color, 'icon', s.icon,
          'athletes', (select count(*) from fl where fl.sec = s.id),
          'minutes', (select coalesce(sum(mins), 0) from fl where fl.sec = s.id),
          'tss', (select coalesce(sum(tss), 0) from fl where fl.sec = s.id),
          'planned', (select coalesce(sum(planned), 0) from fl where fl.sec = s.id),
          'done', (select coalesce(sum(done), 0) from fl where fl.sec = s.id),
          'over', (select count(*) from fl where fl.sec = s.id and fl.over_),
          'under', (select count(*) from fl where fl.sec = s.id and fl.under_ and not fl.over_),
          'members', coalesce((select jsonb_agg(jsonb_build_object('id', fl.a, 'name', fl.nm, 'paused', fl.paused, 'full', fl.full_,
              'minutes', fl.mins, 'tss', fl.tss, 'planned', fl.planned, 'done', fl.done, 'pct', fl.pct,
              'ctl', fl.ctl, 'atl', fl.atl, 'tsb', fl.tsb, 'w7', fl.w7, 'base4', fl.base4, 'last_day', fl.last_day,
              'over', fl.over_, 'under', fl.under_ and not fl.over_)
            order by fl.over_ desc, (fl.under_ and not fl.over_) desc, fl.tsb asc, fl.tss desc) from fl where fl.sec = s.id), '[]'::jsonb)) j
      from secs s) x), '[]'::jsonb))
  into res;
  return res;
end $$;
revoke all on function public.section_load(text) from public, anon;
grant execute on function public.section_load(text) to authenticated;
