create or replace function public.wadup_regional_worker(p_device uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  auth jsonb;
  selected wadup_private.regional_packet_steps;
  packet wadup_private.regional_packets;
  receipt jsonb;
  next_roles text[];
  regional_role text;
  grant_id uuid;
  handoff jsonb;
  moment timestamptz:=clock_timestamp();
  local_day date:=(moment at time zone 'America/New_York')::date;
  permitted_count integer;
  final_state text;
begin
  -- Reuse the existing worker's token validation, credential revocation,
  -- heartbeat and emergency-stop row lock for the entire transaction.
  auth:=public.wadup_research_worker(p_device,'heartbeat',case when p_action='heartbeat' then p_data else '{}'::jsonb end);
  if p_action='heartbeat' then return auth; end if;
  if auth->>'mode'<>'supervised' or not coalesce((auth->>'enabled')::boolean,false) then
    return jsonb_build_object('stopped',true);
  end if;

  if p_action='claim' then
    update wadup_private.regional_packet_steps s set state=case when attempts>=3 then 'failed' else 'pending' end,
      finished_at=case when attempts>=3 then moment else null end,
      lease=null,lease_until=null,device_id=null
    where s.state='running' and s.lease_until<=moment;
    select s.* into selected from wadup_private.regional_packet_steps s
    join wadup_private.regional_packets p on p.id=s.packet_id
    join wadup_private.regional_territories t on t.id=p.territory_id
    join wadup_private.regional_agents a on (a.territory_id,a.role)=(p.territory_id,s.role)
    where s.state='running' and s.device_id=p_device and not t.paused and not a.paused
    order by s.lease_until,s.packet_id limit 1;
    if not found then
      permitted_count:=(auth->>'daily_limit')::integer-
        (select count(*) from wadup_private.regional_packet_claims where eastern_day=local_day)-
        (select count(*) from wadup_private.venue_research_attempts where eastern_day=local_day);
      if permitted_count<=0 or exists(select from wadup_private.regional_packet_steps where state='running') then
        return jsonb_build_object('job',null);
      end if;
      select s.* into selected from wadup_private.regional_packet_steps s
      join wadup_private.regional_packets p on p.id=s.packet_id
      join wadup_private.regional_territories t on t.id=p.territory_id
      join wadup_private.regional_agents a on (a.territory_id,a.role)=(p.territory_id,s.role)
      join wadup_private.regional_areas area on (area.territory_id,area.id)=(p.territory_id,p.area_id)
      where s.state='pending' and not t.paused and not a.paused and s.due_at<=moment
      order by s.due_at,case when area.kind='rural' then 0 else 1 end,s.packet_id,s.role
      for update of s skip locked limit 1;
      if not found then return jsonb_build_object('job',null); end if;
      grant_id:=gen_random_uuid();
      update wadup_private.regional_packet_steps set state='running',device_id=p_device,
        lease=grant_id,lease_until=moment+interval '10 minutes',attempts=attempts+1
      where packet_id=selected.packet_id and role=selected.role returning * into selected;
      insert into wadup_private.regional_packet_claims values(grant_id,local_day,p_device);
    end if;
    select * into strict packet from wadup_private.regional_packets where id=selected.packet_id;
    if selected.role='schedule_and_deals' then
      select result into handoff from wadup_private.regional_packet_steps
      where packet_id=packet.id and role='website_research' and result->>'needsSchedule'='true';
    end if;
    return jsonb_build_object('job',jsonb_build_object('id',packet.id,'role',selected.role,'lease',selected.lease,
      'territory',packet.territory_id,'area',packet.area_id,'input',coalesce(packet.inputs->selected.role,'{}'::jsonb),
      'handoff',handoff));
  end if;
  if p_action<>'finish' then raise invalid_parameter_value; end if;
  grant_id:=(p_data->>'lease')::uuid;
  if exists(select from wadup_private.regional_packet_receipts where lease=grant_id and device_id=p_device) then
    return jsonb_build_object('recorded',true,'replayed',true);
  end if;
  receipt:=p_data->'receipt';
  if jsonb_typeof(receipt) is distinct from 'object' or octet_length(receipt::text)>32000
    or coalesce(receipt->>'status','') not in ('completed','held','failed') then raise invalid_parameter_value; end if;
  select * into selected from wadup_private.regional_packet_steps
    where lease=grant_id and device_id=p_device and state='running' and lease_until>moment for update;
  if not found then return jsonb_build_object('expired',true); end if;

  select * into strict packet from wadup_private.regional_packets where id=selected.packet_id;
  insert into wadup_private.regional_packet_receipts(lease,packet_id,role,device_id)
  values(grant_id,packet.id,selected.role,p_device);
  final_state:=case when receipt->>'status'='failed' and selected.attempts<3 then 'pending' else receipt->>'status' end;
  update wadup_private.regional_packet_steps set state=final_state,result=receipt,lease=null,lease_until=null,
    finished_at=case when final_state='pending' then null else moment end,
    due_at=case when final_state='pending' then moment+(interval '5 minutes'*selected.attempts) else due_at end
    where packet_id=packet.id and role=selected.role;

  if selected.role='categorization' and receipt->>'reason'='category_approval_required' then
    insert into wadup_private.regional_category_requests(packet_id,category,subcategory)
      values(packet.id,left(receipt->>'category',100),left(receipt->>'subcategory',120)) on conflict do nothing;
  end if;
  if selected.role in ('venue_discovery','maintenance','local_events','website_research')
    and final_state='completed' and receipt->>'sourceChecked'='true' then
    insert into wadup_private.regional_coverage_observations(packet_id,role) values(packet.id,selected.role)
      on conflict do nothing;
  end if;

  if final_state='completed' then
    next_roles:=case
      when selected.role='venue_discovery' then array['categorization']
      when selected.role='categorization' and (packet.inputs ? 'website_research') then array['website_research']
      when selected.role='website_research' and receipt->>'needsSchedule'='true' then array['schedule_and_deals']
      when selected.role='maintenance' and receipt->>'reason' in ('opening','relocation','name_change')
        then array['categorization']
      when selected.role='local_events' and receipt->>'hasEvents'='true' then array['categorization','schedule_and_deals']
      else array[]::text[] end;
    foreach regional_role in array next_roles loop
      insert into wadup_private.regional_packet_steps(packet_id,role,state,finished_at,result)
      values(packet.id,regional_role,case when (jsonb_typeof(packet.inputs->regional_role)='object' or (selected.role='website_research' and regional_role='schedule_and_deals')) then 'pending' else 'held' end,
        case when (jsonb_typeof(packet.inputs->regional_role)='object' or (selected.role='website_research' and regional_role='schedule_and_deals')) then null else moment end,
        case when (jsonb_typeof(packet.inputs->regional_role)='object' or (selected.role='website_research' and regional_role='schedule_and_deals')) then null else '{"reason":"handoff_evidence_needed"}'::jsonb end)
      on conflict do nothing;
    end loop;
  end if;
  return jsonb_build_object('recorded',true,'state',final_state);
end;
$$;
revoke all on function public.wadup_regional_worker(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wadup_regional_worker(uuid,text,jsonb) to anon;


do $$
declare
  definition text:=pg_get_functiondef('public.wadup_research_worker(uuid,text,jsonb)'::regprocedure);
  old_statement text:='select count(*) into used from wadup_private.venue_research_attempts where eastern_day=local_day;';
  new_statement text:='select
        (select count(*) from wadup_private.venue_research_attempts where eastern_day=local_day) +
        (select count(*) from wadup_private.regional_packet_claims where eastern_day=local_day)
        into used;';
begin
  if strpos(definition,old_statement)=0 then
    raise exception 'Unexpected research worker allocator version';
  end if;
  execute replace(definition,old_statement,new_statement);
end
$$;
