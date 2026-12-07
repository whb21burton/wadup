begin;

alter table public.profiles
  add column display_name text check (char_length(display_name) <= 60),
  add column biography text check (char_length(biography) <= 500),
  add column public_hometown text check (char_length(public_hometown) <= 100),
  add column avatar_path text check (char_length(avatar_path) <= 100);

revoke select, insert, update on public.profiles from public, anon, authenticated;
revoke select (email, phone), insert (is_local, account_type, is_suspended),
  update (is_local, account_type, is_suspended) on public.profiles from public, anon, authenticated;
grant select (id, username, city, is_local, account_type, created_at, is_suspended,
  display_name, biography, public_hometown, avatar_path) on public.profiles to anon, authenticated;

-- Activity feeds use separate venue-level views. Per-user statistics stay private.
revoke select on public.user_saved_stats, public.user_checkin_stats from public, anon, authenticated;

create schema if not exists wadup_private;
revoke all on schema wadup_private from public, anon, authenticated;
create function wadup_private.seed_profile_details() returns trigger
language plpgsql security definer set search_path = '' as $$
declare metadata jsonb;
begin
  select raw_user_meta_data into metadata from auth.users where id = new.id;
  if metadata ? 'wadup_profile' then
    update public.profiles set
      display_name = nullif(left(btrim(metadata #>> '{wadup_profile,display_name}'), 60), ''),
      biography = nullif(left(btrim(metadata #>> '{wadup_profile,biography}'), 500), ''),
      public_hometown = nullif(left(btrim(metadata #>> '{wadup_profile,public_hometown}'), 100), '')
    where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.seed_profile_details() from public, anon, authenticated;
create trigger seed_wadup_profile_details after insert on public.profiles
for each row execute function wadup_private.seed_profile_details();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', true, 262144, array['image/webp']);

create table public.saved_events (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  event_key text not null check (char_length(event_key) between 1 and 400),
  event_name text not null check (char_length(event_name) between 1 and 200),
  event_date date not null,
  event_time time,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  primary key(user_id, event_key)
);
alter table public.saved_events enable row level security;
revoke all on public.saved_events from public, anon, authenticated;
grant select, insert, delete on public.saved_events to authenticated;
grant all on public.saved_events to service_role;
create policy saved_events_read_own on public.saved_events for select to authenticated using ((select auth.uid()) = user_id);
create policy saved_events_insert_own on public.saved_events for insert to authenticated with check ((select auth.uid()) = user_id);
create policy saved_events_delete_own on public.saved_events for delete to authenticated using ((select auth.uid()) = user_id);

commit;
