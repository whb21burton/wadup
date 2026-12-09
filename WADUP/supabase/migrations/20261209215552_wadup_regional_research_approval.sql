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
    starts_on,ends_on,weekdays,start_time,end_time,confirmed_at)
  values(lead.venue_id,lead.id,'approved',trim(offer.title),trim(offer.terms),
    (p_offer->>'evidence_url')||E'\n'||trim(offer.evidence),offer.regular_cents,offer.offer_cents,offer.starts_on,
    offer.ends_on,offer.weekdays,offer.start_time,offer.end_time,clock_timestamp()) returning * into offer;
  insert into wadup_private.hot_deal_audit(deal_id,actor,action,decision_note,current)
    values(offer.id,p_actor,'approve_research',trim(p_note),to_jsonb(offer));
  return to_jsonb(offer);
end;
$$;
