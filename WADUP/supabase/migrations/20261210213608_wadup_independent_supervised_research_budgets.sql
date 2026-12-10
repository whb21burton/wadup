alter table wadup_private.research_worker_control
  add column public_http_daily_limit integer not null default 24 check (public_http_daily_limit between 0 and 24),
  add column public_http_domain_limit integer not null default 3 check (public_http_domain_limit between 0 and 3);

-- Keep the shared ledger lock, cutoff, spacing, and source policies in the existing RPCs.
do $$
declare
  legacy text:=pg_get_functiondef('public.wadup_research_worker(uuid,text,jsonb)'::regprocedure);
  source text:=pg_get_functiondef('public.wadup_regional_source_worker(uuid,text,jsonb)'::regprocedure);
  worker text:=pg_get_functiondef('public.wadup_regional_worker(uuid,text,jsonb)'::regprocedure);
  operations text:=pg_get_functiondef('public.wadup_regional_operations(uuid,text,jsonb)'::regprocedure);
  heartbeat_anchor text:='''mode'',settings.mode,''daily_limit'',settings.daily_limit';
  legacy_daily_anchor text:='>=settings.daily_limit*2';
  legacy_domain_anchor text:='r.domain=domain_name and r.eastern_day=local_day)>=3';
  regional_source_anchor text:='slots>=(auth->>''daily_limit'')::int*2 or used>=3';
  order_anchor text:='order by s.due_at,case when area.kind=''rural'' then 0 else 1 end,s.packet_id,s.role';
  status_anchor text:='''packet'',packet,';
begin
  if strpos(legacy,heartbeat_anchor)=0 or strpos(legacy,legacy_daily_anchor)=0
    or strpos(legacy,legacy_domain_anchor)=0 or strpos(source,regional_source_anchor)=0
    or strpos(worker,order_anchor)=0 or strpos(operations,status_anchor)=0 then
    raise exception 'Unexpected scoped worker definitions';
  end if;
  execute replace(replace(replace(legacy,
    heartbeat_anchor,heartbeat_anchor||',''public_http_daily_limit'',settings.public_http_daily_limit,''public_http_domain_limit'',settings.public_http_domain_limit'),
    legacy_daily_anchor,'>=settings.public_http_daily_limit'),
    legacy_domain_anchor,'r.domain=domain_name and r.eastern_day=local_day)>=settings.public_http_domain_limit');
  execute replace(source,regional_source_anchor,
    'slots>=(auth->>''public_http_daily_limit'')::int or used>=(auth->>''public_http_domain_limit'')::int');

  -- Age work out of the role ordering so discovery and rural coverage cannot
  -- continually lose their place to new handoffs. Existing leases are recovered first.
  execute replace(worker,order_anchor,$order$
    order by
      case when s.due_at<=moment-interval '24 hours' then 0 else 1 end,
      case when s.due_at<=moment-interval '24 hours' then s.due_at end,
      case s.role when 'schedule_and_deals' then 0 when 'categorization' then 1
        when 'local_events' then 2 when 'website_research' then 3
        when 'maintenance' then 4 when 'venue_discovery' then 5 else 6 end,
      case when area.kind='rural' then 0 else 1 end,s.due_at,s.packet_id,s.role
$order$);
  execute replace(operations,status_anchor,status_anchor||$status$
    'budget',(select jsonb_build_object('dailyClaims',daily_limit,'dailyPublicRequests',public_http_daily_limit,
      'dailyPublicRequestsPerDomain',public_http_domain_limit) from wadup_private.research_worker_control where singleton),
$status$);
end
$$;
