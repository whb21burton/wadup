alter table wadup_private.hot_deals add column kind text not null default 'general'
  check (kind in ('general','happy_hour'));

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
      insert into wadup_private.hot_deals(venue_id,submitted_by,title,terms,evidence,regular_cents,offer_cents,starts_on,ends_on,weekdays,start_time,end_time,kind)
      values(p_venue,p_actor,btrim(proposal.title),btrim(proposal.terms),btrim(proposal.evidence),proposal.regular_cents,proposal.offer_cents,
        proposal.starts_on,proposal.ends_on,proposal.weekdays,proposal.start_time,proposal.end_time,coalesce(proposal.kind,'general')) returning * into new_deal;
    else
      update wadup_private.hot_deals set submitted_by=p_actor,status='pending',revision=revision+1,confirmed_at=null,
        title=btrim(proposal.title),terms=btrim(proposal.terms),evidence=btrim(proposal.evidence),
        regular_cents=proposal.regular_cents,offer_cents=proposal.offer_cents,starts_on=proposal.starts_on,ends_on=proposal.ends_on,
        weekdays=proposal.weekdays,start_time=proposal.start_time,end_time=proposal.end_time,kind=coalesce(proposal.kind,old_deal.kind),updated_at=clock_timestamp()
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

create or replace function public.wadup_approve_researched_hot_deal(p_actor uuid,p_lead uuid,p_offer jsonb,p_note text)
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
      and not coalesce(v.is_hidden,false)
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
    starts_on,ends_on,weekdays,start_time,end_time,confirmed_at,kind)
  values(lead.venue_id,lead.id,'approved',trim(offer.title),trim(offer.terms),
    (p_offer->>'evidence_url')||E'\n'||trim(offer.evidence),offer.regular_cents,offer.offer_cents,offer.starts_on,
    offer.ends_on,offer.weekdays,offer.start_time,offer.end_time,clock_timestamp(),coalesce(offer.kind,'general')) returning * into offer;
  insert into wadup_private.hot_deal_audit(deal_id,actor,action,decision_note,current)
    values(offer.id,p_actor,'approve_research',trim(p_note),to_jsonb(offer));
  return to_jsonb(offer);
end;
$$;

drop function public.wadup_hot_deals_read(uuid);

create function public.wadup_hot_deals_read(p_venue uuid default null)
returns table(id uuid,venue_id uuid,title text,terms text,regular_cents integer,offer_cents integer,
 starts_on date,ends_on date,weekdays integer[],start_time time,end_time time,confirmed_at timestamptz,lat double precision,lng double precision,origin text,kind text)
language sql stable security definer set search_path='' as $$
 select d.id,d.venue_id,d.title,d.terms,d.regular_cents,d.offer_cents,d.starts_on,d.ends_on,d.weekdays,
  d.start_time,d.end_time,d.confirmed_at,v.lat::double precision,v.lng::double precision,case when d.research_id is null then 'business' else 'research' end,d.kind
 from wadup_private.hot_deals d join public.venues v on v.id=d.venue_id
 where d.status='approved' and d.confirmed_at is not null and d.ends_on>=current_date-1
   and (p_venue is null or d.venue_id=p_venue)
   and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
 order by d.id limit 1000
$$;

revoke all on function public.wadup_hot_deals_read(uuid) from public,anon,authenticated;
grant execute on function public.wadup_hot_deals_read(uuid) to service_role;
