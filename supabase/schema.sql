-- Challenge 2027: komplett in einem Rutsch ausführen (Supabase > SQL Editor).
-- Den Platzhalter in private.invite vorher ersetzen; der echte Code gehört nicht ins Repo.
begin;

create schema private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table private.invite (code text not null);
insert into private.invite values ('EINLADUNGSCODE');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 16),
  slot int not null unique check (slot between 0 and 2),
  created_at timestamptz not null default now()
);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  day date not null check (day between '2027-01-01' and '2027-12-31'),
  kind text not null check (kind in ('push', 'pull')),
  reps int not null check (reps between 1 and 1000),
  source text not null check (source in ('camera', 'manual')),
  created_at timestamptz not null default now()
);
create index on public.entries (user_id, day);

-- Bis einschließlich backfill_until darf man vergangene Tage nachtragen (Startphase).
create table public.config (id boolean primary key default true check (id), backfill_until date not null);
insert into public.config (backfill_until) values ('2027-01-07');

create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid())) $$;

create function private.day_open(d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select d = t.today or (d < t.today and t.today <= (select backfill_until from public.config))
  from (select (now() at time zone 'Europe/Berlin')::date as today) t
$$;

revoke all on function private.is_member(), private.day_open(date) from public;
grant execute on function private.is_member(), private.day_open(date) to authenticated;

-- Beitritt nur mit Code und nur für drei Leute.
create function public.join_challenge(p_name text, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare s int;
begin
  if auth.uid() is null then raise exception 'Nicht eingeloggt'; end if;
  if not exists (select 1 from private.invite where code = trim(p_code)) then
    raise exception 'Einladungscode stimmt nicht';
  end if;
  perform pg_advisory_xact_lock(2027);
  select min(g) into s from generate_series(0, 2) g where g not in (select slot from public.profiles);
  if s is null then raise exception 'Die Challenge ist schon voll'; end if;
  insert into public.profiles (id, name, slot) values (auth.uid(), trim(p_name), s);
end $$;
revoke all on function public.join_challenge(text, text) from public, anon;
grant execute on function public.join_challenge(text, text) to authenticated;

create view public.daily with (security_invoker = true) as
  select user_id, day,
    coalesce(sum(reps) filter (where kind = 'push'), 0)::int as push,
    coalesce(sum(reps) filter (where kind = 'pull'), 0)::int as pull
  from public.entries group by user_id, day;

alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.config enable row level security;
alter table private.invite enable row level security;

revoke all on public.profiles, public.entries, public.config, public.daily from anon, authenticated;
grant select on public.profiles, public.entries, public.config, public.daily to authenticated;
grant insert (day, kind, reps, source), delete on public.entries to authenticated;

create policy "Mitglieder lesen" on public.profiles for select to authenticated using ((select private.is_member()));
create policy "Mitglieder lesen" on public.config for select to authenticated using ((select private.is_member()));
create policy "Mitglieder lesen" on public.entries for select to authenticated using ((select private.is_member()));
create policy "Eigene eintragen" on public.entries for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member()) and private.day_open(day));
create policy "Eigene löschen" on public.entries for delete to authenticated
  using (user_id = (select auth.uid()) and private.day_open(day));

alter publication supabase_realtime add table public.entries, public.profiles;

commit;
