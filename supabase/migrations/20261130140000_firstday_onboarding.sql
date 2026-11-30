-- «Перший день» wizard: shown once to an athlete right after approval
alter table public.profiles add column if not exists onboarding_due boolean not null default false;
alter table public.profiles add column if not exists onboarding_done_at timestamptz;
create or replace function public.firstday_on_approve() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'active' and old.status is distinct from 'active' and new.onboarding_done_at is null then
    new.onboarding_due := true;
  end if;
  return new;
end $$;
drop trigger if exists profiles_firstday on public.profiles;
create trigger profiles_firstday before update of status on public.profiles for each row execute function public.firstday_on_approve();
