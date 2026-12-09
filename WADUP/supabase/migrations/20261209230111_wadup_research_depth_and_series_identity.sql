create function wadup_private.complete_research_coverage(p_coverage jsonb)
returns boolean language sql immutable set search_path='' as $$
  select jsonb_typeof(p_coverage)='object' and not exists(
    select 1 from unnest(array['location_page','menu','pdf','official_social','official_calendar','organizer']) as t(channel)
    where coalesce(p_coverage->>channel,'') not in ('verified','checked','unavailable','restricted','not_found','not_applicable')
  )
$$;

alter table wadup_private.venue_research_checks
  add column coverage_level text not null default 'preliminary' check (coverage_level in ('preliminary','comprehensive')),
  add column coverage jsonb not null default '{}' check (jsonb_typeof(coverage)='object'),
  add column evidence_flags text[] not null default '{}' check (
    evidence_flags <@ array['verified','conflicting','restricted'] and array_position(evidence_flags,null) is null),
  add constraint complete_research_requires_source_channels check (
    coverage_level<>'comprehensive' or wadup_private.complete_research_coverage(coverage));

create table wadup_private.venue_research_leads (
  venue_id uuid not null references public.venues(id) on delete cascade,
  lead_key text not null check (length(lead_key) between 3 and 180),
  title text not null check (length(title) between 3 and 160),
  evidence text not null check (length(evidence) between 3 and 3000),
  source_url text not null check (source_url ~ '^https://[A-Za-z0-9.-]+(/[^[:space:]]*)?$'),
  checked_on date not null,
  primary key(venue_id,lead_key)
);
alter table wadup_private.venue_research_leads enable row level security;
revoke all on wadup_private.venue_research_leads from public,anon,authenticated,service_role;

alter table public.venue_schedule_items
  add column offer_price_cents integer,
  add column regular_price_cents integer,
  add column discount_cents integer,
  add column discount_percent smallint,
  add constraint venue_schedule_price_values check (
    (offer_price_cents is null or offer_price_cents between 0 and 1000000)
    and (regular_price_cents is null or (offer_price_cents is not null and regular_price_cents between 1 and 1000000 and regular_price_cents>offer_price_cents))
    and (discount_cents is null or discount_cents between 1 and 1000000)
    and (discount_percent is null or discount_percent between 1 and 100)
    and num_nonnulls(offer_price_cents,discount_cents,discount_percent)<=1
  );

create table wadup_private.research_series (
  venue_id uuid not null references public.venues(id) on delete cascade,
  series_key text not null check (series_key ~ '^[a-z0-9][a-z0-9:._-]{2,179}$'),
  schedule_id uuid not null unique,
  original_kind text not null,
  original_source_url text not null,
  owner_changed_at timestamptz,
  withdrawn_at timestamptz,
  primary key(venue_id,series_key)
);
alter table wadup_private.research_series enable row level security;
revoke all on wadup_private.research_series from public,anon,authenticated,service_role;

insert into wadup_private.research_series(venue_id,series_key,schedule_id,original_kind,original_source_url,withdrawn_at)
select venue_id,'legacy:'||id,id,kind,source_url,case when not is_active then updated_at end
from public.venue_schedule_items where recurrence='weekly' and calendar_origin is null and source_url is not null;

create function wadup_private.retain_research_series_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    update wadup_private.research_series set withdrawn_at=coalesce(withdrawn_at,clock_timestamp()) where schedule_id=old.id;
    return old;
  end if;
  if new is distinct from old then
    update wadup_private.research_series set
      owner_changed_at=clock_timestamp(),
      withdrawn_at=case when not new.is_active or (new.ends_on is not null and
        (old.ends_on is null or new.ends_on<old.ends_on)) then coalesce(withdrawn_at,clock_timestamp()) else withdrawn_at end
    where schedule_id=old.id;
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.retain_research_series_change() from public,anon,authenticated,service_role;
create trigger retain_research_series_change before update or delete on public.venue_schedule_items
for each row execute function wadup_private.retain_research_series_change();

create function wadup_private.import_researched_series(p_venue uuid,p_series_key text,p_checked_on date,p_item jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  proposed public.venue_schedule_items;
  stable wadup_private.research_series;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_venue::text,0));
  select * into stable from wadup_private.research_series
    where venue_id=p_venue and series_key=p_series_key for share;
  if found then
    return jsonb_build_object('status',case when stable.withdrawn_at is not null then 'withdrawn' else 'existing' end,
      'id',stable.schedule_id);
  end if;
  if not exists(select 1 from public.venues where id=p_venue and not coalesce(is_private,false) and not coalesce(is_hidden,false))
    or not exists(select 1 from wadup_private.venue_research_checks
      where venue_id=p_venue and checked_on=p_checked_on and recheck_on>current_date
      and coverage_level='comprehensive' and 'verified'=any(evidence_flags) and disposition='eligible'
      and exists(select 1 from jsonb_array_elements(sources) as s
        where s->>'url'=p_item->>'source_url' and s->>'reuse' in ('venue_authorized','independent_facts')))
  then raise exception 'A verified source with recorded reuse clearance is required' using errcode='22023'; end if;
  proposed := jsonb_populate_record(null::public.venue_schedule_items,p_item);
  if proposed.recurrence is distinct from 'weekly' or proposed.kind is null then
    raise exception 'A recurring series is required' using errcode='22023';
  end if;
  if exists(select 1 from wadup_private.research_series
      where venue_id=p_venue and (withdrawn_at is not null or owner_changed_at is not null) and original_kind=proposed.kind)
    or exists(select 1 from public.venue_schedule_items s where s.venue_id=p_venue and
      (lower(trim(s.title))=lower(trim(proposed.title)) or
       (s.kind=proposed.kind and s.start_time is not distinct from proposed.start_time and s.weekdays && proposed.weekdays)))
    or exists(select 1 from public.venue_event_schedule s where s.venue_id=p_venue and
      s.event_type=proposed.kind and s.day_of_week=any(proposed.weekdays) and s.start_time is not distinct from proposed.start_time)
    or exists(select 1 from public.venue_events s where s.venue_id=p_venue and lower(trim(s.title))=lower(trim(proposed.title))
      and (s.owner_corrected_at is not null or s.start_time>=now()-interval '14 days'
        or exists(select 1 from public.venue_event_corrections c where c.event_id=s.id)))
  then return jsonb_build_object('status','review_identity'); end if;

  insert into public.venue_schedule_items(venue_id,title,kind,recurrence,weekdays,starts_on,ends_on,
    start_time,end_time,description,source_url,verified_at,offer_price_cents,regular_price_cents,discount_cents,discount_percent)
  values(p_venue,proposed.title,proposed.kind,'weekly',proposed.weekdays,p_checked_on,proposed.ends_on,
    proposed.start_time,proposed.end_time,coalesce(proposed.description,''),proposed.source_url,now(),
    proposed.offer_price_cents,proposed.regular_price_cents,proposed.discount_cents,proposed.discount_percent)
  returning * into proposed;
  insert into wadup_private.research_series(venue_id,series_key,schedule_id,original_kind,original_source_url)
    values(p_venue,p_series_key,proposed.id,proposed.kind,proposed.source_url);
  return jsonb_build_object('status','inserted','id',proposed.id);
end;
$$;
revoke all on function wadup_private.import_researched_series(uuid,text,date,jsonb) from public,anon,authenticated,service_role;


create or replace function public.wadup_calendar_write(p_actor uuid,p_venue uuid,p_item uuid,p_action text,
  p_patch jsonb,p_expected timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  previous public.venue_schedule_items;
  proposed public.venue_schedule_items;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,false);
  perform pg_advisory_xact_lock(hashtextextended(p_venue::text,0));
  if p_action='insert' then
    proposed := jsonb_populate_record(null::public.venue_schedule_items,p_patch);
    insert into public.venue_schedule_items (venue_id,title,kind,recurrence,weekdays,week_interval,month_ordinals,starts_on,ends_on,event_date,
      start_time,end_time,description,source_url,verified_at,offer_price_cents,regular_price_cents,discount_cents,discount_percent,is_active,updated_at,calendar_origin)
    values (p_venue,proposed.title,proposed.kind,proposed.recurrence,proposed.weekdays,coalesce(proposed.week_interval,1),coalesce(proposed.month_ordinals,'{}'),proposed.starts_on,proposed.ends_on,
      proposed.event_date,proposed.start_time,proposed.end_time,proposed.description,proposed.source_url,proposed.verified_at,
      proposed.offer_price_cents,proposed.regular_price_cents,proposed.discount_cents,proposed.discount_percent,
      proposed.is_active,clock_timestamp(),'owner_created')
    returning * into proposed;
    return to_jsonb(proposed);
  end if;
  select * into previous from public.venue_schedule_items where venue_id=p_venue and id=p_item for update;
  if not found then raise exception 'Schedule item not found' using errcode='P0002'; end if;
  if p_action='delete' then
    delete from public.venue_schedule_items where venue_id=p_venue and id=p_item;
    return '{}'::jsonb;
  end if;
  if p_action='occurrence' and previous.updated_at is distinct from p_expected then
    raise exception 'The schedule changed. Reload before editing this occurrence.' using errcode='40001';
  end if;
  if p_action not in ('occurrence','save','end_series') then
    raise exception 'Invalid schedule action' using errcode='22023';
  end if;
  proposed := jsonb_populate_record(previous,p_patch);
  update public.venue_schedule_items set
    title=case when p_action='save' then proposed.title else previous.title end,
    kind=case when p_action='save' then proposed.kind else previous.kind end,
    recurrence=case when p_action='save' then proposed.recurrence else previous.recurrence end,
    weekdays=case when p_action='save' then proposed.weekdays else previous.weekdays end,
    week_interval=case when p_action='save' then proposed.week_interval else previous.week_interval end,
    month_ordinals=case when p_action='save' then proposed.month_ordinals else previous.month_ordinals end,
    starts_on=case when p_action='save' then proposed.starts_on else previous.starts_on end,
    ends_on=case when p_action in ('save','end_series') then proposed.ends_on else previous.ends_on end,
    event_date=case when p_action='save' then proposed.event_date else previous.event_date end,
    start_time=case when p_action='save' then proposed.start_time else previous.start_time end,
    end_time=case when p_action='save' then proposed.end_time else previous.end_time end,
    description=case when p_action='save' then proposed.description else previous.description end,
    source_url=case when p_action='save' then proposed.source_url else previous.source_url end,
    verified_at=case when p_action='save' then proposed.verified_at else previous.verified_at end,
    is_active=case when p_action='save' then proposed.is_active else previous.is_active end,
    offer_price_cents=case when p_action='save' then proposed.offer_price_cents else previous.offer_price_cents end,
    regular_price_cents=case when p_action='save' then proposed.regular_price_cents else previous.regular_price_cents end,
    discount_cents=case when p_action='save' then proposed.discount_cents else previous.discount_cents end,
    discount_percent=case when p_action='save' then proposed.discount_percent else previous.discount_percent end,
    occurrence_overrides=case when p_action='occurrence' then proposed.occurrence_overrides else previous.occurrence_overrides end,
    updated_at=clock_timestamp()
    where venue_id=p_venue and id=p_item returning * into proposed;
  return to_jsonb(proposed);
end;
$$;

create or replace function public.wadup_venue_research_progress(p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform wadup_private.lock_research_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(latest) order by latest.recheck_on,latest.venue_name)
    from (select distinct on(c.venue_id) c.*,v.name as venue_name,coalesce((select jsonb_agg(to_jsonb(l) order by l.title) from wadup_private.venue_research_leads l where l.venue_id=c.venue_id),'[]') as private_leads
      from wadup_private.venue_research_checks c join public.venues v on v.id=c.venue_id
      order by c.venue_id,c.checked_on desc) latest),'[]');
end;
$$;
