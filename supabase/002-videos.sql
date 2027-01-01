-- Profilbilder, Videos der Sätze (7 Tage), nur noch Kamera. Nach schema.sql ausführen.
begin;

alter table public.profiles add column avatar text check (avatar like id::text || '/%');
alter table public.entries add column video text check (video like user_id::text || '/%');
grant update (avatar) on public.profiles to authenticated;
grant insert (video) on public.entries to authenticated;
create policy "Eigenes Bild" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy "Eigene eintragen" on public.entries;
create policy "Eigene eintragen" on public.entries for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member()) and private.day_open(day) and source = 'camera');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 300000, array['image/jpeg']),
  ('sets', 'sets', false, 50000000, array['video/mp4', 'video/webm']);

create policy "Challenge lesen" on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'sets') and (select private.is_member()));
create policy "Challenge hochladen" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'sets') and (select private.is_member())
    and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Eigene Dateien jederzeit, abgelaufene Videos räumt auf, wer die Seite zuerst öffnet.
create policy "Challenge löschen" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'sets') and (select private.is_member())
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or (bucket_id = 'sets' and created_at < now() - interval '7 days')));

create function public.storage_used() returns bigint
language sql stable security definer set search_path = '' as $$
  select case when private.is_member()
    then (select coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint from storage.objects) end
$$;
revoke all on function public.storage_used() from public, anon;
grant execute on function public.storage_used() to authenticated;

commit;
