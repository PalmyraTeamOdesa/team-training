-- Athlete self-service editing of own workout_logs.
-- Manual edits are recorded so a later Strava re-sync cannot silently overwrite them.
-- The coach still owns the plan (plan_weeks + plan_guard stay unchanged).

alter table public.workout_logs
  add column if not exists edited_by_user boolean not null default false,
  add column if not exists edited_fields text[] not null default '{}',
  add column if not exists edited_at timestamptz;

-- Mark fields the athlete changed. Service-role / Strava sync has auth.uid() is null
-- and must not clear or set these flags, otherwise a fill-in would look like a user edit
-- (or wipe a real one). Coaches keep write access but do not flip the flag.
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

drop trigger if exists workout_logs_touch_edits on public.workout_logs;
create trigger workout_logs_touch_edits
  before update on public.workout_logs
  for each row
  execute function private.workout_logs_touch_edits();

-- Explicit athlete/coach write policies (same access as logs_own, but UPDATE
-- cannot reassign athlete_id). Section coaches keep their existing SELECT policy.
drop policy if exists logs_own on public.workout_logs;

create policy logs_select_own on public.workout_logs
  for select to authenticated
  using (athlete_id = (select auth.uid()) or (select private.is_coach()));

create policy logs_insert_own on public.workout_logs
  for insert to authenticated
  with check (athlete_id = (select auth.uid()) or (select private.is_coach()));

create policy logs_update_own on public.workout_logs
  for update to authenticated
  using (athlete_id = (select auth.uid()) or (select private.is_coach()))
  with check (athlete_id = (select auth.uid()) or (select private.is_coach()));

create policy logs_delete_own on public.workout_logs
  for delete to authenticated
  using (athlete_id = (select auth.uid()) or (select private.is_coach()));

-- Authors can update title/body/stats on their own feed posts after editing a log.
-- author_id must stay the same. Pending/blocked still denied by blocked_deny / is_locked.
drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts
  for update to authenticated
  using (author_id = (select auth.uid()) or (select private.is_coach()))
  with check (author_id = (select auth.uid()) or (select private.is_coach()));
