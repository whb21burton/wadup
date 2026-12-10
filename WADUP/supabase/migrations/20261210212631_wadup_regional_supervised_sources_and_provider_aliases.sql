create table wadup_private.regional_source_scopes (
  id text primary key,
  territory text not null,
  area text not null,
  role text not null check(role in ('website_research','local_events','maintenance')),
  url text not null,
  origin text not null check(origin ~ '^https://[-a-z0-9.]+$'),
  path_pattern text not null,
  cadence_days integer check(cadence_days in (1,7)),
  next_due date,
  label text not null,
  time_zone text not null,
  foreign key(territory,area) references wadup_private.regional_areas(territory_id,id),
  foreign key(territory,role) references wadup_private.regional_agents(territory_id,role),
  check((cadence_days is null)=(next_due is null))
);
insert into wadup_private.regional_source_scopes values
('dunlap-chamber','chattanooga','dunlap','local_events','https://www.sequatchie.com/calendar/','https://www.sequatchie.com',
 '^/(calendar/|20[0-9]{2}/[0-9]{2}/[0-9]{2}/[0-9]+/[a-z0-9-]+/)$',1,(now() at time zone 'America/New_York')::date,
 'Dunlap Chamber public calendar','America/Chicago'),
('cleveland-deli','chattanooga','cleveland','maintenance','https://www.churchstreet-deli.com/about','https://www.churchstreet-deli.com',
 '^/about/?$',7,(now() at time zone 'America/New_York')::date,'Church Street Deli official notices','America/New_York'),
('pucketts-chattanooga','chattanooga','chattanooga','website_research','https://www.puckettsrestaurant.com/',
 'https://www.puckettsrestaurant.com','^/($|chattanooga/?$|chattanooga/music(/[-a-z0-9]+)?/?$)',
 null,null,'Puckett’s Chattanooga','America/New_York');
alter table wadup_private.regional_source_scopes enable row level security;
revoke all on wadup_private.regional_source_scopes from public,anon,authenticated,service_role;

create table wadup_private.regional_source_requests (
  id uuid primary key default gen_random_uuid(),
  lease uuid not null references wadup_private.regional_packet_claims(lease),
  device_id uuid not null references wadup_private.research_worker_devices(id),
  domain text not null,
  url text not null,
  eastern_day date not null,
  reserved_at timestamptz not null default clock_timestamp(),
  result text check(result in ('checked','missing','held','failed')),
  bytes integer check(bytes between 0 and 524288),
  unique(lease,url)
);
create index regional_source_requests_day_idx on wadup_private.regional_source_requests(eastern_day,domain,reserved_at);
alter table wadup_private.regional_source_requests enable row level security;
revoke all on wadup_private.regional_source_requests from public,anon,authenticated,service_role;

create function public.wadup_regional_source_worker(p_device uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  auth jsonb;
  d date:=(clock_timestamp() at time zone 'America/New_York')::date;
  scope wadup_private.regional_source_scopes;
  job record;
  destination text:=p_data->>'url';
  domain_name text;
  request_id uuid;
  packet bigint;
  slots integer;
  used integer;
  last_request timestamptz;
begin
  auth:=public.wadup_research_worker(p_device,'heartbeat');
  if auth->>'mode'<>'supervised' or not coalesce((auth->>'enabled')::boolean,false) then
    return '{"stopped":true}'::jsonb;
  end if;
  if p_action='plan' then
    if (select count(*) from wadup_private.venue_research_attempts where eastern_day=d)
      +(select count(*) from wadup_private.regional_packet_claims where eastern_day=d)>=(auth->>'daily_limit')::int then
      return '{"planned":false,"reason":"daily_cap"}'::jsonb;
    end if;
    for scope in select s.* from wadup_private.regional_source_scopes s
      join wadup_private.regional_agents a on (a.territory_id,a.role)=(s.territory,s.role)
      join wadup_private.regional_territories t on t.id=s.territory
      where not a.paused and not t.paused and s.next_due<=d
      order by s.next_due,s.id limit 2 for update of s
    loop
      packet:=null;
      insert into wadup_private.regional_packets(territory_id,area_id,subject,source_url,inputs,created_by)
      values(scope.territory,scope.area,scope.label,scope.url,
        jsonb_build_object(scope.role,jsonb_build_object('sourceScope',scope.id)),p_device)
      on conflict do nothing returning id into packet;
      if packet is not null then
        insert into wadup_private.regional_packet_steps(packet_id,role) values(packet,scope.role);
      end if;
      update wadup_private.regional_source_scopes set next_due=d+scope.cadence_days where id=scope.id;
    end loop;
    return '{"planned":true}'::jsonb;
  end if;
  if p_action='result' then
    if coalesce(p_data->>'result','') not in ('checked','missing','held','failed') then raise invalid_parameter_value; end if;
    update wadup_private.regional_source_requests set result=p_data->>'result',bytes=(p_data->>'bytes')::integer
      where id=(p_data->>'id')::uuid and device_id=p_device and result is null;
    return jsonb_build_object('recorded',found);
  end if;
  if p_action not in ('scope','permit') then raise invalid_parameter_value; end if;
  select p.territory_id,p.area_id,p.inputs,s.role,s.lease into job
  from wadup_private.regional_packet_steps s join wadup_private.regional_packets p on p.id=s.packet_id
  join wadup_private.regional_territories t on t.id=p.territory_id
  join wadup_private.regional_agents a on (a.territory_id,a.role)=(t.id,s.role)
  where s.lease=(p_data->>'lease')::uuid and s.device_id=p_device and s.state='running'
    and s.lease_until>clock_timestamp() and not t.paused and not a.paused;
  if not found then return '{"allowed":false,"reason":"lease"}'::jsonb; end if;
  select * into scope from wadup_private.regional_source_scopes
  where id=job.inputs->job.role->>'sourceScope' and territory=job.territory_id and area=job.area_id and role=job.role;
  if not found then return '{"allowed":false,"reason":"policy"}'::jsonb; end if;
  if p_action='scope' then
    return jsonb_build_object('allowed',true,'source',to_jsonb(scope)-'next_due');
  end if;
  if coalesce(destination,'') !~ '^https://[-a-z0-9.]+/[a-zA-Z0-9./_-]*$'
    or left(destination,length(scope.origin)+1)<>scope.origin||'/'
    or destination like '%/../%' or destination like '%/./%'
    or (destination<>scope.origin||'/robots.txt'
       and substring(destination from length(scope.origin)+1) !~ scope.path_pattern) then
    return '{"allowed":false,"reason":"policy"}'::jsonb;
  end if;
  domain_name:=split_part(destination,'/',3);
  select count(*) into slots from (
    select url from wadup_private.regional_source_requests where eastern_day=d
    union all select url from wadup_private.research_worker_requests where eastern_day=d
  ) all_requests;
  select count(*),max(reserved_at) into used,last_request from (
    select reserved_at from wadup_private.regional_source_requests where eastern_day=d and domain=domain_name
    union all select reserved_at from wadup_private.research_worker_requests where eastern_day=d and domain=domain_name
  ) domain_requests;
  if slots>=(auth->>'daily_limit')::int*2 or used>=3 then
    return '{"allowed":false,"reason":"daily_cap"}'::jsonb;
  end if;
  if last_request>clock_timestamp()-interval '1 second' then return '{"allowed":false,"reason":"spacing"}'::jsonb; end if;
  if exists(select from wadup_private.research_worker_requests r where r.url=destination and r.eastern_day=d)
    or exists(select from wadup_private.regional_source_requests r where r.url=destination and r.eastern_day=d
    and (destination<>scope.origin||'/robots.txt' or r.lease=job.lease)) then
    return '{"allowed":false,"reason":"already_reserved"}'::jsonb;
  end if;
  insert into wadup_private.regional_source_requests(lease,device_id,domain,url,eastern_day)
    values(job.lease,p_device,domain_name,destination,d) returning id into request_id;
  return jsonb_build_object('allowed',true,'id',request_id);
end;
$$;
revoke all on function public.wadup_regional_source_worker(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wadup_regional_source_worker(uuid,text,jsonb) to anon;

-- The legacy source reservation also observes the same centralized caps.
do $$
declare
  definition text:=pg_get_functiondef('public.wadup_research_worker(uuid,text,jsonb)'::regprocedure);
  day_count text:='(select count(*) from wadup_private.research_worker_requests r where r.eastern_day=local_day)>=settings.daily_limit*2';
  host_count text:='(select count(*) from wadup_private.research_worker_requests r where r.domain=domain_name and r.eastern_day=local_day)>=3';
begin
  if strpos(definition,day_count)=0 or strpos(definition,host_count)=0 then
    raise exception 'Unexpected research request allocator version';
  end if;
  execute replace(replace(definition,day_count,
      '(select count(*) from wadup_private.research_worker_requests r where r.eastern_day=local_day)+(select count(*) from wadup_private.regional_source_requests r where r.eastern_day=local_day)>=settings.daily_limit*2'),
    host_count,
      '(select count(*) from wadup_private.research_worker_requests r where r.domain=domain_name and r.eastern_day=local_day)+(select count(*) from wadup_private.regional_source_requests r where r.domain=domain_name and r.eastern_day=local_day)>=3');
end
$$;

create table wadup_private.regional_provider_aliases (
  venue_key text primary key,
  identity text not null
);
alter table wadup_private.regional_provider_aliases enable row level security;
revoke all on wadup_private.regional_provider_aliases from public,anon,authenticated,service_role;
insert into wadup_private.regional_provider_aliases(venue_key,identity)
select wadup_private.regional_event_venue_key(alias,city,state), family
from (values
 ('chattanooga-signal','Chattanooga','TN',array['The Signal','The Signal - Concert Hall']),
 ('chattanooga-songbirds','Chattanooga','TN',array['Songbirds','Songbirds Guitar Museum']),
 ('chattanooga-tivoli','Chattanooga','TN',array['Tivoli Theatre','The Tivoli Theatre']),
 ('chattanooga-walker','Chattanooga','TN',array['Walker Theatre','The Walker Theatre']),
 ('atlanta-fox','Atlanta','GA',array['Fox Theatre','Fox Theatre Atlanta','Fox Theatre - Atlanta']),
 ('atlanta-tabernacle','Atlanta','GA',array['Tabernacle','The Tabernacle','Tabernacle Presented by iTHINK Financial']),
 ('atlanta-eastern','Atlanta','GA',array['The Eastern','The Eastern-GA']),
 ('atlanta-alliance','Atlanta','GA',array['Alliance Theatre','Alliance Theatre - Coca-Cola Stage'])
) v(family,city,state,aliases), lateral unnest(aliases) alias
on conflict do nothing;

create or replace function wadup_private.regional_provider_event_visible(p_name text,p_city text,p_state text) returns boolean
language sql stable security definer set search_path='' as $$
  with candidate as (select wadup_private.regional_event_venue_key(p_name,p_city,p_state) as key)
  select not exists(select from public.venues v cross join candidate c
    left join wadup_private.regional_provider_aliases a on a.venue_key=c.key
    left join wadup_private.regional_provider_aliases b
      on b.venue_key=wadup_private.regional_event_venue_key(v.name,v.city,v.state)
    where v.regional_excluded and (wadup_private.regional_event_venue_key(v.name,v.city,v.state)=c.key or a.identity=b.identity));
$$;

create function public.wadup_regional_hidden_provider_rows(p_rows jsonb) returns integer[]
language plpgsql stable security definer set search_path='' as $$
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>250 then raise invalid_parameter_value; end if;
  return (select coalesce(array_agg((row->>'index')::int),'{}'::int[])
    from jsonb_array_elements(p_rows) row where not wadup_private.regional_provider_event_visible(row->>'name',row->>'city',row->>'state'));
end;
$$;
revoke all on function public.wadup_regional_hidden_provider_rows(jsonb) from public,anon,authenticated;
grant execute on function public.wadup_regional_hidden_provider_rows(jsonb) to service_role;
