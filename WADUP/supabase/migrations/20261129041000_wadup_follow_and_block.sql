begin;

create table wadup_private.member_follows (
  follower uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key(follower,target),
  check(follower<>target)
);
create index member_follows_incoming on wadup_private.member_follows(target,follower);

create table wadup_private.member_blocks (
  member uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  primary key(member,target),
  check(member<>target)
);

create table wadup_private.member_reports (
  reporter uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  reason text not null check(char_length(reason) between 1 and 500),
  created_at timestamptz not null default statement_timestamp(),
  reviewed_at timestamptz,
  primary key(reporter,target),
  check(reporter<>target)
);
alter table wadup_private.member_follows enable row level security;
alter table wadup_private.member_blocks enable row level security;
alter table wadup_private.member_reports enable row level security;
revoke all on wadup_private.member_follows,wadup_private.member_blocks,wadup_private.member_reports from public,anon,authenticated;

create function wadup_private.members_blocked(a uuid,b uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from wadup_private.member_blocks m where (m.member=a and m.target=b) or (m.member=b and m.target=a));
$$;

create function wadup_private.mutual_friends(a uuid,b uuid) returns boolean
language sql stable set search_path='' as $$
  select not wadup_private.members_blocked(a,b)
    and exists(select from wadup_private.member_follows f where f.follower=a and f.target=b)
    and exists(select from wadup_private.member_follows f where f.follower=b and f.target=a);
$$;

create function public.wadup_social_profile(profile_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'following', (select count(*) from wadup_private.member_follows f where f.follower=profile_id),
    'followers', (select count(*) from wadup_private.member_follows f where f.target=profile_id),
    'i_follow',exists(select from wadup_private.member_follows f where f.follower=auth.uid() and f.target=profile_id),
    'friends',wadup_private.mutual_friends(auth.uid(),profile_id),
    'blocked_by_me',exists(select from wadup_private.member_blocks b where b.member=auth.uid() and b.target=profile_id),
    'can_follow',auth.uid() is not null and auth.uid()<>profile_id and not wadup_private.members_blocked(auth.uid(),profile_id)
  );
$$;

create function public.wadup_profile_connections(profile_id uuid,direction text)
returns table(id uuid,username text,display_name text)
language sql stable security definer set search_path='' as $$
  select p.id,p.username,p.display_name
  from wadup_private.member_follows f
  join public.profiles p on p.id=case when direction='followers' then f.follower else f.target end
  where ((direction='followers' and f.target=profile_id) or (direction='following' and f.follower=profile_id))
    and not coalesce(p.is_suspended,false)
    and not wadup_private.members_blocked(auth.uid(),profile_id)
    and not wadup_private.members_blocked(auth.uid(),p.id)
  order by p.username limit 100;
$$;

create function public.wadup_my_following() returns setof uuid
language sql stable security definer set search_path='' as $$
  select f.target from wadup_private.member_follows f
  where f.follower=auth.uid() and not wadup_private.members_blocked(f.follower,f.target);
$$;

create function public.wadup_my_friends()
returns table(id uuid,username text,display_name text)
language sql stable security definer set search_path='' as $$
  select p.id,p.username,p.display_name from wadup_private.member_follows f
  join public.profiles p on p.id=f.target
  where f.follower=auth.uid() and not coalesce(p.is_suspended,false) and wadup_private.mutual_friends(f.follower,f.target)
  order by p.username limit 200;
$$;

create function public.wadup_change_connection(actor uuid,profile_id uuid,action text,message text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if actor is null or profile_id is null or actor=profile_id or not exists(
    select from public.profiles p where p.id=profile_id and not coalesce(p.is_suspended,false)
  ) then raise exception 'Profile unavailable' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wadup-friends:'||least(actor,profile_id)::text||greatest(actor,profile_id)::text,0));

  if action='follow' then
    if wadup_private.members_blocked(actor,profile_id) then raise exception 'Follow unavailable' using errcode='22023'; end if;
    insert into wadup_private.member_follows(follower,target) values(actor,profile_id) on conflict do nothing;
  elsif action='unfollow' then
    delete from wadup_private.member_follows f where f.follower=actor and f.target=profile_id;
  elsif action='block' then
    insert into wadup_private.member_blocks(member,target) values(actor,profile_id) on conflict do nothing;
    delete from wadup_private.member_follows f
      where (f.follower=actor and f.target=profile_id) or (f.follower=profile_id and f.target=actor);
  elsif action='unblock' then
    delete from wadup_private.member_blocks b where b.member=actor and b.target=profile_id;
  elsif action='report' and char_length(btrim(message)) between 1 and 500 then
    insert into wadup_private.member_reports(reporter,target,reason) values(actor,profile_id,btrim(message)) on conflict do nothing;
  else
    raise exception 'Invalid connection action' using errcode='22023';
  end if;
end;
$$;

create function public.wadup_profile_reports() returns table(target uuid,username text,reporter uuid,reason text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select r.target,p.username,r.reporter,r.reason,r.created_at
  from wadup_private.member_reports r join public.profiles p on p.id=r.target
  where r.reviewed_at is null order by r.created_at desc limit 100;
$$;

create function public.wadup_review_profile_report(profile_id uuid,reporter_id uuid) returns void
language sql security definer set search_path='' as $$
  update wadup_private.member_reports set reviewed_at=statement_timestamp()
  where target=profile_id and reporter=reporter_id and reviewed_at is null;
$$;

revoke execute on function wadup_private.members_blocked(uuid,uuid),wadup_private.mutual_friends(uuid,uuid),
  public.wadup_social_profile(uuid),public.wadup_profile_connections(uuid,text),public.wadup_my_following(),
  public.wadup_my_friends(),public.wadup_change_connection(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.wadup_social_profile(uuid),public.wadup_profile_connections(uuid,text) to anon,authenticated;
grant execute on function public.wadup_my_following(),public.wadup_my_friends() to authenticated;
grant execute on function public.wadup_change_connection(uuid,uuid,text,text) to service_role;
revoke execute on function public.wadup_profile_reports(),public.wadup_review_profile_report(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.wadup_profile_reports(),public.wadup_review_profile_report(uuid,uuid) to service_role;

commit;
