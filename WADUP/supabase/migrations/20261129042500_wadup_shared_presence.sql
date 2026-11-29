begin;

create table wadup_private.presence_policy (
  singleton boolean primary key default true check(singleton),
  freshness interval not null default interval '60 minutes' check(freshness>interval '0 seconds'),
  venue_radius_meters numeric not null default 200 check(venue_radius_meters>0)
);
insert into wadup_private.presence_policy default values;

create table wadup_private.member_presence (
  member uuid primary key references public.profiles(id) on delete cascade,
  venue_id uuid not null references public.venues(id) on delete cascade,
  verified_at timestamptz not null,
  expires_at timestamptz not null,
  event_key text,
  audience text not null check(audience in ('none','all','selected')),
  selected_friends uuid[] not null default '{}'
);
create index member_presence_venue on wadup_private.member_presence(venue_id,expires_at);
alter table wadup_private.member_presence enable row level security;
revoke all on wadup_private.presence_policy,wadup_private.member_presence from public,anon,authenticated;

alter table public.saved_events
  add column attendance text not null default 'saved' check(attendance in ('saved','going')),
  add column share_with_friends boolean not null default false,
  add column venue_id uuid references public.venues(id) on delete set null;
grant update (attendance,share_with_friends) on public.saved_events to authenticated;
create policy saved_events_update_own on public.saved_events for update to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create index shared_saved_events on public.saved_events(event_key,user_id) where share_with_friends;

create function public.wadup_verify_presence(actor uuid,target uuid,sample_lat double precision,
  sample_lng double precision,accuracy_meters double precision,audience text,selected uuid[],performance text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.venues;
declare policy wadup_private.presence_policy;
declare verified timestamptz := statement_timestamp();
declare expires timestamptz;
begin
  if sample_lat is null or sample_lng is null or accuracy_meters is null
    or sample_lat not between -90 and 90 or sample_lng not between -180 and 180 or accuracy_meters<=0
    or audience is null or audience not in ('none','all','selected') or cardinality(coalesce(selected,'{}'))>30 then
    raise exception 'A recent location and valid audience are required' using errcode='22023';
  end if;
  select * into v from public.venues where id=target and not coalesce(is_hidden,false);
  if v.id is null or v.lat is null or v.lng is null or not coalesce((
    coalesce(nullif(v.categories,'{}'),array[v.category]) && array['restaurant','bars','nightlife','events','sports']
  ),false) then raise exception 'Presence verification is unavailable at this venue' using errcode='22023'; end if;
  select * into policy from wadup_private.presence_policy;
  if 1609.344*wadup_private.distance_miles(v.lat,v.lng,sample_lat,sample_lng)+accuracy_meters>policy.venue_radius_meters then
    raise exception 'Your device location did not verify you near this venue' using errcode='22023';
  end if;
  if audience='selected' and (cardinality(coalesce(selected,'{}'))=0 or exists(
    select from unnest(selected) recipient where not wadup_private.mutual_friends(actor,recipient)
  )) then raise exception 'Choose current mutual friends' using errcode='22023'; end if;
  if performance is not null and not exists(
    select from public.saved_events e where e.user_id=actor and e.event_key=performance and e.venue_id=target
      and e.event_date between (verified at time zone 'UTC')::date-1 and (verified at time zone 'UTC')::date
  ) then raise exception 'Save this showtime before verifying event presence' using errcode='22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('wadup-presence:'||actor::text,0));
  expires := verified+policy.freshness;
  insert into wadup_private.member_presence(member,venue_id,verified_at,expires_at,event_key,audience,selected_friends)
    values(actor,target,verified,expires,performance,audience,case when audience='selected' then selected else '{}' end)
    on conflict(member) do update set venue_id=excluded.venue_id,verified_at=excluded.verified_at,
      expires_at=excluded.expires_at,event_key=excluded.event_key,audience=excluded.audience,selected_friends=excluded.selected_friends
    where wadup_private.member_presence.verified_at<=excluded.verified_at;
  insert into public.checkins(venue_id,user_id)
    select target,actor where not exists(
      select from public.checkins c where c.venue_id=target and c.user_id=actor and c.created_at > verified-interval '4 hours'
    );
  return jsonb_build_object('verified_at',verified,'expires_at',expires,'audience',audience,'venue_id',target);
end;
$$;

create function public.wadup_end_presence(actor uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('wadup-presence:'||actor::text,0));
  update wadup_private.member_presence p set audience='none',selected_friends='{}',event_key=null,
    verified_at=statement_timestamp(),expires_at=statement_timestamp() where p.member=actor;
end;
$$;

create function public.wadup_my_presence() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('verified_at',p.verified_at,'expires_at',p.expires_at,'audience',p.audience,'venue_id',p.venue_id)
  from wadup_private.member_presence p where p.member=auth.uid() and p.expires_at>statement_timestamp();
$$;

create function public.wadup_friend_presence(at_venue uuid default null)
returns table(venue_id uuid,member uuid,username text,display_name text,avatar_path text,verified_at timestamptz,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select p.venue_id,p.member,u.username,u.display_name,u.avatar_path,p.verified_at,p.expires_at
  from wadup_private.member_follows f join wadup_private.member_presence p on p.member=f.target
  join public.profiles u on u.id=p.member join public.venues v on v.id=p.venue_id
  where f.follower=auth.uid() and p.expires_at>statement_timestamp() and not coalesce(u.is_suspended,false)
    and not coalesce(v.is_hidden,false) and (at_venue is null or p.venue_id=at_venue)
    and (p.audience='all' or (p.audience='selected' and auth.uid()=any(p.selected_friends)))
    and wadup_private.mutual_friends(auth.uid(),p.member)
  order by p.verified_at desc limit 100;
$$;

create function public.wadup_friend_event_attendance(performance text)
returns table(username text,display_name text,attendance text,recently_verified_at timestamptz)
language sql stable security definer set search_path='' as $$
  select u.username,u.display_name,e.attendance,
    case when p.expires_at>statement_timestamp() and p.event_key=e.event_key
      and (p.audience='all' or (p.audience='selected' and auth.uid()=any(p.selected_friends))) then p.verified_at end
  from public.saved_events e join public.profiles u on u.id=e.user_id
  left join wadup_private.member_presence p on p.member=e.user_id and p.venue_id=e.venue_id
  where e.event_key=performance and e.share_with_friends and not coalesce(u.is_suspended,false)
    and wadup_private.mutual_friends(auth.uid(),e.user_id)
  order by u.username limit 100;
$$;

revoke execute on function public.wadup_verify_presence(uuid,uuid,double precision,double precision,double precision,text,uuid[],text),
  public.wadup_end_presence(uuid),public.wadup_my_presence(),public.wadup_friend_presence(uuid),
  public.wadup_friend_event_attendance(text) from public,anon,authenticated;
grant execute on function public.wadup_verify_presence(uuid,uuid,double precision,double precision,double precision,text,uuid[],text),
  public.wadup_end_presence(uuid) to service_role;
grant execute on function public.wadup_my_presence(),public.wadup_friend_presence(uuid),
  public.wadup_friend_event_attendance(text) to authenticated;

commit;
