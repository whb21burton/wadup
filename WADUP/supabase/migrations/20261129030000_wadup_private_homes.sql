begin;

create table wadup_private.home_policy (
  singleton boolean primary key default true check (singleton),
  radius_miles numeric not null default 25 check (radius_miles > 0),
  required_days integer not null default 40 check (required_days > 0),
  window_days integer not null default 80 check (window_days >= required_days),
  address_change_interval interval not null default '0 seconds' check (address_change_interval >= interval '0 seconds')
);
insert into wadup_private.home_policy default values;

create table wadup_private.member_homes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot smallint not null check (slot in (1,2)),
  address text not null check (char_length(address) between 1 and 300),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  time_zone text not null,
  validated_at timestamptz not null default statement_timestamp(),
  primary key (user_id, slot)
);

create table wadup_private.second_home_days (
  user_id uuid not null,
  slot smallint not null default 2 check (slot = 2),
  local_day date not null,
  primary key (user_id, slot, local_day),
  foreign key (user_id, slot) references wadup_private.member_homes (user_id,slot) on delete cascade
);
alter table wadup_private.member_homes enable row level security;
alter table wadup_private.second_home_days enable row level security;
revoke all on all tables in schema wadup_private from public, anon, authenticated;

create function wadup_private.distance_miles(a_lat double precision, a_lng double precision,
  b_lat double precision, b_lng double precision) returns double precision
language sql immutable strict set search_path = '' as $$
  select 3958.7613 * 2 * asin(least(1.0, sqrt(
    power(sin(radians(b_lat-a_lat)/2),2) +
    cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng-a_lng)/2),2)
  )));
$$;

create function wadup_private.second_home_progress(member uuid, zone text, as_of timestamptz)
returns integer language sql stable set search_path = '' as $$
  select count(*)::integer
  from wadup_private.second_home_days d cross join wadup_private.home_policy p
  where d.user_id = member and d.slot = 2
    and d.local_day between (as_of at time zone zone)::date - p.window_days + 1
                        and (as_of at time zone zone)::date;
$$;

create function wadup_private.local_weight(member uuid, venue_lat double precision, venue_lng double precision)
returns integer language sql stable set search_path = '' as $$
  select case when exists (
    select from wadup_private.member_homes h cross join wadup_private.home_policy p
    where h.user_id = member
      and wadup_private.distance_miles(h.lat,h.lng,venue_lat,venue_lng) <= p.radius_miles
      and (h.slot = 1 or wadup_private.second_home_progress(member,h.time_zone,statement_timestamp()) >= p.required_days)
  ) then 3 else 1 end;
$$;

create function public.wadup_home_settings(member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('radius_miles',p.radius_miles,'required_days',p.required_days,'window_days',p.window_days,
    'homes',coalesce((
      select jsonb_agg(jsonb_build_object('slot',h.slot,'address',h.address,
        'days',case when h.slot = 2 then wadup_private.second_home_progress(member,h.time_zone,statement_timestamp()) end)
        order by h.slot)
      from wadup_private.member_homes h where h.user_id = member
    ),'[]'::jsonb))
  from wadup_private.home_policy p;
$$;

create function public.wadup_public_local(member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from wadup_private.member_homes h cross join wadup_private.home_policy p
    where h.user_id = member and
      (h.slot = 1 or wadup_private.second_home_progress(member,h.time_zone,statement_timestamp()) >= p.required_days)
  );
$$;

create function public.wadup_rating_weights(venue uuid, members uuid[])
returns table(user_id uuid, weight integer)
language sql stable security definer set search_path = '' as $$
  select m.id,wadup_private.local_weight(m.id,v.lat,v.lng)
  from public.venues v cross join unnest(members) m(id) where v.id = venue;
$$;

create function public.wadup_set_home(member uuid, home_slot integer, matched_address text,
  home_lat double precision, home_lng double precision, home_zone text)
returns void language plpgsql security definer set search_path = '' as $$
declare previous wadup_private.member_homes;
declare change_interval interval;
begin
  perform pg_advisory_xact_lock(hashtextextended('wadup-home:' || member::text, 0));
  select h.* into previous from wadup_private.member_homes h where h.user_id = member and h.slot = home_slot;
  if found then
    if lower(previous.address) = lower(matched_address) then return; end if;
    select address_change_interval into change_interval from wadup_private.home_policy;
    if statement_timestamp() - previous.validated_at < change_interval then
      raise exception 'Home changes are temporarily unavailable' using errcode = '22023';
    end if;
    delete from wadup_private.member_homes h where h.user_id = member and h.slot = home_slot;
  end if;
  if matched_address is null then return; end if;
  if not exists (select from pg_catalog.pg_timezone_names where name = home_zone) then
    raise exception 'Invalid home time zone' using errcode = '22023';
  end if;
  insert into wadup_private.member_homes(user_id,slot,address,lat,lng,time_zone)
  values(member,home_slot,matched_address,home_lat,home_lng,home_zone);
end;
$$;

create function public.wadup_record_home_day(member uuid, sample_lat double precision, sample_lng double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare home wadup_private.member_homes;
declare radius numeric;
declare miles double precision;
begin
  perform pg_advisory_xact_lock(hashtextextended('wadup-home:' || member::text, 0));
  select h.* into home from wadup_private.member_homes h where h.user_id = member and h.slot = 2;
  select radius_miles into radius from wadup_private.home_policy;
  if home.user_id is null or sample_lat is null or sample_lng is null
    or sample_lat not between -90 and 90 or sample_lng not between -180 and 180 then
    raise exception 'A second home and a valid location are required' using errcode = '22023';
  end if;
  miles := wadup_private.distance_miles(home.lat,home.lng,sample_lat,sample_lng);
  if miles > radius then
    raise exception 'You are outside your second home radius' using errcode = '22023';
  end if;
  insert into wadup_private.second_home_days(user_id,local_day)
    values(member,(statement_timestamp() at time zone home.time_zone)::date)
    on conflict do nothing;
end;
$$;

revoke execute on function wadup_private.distance_miles(double precision,double precision,double precision,double precision),
  wadup_private.second_home_progress(uuid,text,timestamptz),
  wadup_private.local_weight(uuid,double precision,double precision)
  from public, anon, authenticated;
revoke execute on function public.wadup_home_settings(uuid),
  public.wadup_set_home(uuid,integer,text,double precision,double precision,text),
  public.wadup_record_home_day(uuid,double precision,double precision),
  public.wadup_rating_weights(uuid,uuid[]), public.wadup_public_local(uuid) from public, anon, authenticated;
grant execute on function public.wadup_home_settings(uuid),
  public.wadup_set_home(uuid,integer,text,double precision,double precision,text),
  public.wadup_record_home_day(uuid,double precision,double precision),
  public.wadup_rating_weights(uuid,uuid[]) to service_role;
grant execute on function public.wadup_public_local(uuid) to anon, authenticated;

commit;
