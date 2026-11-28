-- Fix workout_logs_touch_edits: `text[] || 'title'` is parsed as an array literal
-- ("malformed array literal: title"). Use array_append instead.

create or replace function private.workout_logs_touch_edits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fields text[] := '{}';
begin
  new.athlete_id := old.athlete_id;

  if auth.uid() is null then
    new.edited_by_user := old.edited_by_user;
    new.edited_fields := old.edited_fields;
    new.edited_at := old.edited_at;
    return new;
  end if;

  if auth.uid() is distinct from old.athlete_id then
    return new;
  end if;

  if new.title is distinct from old.title then fields := array_append(fields, 'title'); end if;
  if new.sport is distinct from old.sport then fields := array_append(fields, 'sport'); end if;
  if new.day is distinct from old.day then fields := array_append(fields, 'day'); end if;
  if new.started_at is distinct from old.started_at then fields := array_append(fields, 'started_at'); end if;
  if new.duration_min is distinct from old.duration_min then fields := array_append(fields, 'duration_min'); end if;
  if new.distance is distinct from old.distance then fields := array_append(fields, 'distance'); end if;
  if new.avg_power is distinct from old.avg_power then fields := array_append(fields, 'avg_power'); end if;
  if new.np is distinct from old.np then fields := array_append(fields, 'np'); end if;
  if new.avg_hr is distinct from old.avg_hr then fields := array_append(fields, 'avg_hr'); end if;
  if new.max_hr is distinct from old.max_hr then fields := array_append(fields, 'max_hr'); end if;
  if new.kcal is distinct from old.kcal then fields := array_append(fields, 'kcal'); end if;
  if new.rpe is distinct from old.rpe then fields := array_append(fields, 'rpe'); end if;
  if new.pace_sec is distinct from old.pace_sec then fields := array_append(fields, 'pace_sec'); end if;
  if new.tss is distinct from old.tss then fields := array_append(fields, 'tss'); end if;
  if new.note is distinct from old.note then fields := array_append(fields, 'note'); end if;
  if new.status is distinct from old.status then fields := array_append(fields, 'status'); end if;
  if new.skip_reason is distinct from old.skip_reason then fields := array_append(fields, 'skip_reason'); end if;

  if fields <> '{}' then
    new.edited_by_user := true;
    new.edited_fields := (select array(select distinct unnest(coalesce(old.edited_fields, '{}'::text[]) || fields) order by 1));
    new.edited_at := now();
  else
    new.edited_by_user := old.edited_by_user;
    new.edited_fields := old.edited_fields;
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

revoke all on function private.workout_logs_touch_edits() from public, anon, authenticated;
