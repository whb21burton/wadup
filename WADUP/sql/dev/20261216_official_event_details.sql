-- DEV only. Existing service-only official feed, no changes to grants or the RPC.
do $check$
begin
  if not (select relrowsecurity from pg_class where oid='public.official_venue_performances'::regclass)
     or has_table_privilege('anon','public.official_venue_performances','SELECT')
     or has_table_privilege('authenticated','public.official_venue_performances','SELECT') then
    raise exception 'Expected the service-only official performances table';
  end if;
end $check$;
alter table public.official_venue_performances add column event_details jsonb
  constraint official_event_details_valid check (
    event_details is null or (
      performance_key like 'reviewed:%' and jsonb_typeof(event_details)='object'
      and event_details ?& array['location','kind','source','terms']
      and octet_length(event_details::text)<=8192
    )
  );
