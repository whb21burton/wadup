alter table public.venue_schedule_items
  add column week_interval smallint not null default 1,
  add column month_ordinals smallint[] not null default '{}',
  add constraint venue_schedule_repeat_pattern check (
    week_interval in (1,2)
    and month_ordinals <@ array[-1,1,2,3,4]::smallint[]
    and array_position(month_ordinals,null) is null and cardinality(month_ordinals)<=5
    and (week_interval=1 or (recurrence='weekly' and starts_on is not null and cardinality(month_ordinals)=0))
    and (recurrence='weekly' or cardinality(month_ordinals)=0)
  );

create table wadup_private.venue_research_checks (
  venue_id uuid not null references public.venues(id) on delete restrict,
  checked_on date not null,
  recheck_on date generated always as (checked_on+90) stored,
  sources jsonb not null check (jsonb_typeof(sources)='array' and jsonb_array_length(sources)>0),
  disposition text not null check (disposition in ('eligible','no_schedule','held')),
  findings text not null check (char_length(trim(findings)) between 2 and 3000),
  calendar_count integer not null check (calendar_count>=0),
  hot_deal_count integer not null check (hot_deal_count>=0),
  primary key(venue_id,checked_on)
);
alter table wadup_private.venue_research_checks enable row level security;
revoke all on wadup_private.venue_research_checks from public,anon,authenticated,service_role;

alter table wadup_private.hot_deals
  alter column submitted_by drop not null,
  add column research_id uuid unique references wadup_private.hot_deal_research(id),
  add constraint hot_deals_origin check ((submitted_by is null) <> (research_id is null));

create function wadup_private.lock_research_admin(p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=a.user_id
    where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false)
      and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=statement_timestamp())
    for share of a,p,u;
  if not found then raise exception 'Active super administrator required' using errcode='42501'; end if;
end;
$$;
revoke all on function wadup_private.lock_research_admin(uuid) from public,anon,authenticated,service_role;

create function public.wadup_approve_researched_hot_deal(p_actor uuid,p_lead uuid,p_offer jsonb,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  lead wadup_private.hot_deal_research;
  offer wadup_private.hot_deals;
  today date := (statement_timestamp() at time zone 'America/New_York')::date;
begin
  perform wadup_private.lock_research_admin(p_actor);
  select r.* into lead from wadup_private.hot_deal_research r
    join public.venues v on v.id=r.venue_id
    where r.id=p_lead and r.recheck_on>today and not coalesce(v.is_private,false)
      and not coalesce(v.is_hidden,false) and v.city ilike 'Chattanooga'
    for update of r for share of v;
  if not found then raise exception 'Research lead is unavailable or due for rechecking' using errcode='P0002'; end if;
  if exists (select 1 from wadup_private.business_members where venue_id=lead.venue_id and member=p_actor
    and (status='active' or affiliated_since is not null)) then
    raise exception 'An independent super administrator is required' using errcode='42501';
  end if;
  if exists (select 1 from wadup_private.hot_deals where research_id=lead.id) then
    raise exception 'This research lead has already been approved' using errcode='40001';
  end if;
  if coalesce(char_length(trim(p_note)),0) not between 10 and 1000
      or coalesce(p_offer->>'evidence_url','') !~ '^https://[A-Za-z0-9.-]+(/[^[:space:]]*)?$'
      or coalesce(char_length(trim(p_offer->>'evidence')),0) not between 10 and 1400
      or coalesce(p_offer->>'verified','')<>'true' then
    raise exception 'Official source, pricing evidence and decision reason are required' using errcode='22023';
  end if;
  offer := jsonb_populate_record(null::wadup_private.hot_deals,p_offer);
  if offer.ends_on<today or offer.weekdays is null then
    raise exception 'Choose a current offer with an expiration' using errcode='22023';
  end if;
  insert into wadup_private.hot_deals(venue_id,research_id,status,title,terms,evidence,regular_cents,offer_cents,
    starts_on,ends_on,weekdays,start_time,end_time,confirmed_at)
  values(lead.venue_id,lead.id,'approved',trim(offer.title),trim(offer.terms),
    (p_offer->>'evidence_url')||E'\n'||trim(offer.evidence),offer.regular_cents,offer.offer_cents,offer.starts_on,
    offer.ends_on,offer.weekdays,offer.start_time,offer.end_time,clock_timestamp()) returning * into offer;
  insert into wadup_private.hot_deal_audit(deal_id,actor,action,decision_note,current)
    values(offer.id,p_actor,'approve_research',trim(p_note),to_jsonb(offer));
  return to_jsonb(offer);
end;
$$;
revoke all on function public.wadup_approve_researched_hot_deal(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.wadup_approve_researched_hot_deal(uuid,uuid,jsonb,text) to service_role;

create function public.wadup_venue_research_progress(p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform wadup_private.lock_research_admin(p_actor);
  return coalesce((select jsonb_agg(to_jsonb(latest) order by latest.recheck_on,latest.venue_name)
    from (select distinct on(c.venue_id) c.*,v.name as venue_name
      from wadup_private.venue_research_checks c join public.venues v on v.id=c.venue_id
      order by c.venue_id,c.checked_on desc) latest),'[]');
end;
$$;
revoke all on function public.wadup_venue_research_progress(uuid) from public,anon,authenticated;
grant execute on function public.wadup_venue_research_progress(uuid) to service_role;


create or replace function public.wadup_calendar_write(p_actor uuid,p_venue uuid,p_item uuid,p_action text,
  p_patch jsonb,p_expected timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  previous public.venue_schedule_items;
  proposed public.venue_schedule_items;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,false);
  if p_action='insert' then
    proposed := jsonb_populate_record(null::public.venue_schedule_items,p_patch);
    insert into public.venue_schedule_items (venue_id,title,kind,recurrence,weekdays,week_interval,month_ordinals,starts_on,ends_on,event_date,
      start_time,end_time,description,source_url,verified_at,is_active,updated_at,calendar_origin)
    values (p_venue,proposed.title,proposed.kind,proposed.recurrence,proposed.weekdays,coalesce(proposed.week_interval,1),coalesce(proposed.month_ordinals,'{}'),proposed.starts_on,proposed.ends_on,
      proposed.event_date,proposed.start_time,proposed.end_time,proposed.description,proposed.source_url,proposed.verified_at,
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
    occurrence_overrides=case when p_action='occurrence' then proposed.occurrence_overrides else previous.occurrence_overrides end,
    updated_at=clock_timestamp()
    where venue_id=p_venue and id=p_item returning * into proposed;
  return to_jsonb(proposed);
end;
$$;

create or replace function public.wadup_hot_deal_command(
 p_actor uuid,p_action text,p_venue uuid,p_deal uuid,p_revision integer,p_input jsonb,p_note text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  old_deal wadup_private.hot_deals;
  new_deal wadup_private.hot_deals;
  proposal wadup_private.hot_deals;
  moderator boolean := p_action in ('queue','approve','reject','remove');
begin
  if moderator then
    perform 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
      where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false)
      for share of a,p;
    if not found then raise exception 'Super administrator required' using errcode='42501'; end if;
  end if;
  if p_action='queue' then
    return coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object('venue_name',v.name,'report_count',
      (select count(*) from wadup_private.hot_deal_reports r where r.deal_id=d.id),'reports',(select jsonb_agg(rr.note) from (select note from wadup_private.hot_deal_reports r where r.deal_id=d.id order by created_at desc limit 20) rr)) order by d.updated_at desc)
      from (select * from wadup_private.hot_deals where status in ('pending','approved') order by updated_at desc limit 200) d
      join public.venues v on v.id=d.venue_id),'[]');
  end if;
  if p_action in ('list','submit','revise','withdraw','reconfirm') then
    perform wadup_private.lock_calendar_membership(p_actor,p_venue,p_action='withdraw');
  end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(to_jsonb(d) order by d.updated_at desc)
      from (select * from wadup_private.hot_deals where venue_id=p_venue order by updated_at desc limit 200) d),'[]');
  end if;
  if p_action<>'submit' then
    select * into old_deal from wadup_private.hot_deals where id=p_deal and venue_id=p_venue for update;
    if not found then raise exception 'Offer not found' using errcode='P0002'; end if;
    if p_action='report' then
      if old_deal.status<>'approved' then raise exception 'Offer unavailable' using errcode='P0002'; end if;
      insert into wadup_private.hot_deal_reports(deal_id,actor,note) values(p_deal,p_actor,btrim(p_note))
        on conflict(deal_id,actor) do update set note=excluded.note,created_at=clock_timestamp();
      return '{}'::jsonb;
    end if;
    if old_deal.revision is distinct from p_revision then raise exception 'Offer changed. Reload and try again.' using errcode='40001'; end if;
    if old_deal.status='withdrawn' then raise exception 'Offer was withdrawn' using errcode='22023'; end if;
  end if;

  if p_action='revise' and old_deal.research_id is not null then
    raise exception 'Research offers are maintained by WADUP moderation' using errcode='42501';
  end if;
  if p_action in ('submit','revise') then
    proposal := jsonb_populate_record(null::wadup_private.hot_deals,p_input);
    if p_action='submit' then
      insert into wadup_private.hot_deals(venue_id,submitted_by,title,terms,evidence,regular_cents,offer_cents,starts_on,ends_on,weekdays,start_time,end_time)
      values(p_venue,p_actor,btrim(proposal.title),btrim(proposal.terms),btrim(proposal.evidence),proposal.regular_cents,proposal.offer_cents,
        proposal.starts_on,proposal.ends_on,proposal.weekdays,proposal.start_time,proposal.end_time) returning * into new_deal;
    else
      update wadup_private.hot_deals set submitted_by=p_actor,status='pending',revision=revision+1,confirmed_at=null,
        title=btrim(proposal.title),terms=btrim(proposal.terms),evidence=btrim(proposal.evidence),
        regular_cents=proposal.regular_cents,offer_cents=proposal.offer_cents,starts_on=proposal.starts_on,ends_on=proposal.ends_on,
        weekdays=proposal.weekdays,start_time=proposal.start_time,end_time=proposal.end_time,updated_at=clock_timestamp()
       where id=p_deal returning * into new_deal;
    end if;
  elsif moderator then
    if old_deal.submitted_by=p_actor or exists(
      select 1 from wadup_private.business_members where venue_id=p_venue and member=p_actor
      and (status='active' or affiliated_since is not null)
    ) then raise exception 'An independent super administrator is required' using errcode='42501'; end if;
    if coalesce(char_length(btrim(p_note)),0) not between 10 and 1000
      or (p_action in ('approve','reject') and old_deal.status<>'pending')
      or (p_action='remove' and old_deal.status<>'approved') then
      raise exception 'Invalid decision or missing rationale' using errcode='22023';
    end if;
    update wadup_private.hot_deals set status=case p_action when 'approve' then 'approved' when 'remove' then 'withdrawn' else 'rejected' end,
      confirmed_at=case when p_action='approve' then clock_timestamp() end,revision=revision+1,updated_at=clock_timestamp()
      where id=p_deal returning * into new_deal;
  elsif p_action in ('withdraw','reconfirm') then
    if p_action='reconfirm' and (old_deal.status<>'approved' or old_deal.ends_on<current_date-1) then
      raise exception 'Only eligible approved offers can be reconfirmed' using errcode='22023';
    end if;
    update wadup_private.hot_deals set status=case when p_action='withdraw' then 'withdrawn' else status end,
      confirmed_at=case when p_action='reconfirm' then clock_timestamp() else confirmed_at end,
      revision=revision+1,updated_at=clock_timestamp() where id=p_deal returning * into new_deal;
  else
    raise exception 'Unknown offer action' using errcode='22023';
  end if;
  insert into wadup_private.hot_deal_audit(deal_id,actor,action,decision_note,previous,current)
    values(new_deal.id,p_actor,p_action,btrim(p_note),case when old_deal.id is not null then to_jsonb(old_deal) end,to_jsonb(new_deal));
  return to_jsonb(new_deal);
end;
$$;

drop function public.wadup_hot_deals_read(uuid);

create function public.wadup_hot_deals_read(p_venue uuid default null)
returns table(id uuid,venue_id uuid,title text,terms text,regular_cents integer,offer_cents integer,
 starts_on date,ends_on date,weekdays integer[],start_time time,end_time time,confirmed_at timestamptz,lat double precision,lng double precision,origin text)
language sql stable security definer set search_path='' as $$
 select d.id,d.venue_id,d.title,d.terms,d.regular_cents,d.offer_cents,d.starts_on,d.ends_on,d.weekdays,
  d.start_time,d.end_time,d.confirmed_at,v.lat::double precision,v.lng::double precision,case when d.research_id is null then 'business' else 'research' end
 from wadup_private.hot_deals d join public.venues v on v.id=d.venue_id
 where d.status='approved' and d.confirmed_at is not null and d.ends_on>=current_date-1
   and (p_venue is null or d.venue_id=p_venue)
   and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
 order by d.id limit 1000
$$;

revoke all on function public.wadup_hot_deals_read(uuid) from public,anon,authenticated;
grant execute on function public.wadup_hot_deals_read(uuid) to service_role;

create or replace function public.wadup_hot_deal_research_queue(p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false)
    for share of a,p;
  if not found then raise exception 'Super administrator required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(d) order by d.verified_on desc,d.title,d.id)
    from (select r.*,v.name as venue_name
      from wadup_private.hot_deal_research r join public.venues v on v.id=r.venue_id
      where not exists(select 1 from wadup_private.hot_deals d where d.research_id=r.id)
        and r.recheck_on>(statement_timestamp() at time zone 'America/New_York')::date
        and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
      order by r.verified_on desc,r.title,r.id limit 200) d),'[]');
end;
$$;
