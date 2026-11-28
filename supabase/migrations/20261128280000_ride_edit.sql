-- Event (ride) editing: place, section audience, cancel, updated_at,
-- tighter RLS (admin + section coaches / owner), and notifications
-- for date/time/place/cancel/delete. Titles containing [ТЕСТ] never
-- notify or push, so tests cannot reach real users.

alter table public.rides
  add column if not exists place text not null default '',
  add column if not exists section_id text references public.sections(id) on delete set null,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by uuid references auth.users(id) on delete set null;

create index if not exists rides_section_idx on public.rides (section_id);

-- ---------- helpers ----------
create or replace function private.ride_is_test(title text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(title, '') ~* '\[ТЕСТ\]';
$$;

create or replace function private.can_manage_ride(r public.rides) returns boolean
language sql stable security definer set search_path = '' as $$
  select
    private.is_coach()
    or (r.section_id is not null and private.is_section_coach(r.section_id))
    or (
      r.created_by is not distinct from (select auth.uid())
      and r.section_id is not null
      and exists (
        select 1 from public.section_coaches sc
        where sc.user_id = (select auth.uid())
      )
    );
$$;

create or replace function private.can_write_ride(r public.rides) returns boolean
language sql stable security definer set search_path = '' as $$
  select
    private.is_coach()
    or (r.section_id is not null and private.is_section_coach(r.section_id));
$$;

grant execute on function private.ride_is_test(text), private.can_manage_ride(public.rides), private.can_write_ride(public.rides) to authenticated;

drop policy if exists rides_coach on public.rides;

create policy rides_insert on public.rides for insert to authenticated
  with check ((select private.can_write_ride(rides)));

create policy rides_update on public.rides for update to authenticated
  using ((select private.can_manage_ride(rides)))
  with check ((select private.can_write_ride(rides)));

create policy rides_delete on public.rides for delete to authenticated
  using ((select private.can_manage_ride(rides)));

-- ---------- meta + Ukrainian when-text ----------
create or replace function private.rides_set_meta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if new.cancelled_at is not null and (tg_op = 'INSERT' or old.cancelled_at is null) then
    new.cancelled_by := coalesce(new.cancelled_by, auth.uid());
  end if;
  if new.cancelled_at is null then
    new.cancelled_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists rides_set_meta on public.rides;
create trigger rides_set_meta before update on public.rides
  for each row execute function private.rides_set_meta();

create or replace function private.ride_when(ts timestamptz) returns text
language sql stable set search_path = '' as $$
  select case
    when ts is null then ''
    else (array['неділя','понеділок','вівторок','середа','четвер','пʼятниця','субота'])
           [extract(dow from timezone('Europe/Kyiv', ts))::int + 1]
         || ', ' || to_char(timezone('Europe/Kyiv', ts), 'DD.MM · HH24:MI')
  end;
$$;

create or replace function private.ride_notify_ids(r public.rides, p_also_section text, p_exclude uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select x.id from (
    select p.id
      from public.profiles p
     where p.status = 'active'
       and r.section_id is null
    union
    select m.athlete_id
      from public.section_members m
      join public.profiles p on p.id = m.athlete_id and p.status = 'active'
     where r.section_id is not null and m.section_id = r.section_id
    union
    select c.user_id
      from public.section_coaches c
     where r.section_id is not null and c.section_id = r.section_id
    union
    select m.athlete_id
      from public.section_members m
      join public.profiles p on p.id = m.athlete_id and p.status = 'active'
     where p_also_section is not null and m.section_id = p_also_section
    union
    select c.user_id
      from public.section_coaches c
     where p_also_section is not null and c.section_id = p_also_section
    union
    select rp.user_id
      from public.ride_participants rp
     where rp.ride_id = r.id
    union
    select a.user_id from public.coaches a
  ) x
  where x.id is distinct from p_exclude;
$$;

create or replace function private.notify_ride(r public.rides, p_title text, p_body text, p_also_section text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.ride_is_test(r.title) then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, link)
  select i, 'announce', p_title, left(p_body, 240), jsonb_build_object('t', 'events')
  from private.ride_notify_ids(r, p_also_section, auth.uid()) i;
end;
$$;

create or replace function private.rides_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  title text;
  body text;
  bits text := '';
  also text;
begin
  if tg_op = 'INSERT' then
    if private.ride_is_test(new.title) then
      return new;
    end if;
    -- Club-wide creates are still announced in team chat by the client.
    -- Section-scoped creates notify only that section (no global announce).
    if new.section_id is not null then
      perform private.notify_ride(
        new,
        'Нова подія',
        'Нова подія: ' || new.title
          || case when new.starts_at is not null then '. ' || private.ride_when(new.starts_at) else '' end
          || case when nullif(new.place, '') is not null then ', ' || new.place else '' end
          || '. Відмічайтесь «Їду» у Секції → Клуб → Події.',
        null
      );
    end if;
    return new;
  end if;

  if private.ride_is_test(old.title) or private.ride_is_test(new.title) then
    return new;
  end if;

  if new.cancelled_at is not null and old.cancelled_at is null then
    perform private.notify_ride(
      new,
      'Подію скасовано',
      'Подію скасовано: ' || new.title
        || case when new.starts_at is not null then '. ' || private.ride_when(new.starts_at) else '' end
        || case when nullif(new.place, '') is not null then ', ' || new.place else '' end,
      old.section_id
    );
    return new;
  end if;

  if new.cancelled_at is null and old.cancelled_at is not null then
    perform private.notify_ride(
      new,
      'Подію відновлено',
      'Подію відновлено: ' || new.title
        || case when new.starts_at is not null then '. ' || private.ride_when(new.starts_at) else '' end
        || case when nullif(new.place, '') is not null then ', ' || new.place else '' end,
      old.section_id
    );
    return new;
  end if;

  -- Significant edits only: title, date/time, place, audience. Not description.
  if new.starts_at is not distinct from old.starts_at
     and new.place is not distinct from old.place
     and new.title is not distinct from old.title
     and new.section_id is not distinct from old.section_id then
    return new;
  end if;

  if new.starts_at is distinct from old.starts_at then
    bits := bits || ' Новий час: ' || coalesce(private.ride_when(new.starts_at), 'буде повідомлено окремо') || '.';
  end if;
  if new.place is distinct from old.place then
    bits := bits || ' Нове місце: ' || coalesce(nullif(new.place, ''), 'не вказано') || '.';
  end if;
  if new.title is distinct from old.title then
    bits := bits || ' Нова назва (було: ' || old.title || ').';
  end if;
  if new.section_id is distinct from old.section_id then
    bits := bits || ' Змінено, для кого ця подія.';
  end if;

  also := case when new.section_id is distinct from old.section_id then old.section_id else null end;
  perform private.notify_ride(new, 'Подію змінено', 'Подію змінено: ' || new.title || '.' || bits, also);
  return new;
end;
$$;

drop trigger if exists rides_notify on public.rides;
create trigger rides_notify after insert or update on public.rides
  for each row execute function private.rides_notify();

create or replace function private.rides_notify_del() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.ride_is_test(old.title) then
    return old;
  end if;
  -- Already-cancelled events were announced at cancel time.
  if old.cancelled_at is not null then
    return old;
  end if;
  perform private.notify_ride(
    old,
    'Подію видалено',
    'Подію видалено: ' || old.title
      || case when old.starts_at is not null then '. ' || private.ride_when(old.starts_at) else '' end,
    null
  );
  return old;
end;
$$;

drop trigger if exists rides_notify_del on public.rides;
create trigger rides_notify_del before delete on public.rides
  for each row execute function private.rides_notify_del();

-- Test / throwaway announces must never fan out to the team.
create or replace function private.on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n text; b text; lk jsonb;
begin
  select full_name into n from public.profiles where id = new.sender_id;
  if new.kind = 'dm' then
    perform private.notify_link(
      new.recipient_id, 'dm',
      'Повідомлення від ' || coalesce(n, ''),
      left(new.body, 140),
      jsonb_build_object('t', 'dm', 'a', new.sender_id)
    );
  elsif new.kind = 'announce' then
    if new.body ~* '\[ТЕСТ\]' then
      return new;
    end if;
    lk := jsonb_build_object('t', case when new.body ~* 'заїзд' then 'events' else 'feed' end);
    insert into public.notifications (user_id, kind, title, body, link)
    select p.id, 'announce', 'Оголошення тренера', left(new.body, 200), lk
    from public.profiles p
    where p.status = 'active' and p.id <> new.sender_id;
  elsif new.kind = 'chat' then
    lk := jsonb_build_object('t', 'teamchat');
    b := coalesce(split_part(n, ' ', 1), '') || ': ' || left(new.body, 160);
    with rcpt as (
      select p.id as u from public.profiles p
      where p.status = 'active' and p.id <> new.sender_id
    ), upd as (
      update public.notifications ntf
        set body = b, created_at = now(), link = lk, title = 'Загальний чат'
      from rcpt
      where ntf.user_id = rcpt.u and ntf.kind = 'chat' and not ntf.read
      returning ntf.user_id
    )
    insert into public.notifications (user_id, kind, title, body, link)
    select r.u, 'chat', 'Загальний чат', b, lk
    from rcpt r
    where r.u not in (select user_id from upd);
  end if;
  return new;
end;
$$;
