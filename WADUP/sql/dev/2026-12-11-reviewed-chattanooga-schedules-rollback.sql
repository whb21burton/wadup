begin;
-- DEV only. Use the same table locks as the approved apply.
lock table public.venues, public.venue_schedule_items, public.venue_events, wadup_private.research_series
  in share row exclusive mode nowait;
lock table wadup_private.business_claims, wadup_private.business_listings, wadup_private.business_listing_history,
  wadup_private.venue_research_leads, wadup_private.regional_source_scopes, public.venue_event_corrections,
  public.venue_event_schedule, public.venue_schedule in share mode nowait;

do $$
declare r record;
begin
  for r in select * from wadup_private.supervised_schedule_publication_log
    where batch='2026-12-11-reviewed-chattanooga-schedules' and rolled_back_at is null for update
  loop
    if exists(select from public.venues where id=r.venue_id and (owner_id is not null or coalesce(is_claimed,false)))
      or exists(select from wadup_private.business_claims where venue_id=r.venue_id and status='verified')
      or exists(select from wadup_private.business_listings where venue_id=r.venue_id)
      or exists(select from wadup_private.business_listing_history where venue_id=r.venue_id)
    then raise exception 'Venue acquired protected changes: %',r.item_key; end if;
    if r.kind='hours' then
      update public.venues set hours=r.before_value where id=r.row_id and hours=r.after_value;
    elsif r.kind='series' then
      delete from wadup_private.research_series where schedule_id=r.row_id and owner_changed_at is null and withdrawn_at is null;
      if not found then raise exception 'Series identity changed: %',r.item_key; end if;
      delete from public.venue_schedule_items s where s.id=r.row_id and to_jsonb(s)=r.after_value;
    else
      delete from public.venue_events e where e.id=r.row_id and to_jsonb(e)=r.after_value
        and not exists(select from public.venue_event_corrections c where c.event_id=e.id);
    end if;
    if not found then raise exception 'Published record changed: %',r.item_key; end if;
    update wadup_private.supervised_schedule_publication_log set rolled_back_at=clock_timestamp()
      where (batch,venue_id,kind,item_key)=(r.batch,r.venue_id,r.kind,r.item_key);
  end loop;
end $$;

commit;
