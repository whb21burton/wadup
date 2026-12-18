begin;
-- WADUP-DEV only. Existing authenticated Admin route remains the single reader.
create function public.wadup_profile_audit(p_actor uuid,p_after uuid)
returns table(id uuid,base jsonb,detail jsonb)
language sql stable security definer set search_path=''
as $audit$
  select v.id,to_jsonb(c),jsonb_build_object(
    'subcategory',v.subcategory,'address',nullif(btrim(v.address),''),
    'phone',nullif(btrim(v.phone),''),'website',nullif(btrim(v.website),''),
    'protected',coalesce(v.is_claimed,false) or v.owner_id is not null or bl.venue_id is not null,
    'hours',v.hours,'ownerHours',bl.content->'hours',
    'periods',(select jsonb_agg(jsonb_build_array(s.day_of_week,s.open_time,s.close_time,s.happy_hour_start,s.happy_hour_end,s.has_happy_hour))
       from public.venue_schedule s where s.venue_id=v.id),
    'confirmed',(select jsonb_object_agg(field,last_check) from (
       select p.field,max(l.checked_on) as last_check from wadup_private.supervised_venue_publication_log p
       join wadup_private.venue_research_leads l on l.venue_id=p.venue_id and l.lead_key=p.lead_key and l.evidence=p.approved_value
       where p.venue_id=v.id and l.validation_state='validated'
          and p.approved_value=case p.field when 'website' then v.website when 'phone' then v.phone when 'address' then v.address end
       group by p.field) a),
    'bindings',(select count(*) from wadup_private.regional_source_scopes s
       where s.profile_venue_id=v.id and s.role='website_research' and s.territory='chattanooga'),
    'schedule',(select jsonb_agg(jsonb_build_object('kind',s.kind,'title',s.title,'repeat',s.recurrence,
       'weekdays',s.weekdays,'interval',s.week_interval,'ordinals',s.month_ordinals,'from',s.starts_on,'through',s.ends_on,'date',s.event_date,
       'start',s.start_time,'end',s.end_time,'checked',case when nullif(s.source_url,'') is not null then s.verified_at end,
       'details',left(s.description,420),'overrides',s.occurrence_overrides,'cents',s.offer_price_cents,'pct',s.discount_percent)
       order by s.title) from public.venue_schedule_items s
       where s.venue_id=v.id and s.is_active and coalesce(s.ends_on,s.event_date,current_date)>=current_date-1),
    'weekly',(select jsonb_agg(jsonb_build_array(s.event_type,s.day_of_week,s.start_time,s.end_time))
       from public.venue_event_schedule s where s.venue_id=v.id and s.is_active),
    'events',(select jsonb_agg(jsonb_build_object('title',e.title,'type',e.event_type,'start',e.start_time,'end',e.end_time,
       'free',e.is_free,'ticket',e.ticket_url) order by e.start_time)
       from public.wadup_effective_venue_events e where e.venue_id=v.id and not e.canceled
          and coalesce(e.end_time,e.start_time)>=current_date-1)
  ) from public.wadup_venue_completeness(p_actor,p_after) c
  join public.venues v on v.id=c.id
  left join wadup_private.business_listings bl on bl.venue_id=v.id
  where not coalesce(v.regional_excluded,false) and not coalesce(v.is_private,false) and not coalesce(v.is_hidden,false)
  order by v.id
$audit$;
revoke all on function public.wadup_profile_audit(uuid,uuid) from public,anon,authenticated;
grant execute on function public.wadup_profile_audit(uuid,uuid) to service_role;
commit;
