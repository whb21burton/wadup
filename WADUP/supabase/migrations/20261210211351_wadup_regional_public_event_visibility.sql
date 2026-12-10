-- Keep public child feeds from surfacing a venue hidden by a regional
-- decision. Service-role and owner management data are retained in place.
create function wadup_private.regional_venue_feed_visible(p_venue uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select from public.venues v where v.id=p_venue and v.regional_excluded);
$$;
revoke all on function wadup_private.regional_venue_feed_visible(uuid) from public,anon,authenticated;
grant execute on function wadup_private.regional_venue_feed_visible(uuid) to anon,authenticated;
create policy regional_venue_event_feed on public.venue_events as restrictive for select to anon,authenticated
  using (wadup_private.regional_venue_feed_visible(venue_id));
create policy regional_recurring_event_feed on public.venue_event_schedule as restrictive for select to anon,authenticated
  using (wadup_private.regional_venue_feed_visible(venue_id));

create function wadup_private.regional_event_venue_key(p_name text,p_city text,p_state text) returns text
language sql immutable strict set search_path='' as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(p_name),'[^a-z0-9]+',' ','g'))
    || '|' || pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(p_city),'[^a-z0-9]+',' ','g'))
    || '|' || case pg_catalog.lower(pg_catalog.btrim(p_state))
      when 'tennessee' then 'tn' when 'georgia' then 'ga' when 'alabama' then 'al'
      when 'north carolina' then 'nc' else pg_catalog.lower(pg_catalog.btrim(p_state)) end;
$$;
revoke all on function wadup_private.regional_event_venue_key(text,text,text) from public,anon,authenticated;
create index regional_excluded_event_venues_idx on public.venues
 (wadup_private.regional_event_venue_key(name,city,state)) where regional_excluded;

create function wadup_private.regional_provider_event_visible(p_name text,p_city text,p_state text) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select from public.venues v where v.regional_excluded
    and wadup_private.regional_event_venue_key(v.name,v.city,v.state)
      = wadup_private.regional_event_venue_key(p_name,p_city,p_state));
$$;
revoke all on function wadup_private.regional_provider_event_visible(text,text,text) from public,anon,authenticated;
grant execute on function wadup_private.regional_provider_event_visible(text,text,text) to anon,authenticated;
create policy regional_provider_event_feed on public.tm_events_cache as restrictive for select to anon,authenticated
  using (wadup_private.regional_provider_event_visible(venue_name,city,state));
