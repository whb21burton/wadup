create table wadup_private.performer_live_attempts (
  member uuid primary key references wadup_private.performer_profiles(member) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null default 1,
  challenge uuid,
  issued_at timestamptz not null,
  performance uuid not null references wadup_private.performances(id) on delete cascade,
  original_date date not null,
  revision integer not null,
  last_sample timestamptz,
  failures integer not null default 0,
  blocked_until timestamptz
);

create table wadup_private.performer_live (
  performance uuid not null references wadup_private.performances(id) on delete cascade,
  original_date date not null,
  revision integer not null,
  profile_revision integer not null,
  activated_at timestamptz not null,
  expires_at timestamptz not null check (expires_at>activated_at),
  confirmed_by uuid references public.profiles(id) on delete set null,
  ended_at timestamptz,
  venue_terminated boolean not null default false,
  primary key (performance,original_date)
);
create index performer_live_expiry on wadup_private.performer_live(expires_at) where ended_at is null;
alter table wadup_private.performer_live_attempts enable row level security;
alter table wadup_private.performer_live enable row level security;
revoke all on wadup_private.performer_live,wadup_private.performer_live_attempts from public,anon,authenticated,service_role;

create function public.wadup_performer_live_feed() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('performance',l.performance,'original_date',l.original_date,
    'state',case when l.confirmed_by is null then 'reported' else 'confirmed' end,'expires_at',l.expires_at)),'[]'::jsonb)
  from wadup_private.performer_live l join wadup_private.performances s on s.id=l.performance and s.revision=l.revision
  join wadup_private.performer_profiles p on p.member=s.member and p.revision=l.profile_revision
  join public.profiles u on u.id=p.member join public.venues v on v.id=s.venue_id
  where l.ended_at is null and l.expires_at>statement_timestamp() and s.status='published' and p.status='approved'
    and not coalesce(u.is_suspended,false) and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false);
$$;

create function public.wadup_performer_live_command(actor uuid, action text, target uuid, day date, input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  show wadup_private.performances;
  profile wadup_private.performer_profiles;
  venue public.venues;
  attempt wadup_private.performer_live_attempts;
  live wadup_private.performer_live;
  now_at timestamptz;
  starts_at timestamptz;
  ends_at timestamptz;
  sample_at timestamptz;
  sample_lat double precision;
  sample_lng double precision;
  accuracy_m double precision;
  zone text:=input->>'zone';
  override jsonb;
  play_date date;
  play_start time;
  play_end time;
  challenge_id uuid;
  radius numeric;
begin
  perform 1 from public.profiles p join auth.users u on u.id=p.id where p.id=actor
    and u.email_confirmed_at is not null and not coalesce(p.is_suspended,false) for share of p,u;
  if not found then raise exception 'Verified account required' using errcode='42501'; end if;
  select * into show from wadup_private.performances where id=target;
  if not found then raise exception 'Performance unavailable' using errcode='P0002'; end if;
  select * into profile from wadup_private.performer_profiles where member=show.member for update;
  select * into show from wadup_private.performances where id=target for update;
  if not found then raise exception 'Performance unavailable' using errcode='P0002'; end if;
  now_at:=clock_timestamp();

  if action in ('confirm','terminate') then
    perform wadup_private.lock_calendar_membership(actor,show.venue_id,false);
    if actor=show.member and action='confirm' then
      raise exception 'A different venue representative must confirm' using errcode='42501';
    end if;
  elsif action not in ('context','challenge','start','end') or actor<>show.member then
    raise exception 'Performance owner required' using errcode='42501';
  end if;

  select * into live from wadup_private.performer_live where performance=target and original_date=day for update;
  if action in ('confirm','terminate','end') then
    if live.performance is null or (live.ended_at is not null and action<>'terminate') or live.venue_terminated or live.expires_at<=now_at or live.revision<>show.revision
      or live.profile_revision<>profile.revision or show.status<>'published' or profile.status<>'approved' then
      return jsonb_build_object('error','This performance is no longer live.','status',409);
    end if;
    if action='confirm' then
      update wadup_private.performer_live set confirmed_by=actor where performance=target and original_date=day and confirmed_by is null;
      if not found then return '{}'::jsonb; end if;
    else
      update wadup_private.performer_live set ended_at=now_at,venue_terminated=(action='terminate')
        where performance=target and original_date=day;
    end if;
    insert into wadup_private.performer_audit(member,actor,action,performance,note)
      values(show.member,actor,'live_'||action,target,case when action='terminate' then input->>'note' end);
    return '{}'::jsonb;
  end if;

  if profile.status<>'approved' or show.status<>'published' or live.venue_terminated is true then
    raise exception 'Public check-in is unavailable for this performance' using errcode='42501';
  end if;
  select * into venue from public.venues where id=show.venue_id and not coalesce(is_hidden,false) and not coalesce(is_private,false) for share;
  if venue.id is null or venue.lat is null or venue.lng is null then
    raise exception 'Device proximity is unavailable at this venue' using errcode='22023';
  end if;
  if action='context' then return jsonb_build_object('lat',venue.lat,'lng',venue.lng,'venue',venue.id,'revision',show.revision); end if;

  if action='start' then
    select * into attempt from wadup_private.performer_live_attempts where member=actor for update;
    if attempt.challenge is null or attempt.challenge<>(input->>'challenge')::uuid or attempt.performance<>target
      or attempt.original_date is distinct from day or attempt.revision<>show.revision
      or attempt.issued_at<now_at-interval '60 seconds' or attempt.blocked_until>now_at then
      return jsonb_build_object('error','Request a fresh check-in.','status',409);
    end if;
    update wadup_private.performer_live_attempts set challenge=null where member=actor;
  end if;

  if (input->>'venue')::uuid is distinct from venue.id or (input->>'revision')::integer is distinct from show.revision
    or zone is null or not exists (select from pg_catalog.pg_timezone_names where name=zone) then
    return jsonb_build_object('error','Performance details changed. Try again.','status',409);
  end if;
  override:=show.occurrence_overrides->day::text;
  if day is null or day not between show.starts_on and show.ends_on
    or (cardinality(show.weekdays)>0 and not extract(dow from day)::int=any(show.weekdays))
    or (override is not null and jsonb_typeof(override)<>'object') then
    return jsonb_build_object('error','Choose a current performance occurrence.','status',409);
  end if;
  play_date:=coalesce((override->>'date')::date,day);
  play_start:=coalesce((override->>'start_time')::time,show.start_time);
  play_end:=coalesce((override->>'end_time')::time,show.end_time);
  starts_at:=(play_date+play_start) at time zone zone;
  ends_at:=(play_date+play_end) at time zone zone;
  if now_at<starts_at or now_at>=ends_at then
    return jsonb_build_object('error','Check-in is available during the scheduled performance.','status',409);
  end if;
  if exists(select from wadup_private.performer_live l join wadup_private.performances s on s.id=l.performance
    where s.member=actor and s.status='published' and s.revision=l.revision and l.profile_revision=profile.revision
      and l.ended_at is null and l.expires_at>now_at) then
    return jsonb_build_object('error','End your current LIVE check-in first.','status',409);
  end if;

  if action='challenge' then
    select * into attempt from wadup_private.performer_live_attempts where member=actor for update;
    if attempt.blocked_until>now_at or (attempt.window_start>now_at-interval '5 minutes' and attempt.attempts>=4) then
      return jsonb_build_object('error','Too many check-in attempts. Try again later.','status',429);
    end if;
    challenge_id:=gen_random_uuid();
    insert into wadup_private.performer_live_attempts as a(member,window_start,challenge,issued_at,performance,original_date,revision)
      values(actor,now_at,challenge_id,now_at,target,day,show.revision)
    on conflict(member) do update set
      window_start=case when a.window_start<=now_at-interval '5 minutes' then now_at else a.window_start end,
      attempts=case when a.window_start<=now_at-interval '5 minutes' then 1 else a.attempts+1 end,
      failures=case when a.blocked_until<=now_at or a.window_start<=now_at-interval '5 minutes' then 0 else a.failures end,
      blocked_until=case when a.blocked_until<=now_at then null else a.blocked_until end,
      challenge=excluded.challenge,issued_at=excluded.issued_at,performance=excluded.performance,
      original_date=excluded.original_date,revision=excluded.revision;
    return jsonb_build_object('challenge',challenge_id);
  end if;

  sample_at:=to_timestamp((input->>'capturedAt')::double precision/1000);
  sample_lat:=(input->>'lat')::double precision;
  sample_lng:=(input->>'lng')::double precision;
  accuracy_m:=(input->>'accuracy')::double precision;
  select venue_radius_meters into radius from wadup_private.presence_policy;
  if not coalesce(sample_at>=attempt.issued_at-interval '1 second' and sample_at>=now_at-interval '60 seconds'
    and sample_at<=now_at+interval '5 seconds' and (attempt.last_sample is null or sample_at>attempt.last_sample)
    and sample_lat between -90 and 90 and sample_lng between -180 and 180 and accuracy_m between 1 and 100
    and 1609.344*wadup_private.distance_miles(venue.lat,venue.lng,sample_lat,sample_lng)+accuracy_m<=radius,false) then
    update wadup_private.performer_live_attempts set failures=failures+1,
      blocked_until=case when failures>=2 then now_at+interval '15 minutes' end where member=actor;
    insert into wadup_private.performer_audit(member,actor,action,performance)
      values(actor,actor,'live_proximity_rejected',target);
    return jsonb_build_object('error','A fresh, accurate device location near this venue is required.','status',422);
  end if;

  update wadup_private.performer_live_attempts set last_sample=sample_at where member=actor;
  insert into wadup_private.performer_live(performance,original_date,revision,profile_revision,activated_at,expires_at)
    values(target,day,show.revision,profile.revision,now_at,ends_at)
  on conflict(performance,original_date) do update set revision=excluded.revision,profile_revision=excluded.profile_revision,
    activated_at=excluded.activated_at,expires_at=excluded.expires_at,confirmed_by=null,ended_at=null;
  insert into wadup_private.performer_audit(member,actor,action,performance) values(actor,actor,'live_started',target);
  return '{}'::jsonb;
end;
$$;

revoke all on function public.wadup_performer_live_feed(),public.wadup_performer_live_command(uuid,text,uuid,date,jsonb)
  from public,anon,authenticated;
grant execute on function public.wadup_performer_live_feed(),public.wadup_performer_live_command(uuid,text,uuid,date,jsonb)
  to service_role;
