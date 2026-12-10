create table wadup_private.performer_profiles (
  member uuid primary key references public.profiles(id) on delete cascade,
  stage_name text not null check (char_length(trim(stage_name)) between 2 and 80),
  kind text not null check (kind in ('musician','band','dj','comedian','other')),
  genre text not null default '',
  biography text not null default '',
  links jsonb not null default '{}',
  cover_path text,
  status text not null default 'pending' check (status in ('pending','approved','suspended')),
  revision integer not null default 1,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text,
  updated_at timestamptz not null default statement_timestamp()
);
create unique index performer_approved_name on wadup_private.performer_profiles(lower(trim(stage_name))) where status='approved';

create table wadup_private.performances (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references wadup_private.performer_profiles(member) on delete cascade,
  venue_id uuid not null references public.venues(id),
  title text not null check (char_length(trim(title)) between 2 and 120),
  description text not null default '',
  kind text not null check (kind in ('live_music','dj','comedy','special_event')),
  starts_on date not null,
  ends_on date not null check (ends_on between starts_on and starts_on+180),
  weekdays integer[] not null default '{}',
  start_time time not null,
  end_time time not null check (end_time>start_time),
  ticket_url text,
  price_cents integer check (price_cents between 0 and 1000000),
  status text not null default 'published' check (status in ('published','canceled','removed','disputed','upheld')),
  removal_note text,
  dispute_note text,
  occurrence_overrides jsonb not null default '{}',
  revision integer not null default 1,
  updated_at timestamptz not null default statement_timestamp(),
  check (weekdays <@ array[0,1,2,3,4,5,6] and array_position(weekdays,null) is null),
  check (cardinality(weekdays)>0 or starts_on=ends_on)
);
create index performances_by_venue on wadup_private.performances(venue_id,status,starts_on,ends_on);
create index performances_by_member on wadup_private.performances(member,starts_on,ends_on);

create table wadup_private.performer_reports (
  member uuid not null references wadup_private.performer_profiles(member) on delete cascade,
  reporter uuid not null references public.profiles(id) on delete cascade,
  reason text not null check(char_length(trim(reason)) between 10 and 500),
  reviewed_at timestamptz,
  primary key(member,reporter)
);
create table wadup_private.performer_audit (
  id bigint generated always as identity primary key,
  member uuid not null references wadup_private.performer_profiles(member) on delete cascade,
  actor uuid references public.profiles(id) on delete set null,
  action text not null,
  performance uuid references wadup_private.performances(id) on delete cascade,
  note text,
  created_at timestamptz not null default statement_timestamp()
);

alter table wadup_private.performer_profiles enable row level security;
alter table wadup_private.performances enable row level security;
alter table wadup_private.performer_reports enable row level security;
alter table wadup_private.performer_audit enable row level security;
revoke all on wadup_private.performer_profiles,wadup_private.performances,wadup_private.performer_reports,wadup_private.performer_audit from public,anon,authenticated,service_role;

create function wadup_private.review_performer_avatar_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update wadup_private.performer_profiles set status='pending',revision=revision+1,
    reviewed_by=null,review_note=null,updated_at=statement_timestamp()
    where member=new.id and status='approved';
  return new;
end;
$$;
revoke all on function wadup_private.review_performer_avatar_change() from public,anon,authenticated,service_role;
create trigger performer_avatar_review after update of avatar_path on public.profiles for each row
  when (old.avatar_path is distinct from new.avatar_path) execute function wadup_private.review_performer_avatar_change();

create function public.wadup_performer_public(p_member uuid,p_venue uuid,p_from date,p_to date)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'profile',(select jsonb_build_object('member',p.member,'stage_name',p.stage_name,'kind',p.kind,'genre',p.genre,
        'biography',p.biography,'links',p.links,'cover_path',p.cover_path,'avatar_path',u.avatar_path,'username',u.username,
        'followers',(select count(*) from wadup_private.member_follows f where f.target=p.member))
      from wadup_private.performer_profiles p join public.profiles u on u.id=p.member
      where p.member=p_member and p.status='approved' and not coalesce(u.is_suspended,false)),
    'series',coalesce((select jsonb_agg(to_jsonb(shows)) from (
      select s.id,s.member,s.venue_id,s.title,s.description,s.kind,s.starts_on,s.ends_on,s.weekdays,s.start_time,s.end_time,
        s.ticket_url,s.price_cents,s.occurrence_overrides,p.stage_name,u.username,u.avatar_path,v.name venue_name,v.lat,v.lng
      from wadup_private.performances s join wadup_private.performer_profiles p on p.member=s.member
      join public.profiles u on u.id=s.member join public.venues v on v.id=s.venue_id
      where s.status='published' and p.status='approved' and not coalesce(u.is_suspended,false)
        and not coalesce(v.is_private,false) and not coalesce(v.is_hidden,false)
        and p_to-p_from between 0 and 62 and ((s.starts_on<=p_to and s.ends_on>=p_from) or exists(
          select 1 from jsonb_each(s.occurrence_overrides) o where o.value->>'date' between p_from::text and p_to::text))
        and (p_member is null or s.member=p_member) and (p_venue is null or s.venue_id=p_venue)
      order by s.starts_on,s.id limit 1000
    ) shows),'[]'::jsonb));
$$;
revoke all on function public.wadup_performer_public(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.wadup_performer_public(uuid,uuid,date,date) to service_role;

create function public.wadup_performer_command(p_actor uuid,p_action text,p_target uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  profile wadup_private.performer_profiles;
  show wadup_private.performances;
  proposal wadup_private.performances;
  venue uuid;
  original_date date;
  new_date date;
  new_start time;
  new_end time;
  note text:=trim(p_data->>'note');
  expected_revision integer:=(p_data->>'revision')::integer;
  local_today date:=current_date;
  admin_action boolean:=p_action in ('queue','approve','suspend','restore','uphold','dismiss_report');
begin
  perform 1 from public.profiles p join auth.users u on u.id=p.id
    where p.id=p_actor and u.email_confirmed_at is not null and not coalesce(p.is_suspended,false) for share of p,u;
  if not found then raise exception 'Verified account required' using errcode='42501'; end if;
  if admin_action then
    perform 1 from public.admin_roles where user_id=p_actor and role='super_admin' for share;
    if not found or (p_action<>'queue' and (note is null or char_length(note) not between 10 and 500)) then
      raise exception 'Super-admin review and a reason are required' using errcode='42501';
    end if;
  end if;

  if p_action='mine' then
    return jsonb_build_object('profile',(select to_jsonb(p) from wadup_private.performer_profiles p where p.member=p_actor),
      'series',coalesce((select jsonb_agg(to_jsonb(s) order by s.starts_on desc) from (
        select x.*,v.name venue_name from wadup_private.performances x join public.venues v on v.id=x.venue_id
        where x.member=p_actor order by x.starts_on desc,x.id limit 150) s),'[]'::jsonb));
  elsif p_action='queue' then
    return jsonb_build_object('profiles',coalesce((select jsonb_agg(to_jsonb(p)) from (
        select pp.*,u.username,u.avatar_path from wadup_private.performer_profiles pp join public.profiles u on u.id=pp.member
        order by (pp.status='pending') desc,pp.updated_at desc limit 100) p),'[]'::jsonb),
      'disputes',coalesce((select jsonb_agg(to_jsonb(s)) from (select * from wadup_private.performances where status='disputed' order by updated_at limit 100) s),'[]'::jsonb),
      'reports',coalesce((select jsonb_agg(to_jsonb(r)) from (select * from wadup_private.performer_reports where reviewed_at is null order by member limit 100) r),'[]'::jsonb));
  elsif p_action='venue_queue' then
    perform wadup_private.lock_calendar_membership(p_actor,p_target,false);
    return coalesce((select jsonb_agg(to_jsonb(s)) from (select e.*,p.stage_name from wadup_private.performances e
      join wadup_private.performer_profiles p on p.member=e.member where e.venue_id=p_target and e.status='published'
      and e.ends_on>=current_date-1 order by e.starts_on,e.id limit 150) s),'[]'::jsonb);
  elsif p_action='submit' then
    insert into wadup_private.performer_profiles as pp(member,stage_name,kind,genre,biography,links)
    values(p_actor,trim(p_data->>'stage_name'),p_data->>'kind',p_data->>'genre',p_data->>'biography',p_data->'links')
    on conflict(member) do update set stage_name=excluded.stage_name,kind=excluded.kind,genre=excluded.genre,
      biography=excluded.biography,links=excluded.links,status='pending',revision=pp.revision+1,
      reviewed_by=null,review_note=null,updated_at=statement_timestamp()
    where pp.status<>'suspended' and pp.revision=expected_revision
    returning * into profile;
    if not found then raise exception 'Profile was changed or suspended' using errcode='40001'; end if;
    return to_jsonb(profile);
  elsif p_action='cover' then
    if p_data->>'path' is not null and ((p_data->>'path') !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
        or split_part(p_data->>'path','/',1)<>p_actor::text) then
      raise exception 'Invalid cover path' using errcode='22023';
    end if;
    select * into profile from wadup_private.performer_profiles where member=p_actor and status<>'suspended' and performer_profiles.revision=expected_revision for update;
    if not found then raise exception 'Profile was changed or suspended' using errcode='40001'; end if;
    update wadup_private.performer_profiles set cover_path=p_data->>'path', revision=profile.revision+1,
      status='pending',reviewed_by=null,review_note=null,updated_at=statement_timestamp() where member=p_actor;
    return jsonb_build_object('previous',profile.cover_path);
  elsif p_action in ('approve','suspend') then
    if p_actor=p_target then raise exception 'Independent review required' using errcode='42501'; end if;
    update wadup_private.performer_profiles pp set status=case when p_action='approve' then 'approved' else 'suspended' end,
      revision=pp.revision+1,reviewed_by=p_actor,review_note=note,updated_at=statement_timestamp()
    where member=p_target and pp.revision=expected_revision and (p_action='suspend' or pp.status in ('pending','suspended'));
    if not found then raise exception 'Profile review is stale' using errcode='40001'; end if;
    insert into wadup_private.performer_audit(member,actor,action,note) values(p_target,p_actor,p_action,note);
    return '{}'::jsonb;
  elsif p_action='report' then
    if p_actor=p_target or note is null or char_length(note) not between 10 and 500 or not exists(
        select 1 from wadup_private.performer_profiles where member=p_target and status='approved') then
      raise exception 'Choose a public performer and give a reason' using errcode='22023';
    end if;
    insert into wadup_private.performer_reports(member,reporter,reason) values(p_target,p_actor,note)
    on conflict(member,reporter) do update set reason=excluded.reason,reviewed_at=null;
    return '{}'::jsonb;
  elsif p_action='dismiss_report' then
    update wadup_private.performer_reports set reviewed_at=statement_timestamp() where member=p_target and reporter=(p_data->>'reporter')::uuid;
    if found then insert into wadup_private.performer_audit(member,actor,action,note) values(p_target,p_actor,p_action,note); end if;
    return '{}'::jsonb;
  end if;

  if p_action='save' then
    -- Serializes creation and removal for this performer, including new IDs.
    select * into profile from wadup_private.performer_profiles where member=p_actor and status='approved' for update;
    if not found then raise exception 'Performer approval required' using errcode='42501'; end if;
    proposal:=jsonb_populate_record(null::wadup_private.performances,p_data);
    venue:=proposal.venue_id;
    perform 1 from public.venues where id=venue and not coalesce(is_private,false) and not coalesce(is_hidden,false) for share;
    if not found then raise exception 'Choose an existing public venue' using errcode='22023'; end if;
    if proposal.starts_on not between local_today-1 and local_today+365 then raise exception 'Choose an upcoming date' using errcode='22023'; end if;
    if exists(select 1 from wadup_private.performances where member=p_actor and venue_id=venue and status in ('removed','disputed','upheld')) then
      raise exception 'Publication at this venue is on hold after a removal' using errcode='42501';
    end if;
    if exists(select 1 from wadup_private.performances ps where ps.member=p_actor and ps.venue_id=venue and ps.status='published'
        and ps.id is distinct from p_target and lower(trim(ps.title))=lower(trim(proposal.title))
        and ps.start_time=proposal.start_time and ps.starts_on<=proposal.ends_on and ps.ends_on>=proposal.starts_on
        and (cardinality(ps.weekdays)=0 or cardinality(proposal.weekdays)=0 or ps.weekdays&&proposal.weekdays)) then
      raise exception 'A matching performance is already scheduled' using errcode='23505';
    end if;
    if p_target is null then
      insert into wadup_private.performances(member,venue_id,title,description,kind,starts_on,ends_on,weekdays,start_time,end_time,ticket_url,price_cents)
      values(p_actor,venue,proposal.title,proposal.description,proposal.kind,proposal.starts_on,proposal.ends_on,proposal.weekdays,
        proposal.start_time,proposal.end_time,proposal.ticket_url,proposal.price_cents) returning * into show;
    else
      update wadup_private.performances ps set venue_id=venue,title=proposal.title,description=proposal.description,kind=proposal.kind,
        starts_on=proposal.starts_on,ends_on=proposal.ends_on,weekdays=proposal.weekdays,start_time=proposal.start_time,end_time=proposal.end_time,
        ticket_url=proposal.ticket_url,price_cents=proposal.price_cents,revision=ps.revision+1,updated_at=statement_timestamp()
      where ps.id=p_target and ps.member=p_actor and ps.status='published' and ps.revision=expected_revision returning * into show;
    end if;
    if not found then raise exception 'Performance unavailable or revision changed' using errcode='40001'; end if;
    return to_jsonb(show);
  end if;

  select * into show from wadup_private.performances where id=p_target;
  if not found then raise exception 'Performance unavailable' using errcode='P0002'; end if;
  perform 1 from wadup_private.performer_profiles where member=show.member for update;
  select * into show from wadup_private.performances where id=p_target for update;
  if show.revision is distinct from expected_revision then raise exception 'Performance changed' using errcode='40001'; end if;
  if p_action='remove' then
    perform wadup_private.lock_calendar_membership(p_actor,show.venue_id,false);
  elsif p_action in ('cancel','dispute','occurrence') then
    if show.member<>p_actor then raise exception 'Performance owner required' using errcode='42501'; end if;
  elsif p_action in ('restore','uphold') then
    if show.member=p_actor then raise exception 'Independent review required' using errcode='42501'; end if;
  else
    raise exception 'Unknown performer action' using errcode='22023';
  end if;
  if p_action='occurrence' then
    original_date:=(p_data->>'date')::date;
    if show.status<>'published' or original_date is null or original_date<local_today-1 or original_date not between show.starts_on and show.ends_on
      or (cardinality(show.weekdays)>0 and not extract(dow from original_date)::int=any(show.weekdays)) then
      raise exception 'Choose a future occurrence in this performance series' using errcode='22023';
    end if;
    new_date:=(p_data->>'new_date')::date;
    new_start:=(p_data->>'start_time')::time;
    new_end:=(p_data->>'end_time')::time;
    if p_data->>'mode'<>'cancel' and (new_date is null or new_date not between local_today-1 and local_today+365
         or new_start is null or new_end is null or new_end<=new_start) then
      raise exception 'Choose a valid rescheduled date and time' using errcode='22023';
    end if;
    update wadup_private.performances set occurrence_overrides=occurrence_overrides||jsonb_build_object(original_date::text,
      case when p_data->>'mode'='cancel' then to_jsonb('canceled'::text) else jsonb_build_object(
        'date',new_date,'start_time',new_start,'end_time',new_end) end),revision=show.revision+1,updated_at=statement_timestamp() where id=show.id;
    return '{}'::jsonb;
  end if;
  if (p_action in ('cancel','remove') and show.status<>'published') or (p_action='dispute' and show.status<>'removed')
    or (p_action in ('restore','uphold') and show.status not in ('removed','disputed','upheld'))
    or (p_action in ('remove','dispute') and (note is null or char_length(note) not between 10 and 500)) then
    raise exception 'This action is unavailable for the current performance' using errcode='22023';
  end if;
  update wadup_private.performances set status=case p_action when 'cancel' then 'canceled' when 'remove' then 'removed'
    when 'dispute' then 'disputed' when 'uphold' then 'upheld' else 'published' end,
    removal_note=case when p_action='remove' then note else show.removal_note end,
    dispute_note=case when p_action='dispute' then note else show.dispute_note end,
    revision=show.revision+1,updated_at=statement_timestamp() where id=show.id;
  insert into wadup_private.performer_audit(member,actor,action,performance,note) values(show.member,p_actor,p_action,show.id,note);
  return '{}'::jsonb;
end;
$$;
revoke all on function public.wadup_performer_command(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_performer_command(uuid,text,uuid,jsonb) to service_role;
