create table wadup_private.regional_areas (
  territory_id text not null references wadup_private.regional_territories(id),
  id text not null,
  name text not null,
  kind text not null check(kind in ('urban','rural')),
  primary key(territory_id,id)
);
insert into wadup_private.regional_areas values
('chattanooga','chattanooga','Chattanooga','urban'),('chattanooga','cleveland','Cleveland','urban'),
('chattanooga','benton','Benton','rural'),('chattanooga','charleston','Charleston','rural'),
('chattanooga','dayton','Dayton','rural'),('chattanooga','dunlap','Dunlap','rural'),
('chattanooga','jasper','Jasper','rural'),('chattanooga','soddy-daisy','Soddy-Daisy','rural');

create table wadup_private.regional_packets (
  id bigint generated always as identity primary key,
  territory_id text not null,
  area_id text not null,
  subject text not null check(char_length(subject) between 3 and 120),
  source_url text not null check(char_length(source_url)<=500 and source_url ~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]*$'),
  cycle date not null default ((now() at time zone 'America/New_York')::date),
  inputs jsonb not null check(jsonb_typeof(inputs)='object' and octet_length(inputs::text)<=110000),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key(territory_id,area_id) references wadup_private.regional_areas(territory_id,id),
  unique(territory_id,area_id,subject,source_url,cycle)
);
create table wadup_private.regional_packet_steps (
  packet_id bigint not null references wadup_private.regional_packets(id),
  role text not null check(role in ('venue_discovery','categorization','website_research','schedule_and_deals','maintenance','local_events')),
  state text not null default 'pending' check(state in ('pending','running','completed','held','failed')),
  queued_at timestamptz not null default now(),
  due_at timestamptz not null default now(),
  device_id uuid references wadup_private.research_worker_devices(id),
  lease uuid unique,
  lease_until timestamptz,
  attempts smallint not null default 0 check(attempts between 0 and 3),
  result jsonb check(result is null or (jsonb_typeof(result)='object' and octet_length(result::text)<=32000)),
  finished_at timestamptz,
  primary key(packet_id,role),
  check ((state='running')=(lease is not null and lease_until is not null)),
  check ((state in ('completed','held','failed'))=(finished_at is not null))
);
create index regional_packet_steps_due_idx on wadup_private.regional_packet_steps(due_at,packet_id) where state='pending';
create index regional_packet_steps_running_idx on wadup_private.regional_packet_steps(lease_until) where state='running';
create table wadup_private.regional_packet_claims (
  lease uuid primary key,
  eastern_day date not null,
  device_id uuid not null references wadup_private.research_worker_devices(id)
);
create index regional_packet_claims_day_idx on wadup_private.regional_packet_claims(eastern_day);
create table wadup_private.regional_packet_receipts (
  lease uuid primary key,
  packet_id bigint not null,
  role text not null,
  device_id uuid not null references wadup_private.research_worker_devices(id),
  received_at timestamptz not null default now(),
  foreign key(packet_id,role) references wadup_private.regional_packet_steps(packet_id,role)
);
create table wadup_private.regional_coverage_observations (
  packet_id bigint not null,
  role text not null,
  observed_at timestamptz not null default now(),
  primary key(packet_id,role),
  foreign key(packet_id,role) references wadup_private.regional_packet_steps(packet_id,role)
);
create table wadup_private.regional_category_requests (
  packet_id bigint primary key references wadup_private.regional_packets(id),
  category text,
  subcategory text,
  state text not null default 'pending' check(state in ('pending','approved','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz
);

alter table wadup_private.regional_areas enable row level security;
alter table wadup_private.regional_packets enable row level security;
alter table wadup_private.regional_packet_steps enable row level security;
alter table wadup_private.regional_packet_claims enable row level security;
alter table wadup_private.regional_packet_receipts enable row level security;
alter table wadup_private.regional_coverage_observations enable row level security;
alter table wadup_private.regional_category_requests enable row level security;
revoke all on wadup_private.regional_areas,wadup_private.regional_packets,wadup_private.regional_packet_steps,
  wadup_private.regional_packet_claims,wadup_private.regional_packet_receipts,wadup_private.regional_coverage_observations,
  wadup_private.regional_category_requests from public,anon,authenticated,service_role;

create function public.wadup_regional_operations(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  packet bigint;
  initial_role text:=p_data->>'role';
  area text:=p_data->>'area';
begin
  if not exists(select from public.admin_roles a join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=a.user_id where a.user_id=p_actor and a.role='super_admin'
    and u.email_confirmed_at is not null and not coalesce(p.is_suspended,false)) then
    raise insufficient_privilege;
  end if;
  if p_action='enqueue' then
    -- Only the Chattanooga supervised pilot accepts evidence.
    if initial_role is null or not exists(select from wadup_private.regional_agents a
         where a.territory_id='chattanooga' and a.role=initial_role)
      or jsonb_typeof(p_data->'inputs'->initial_role) is distinct from 'object' then
      raise invalid_parameter_value using message='Include reviewed evidence for the starting role.';
    end if;
    insert into wadup_private.regional_packets(territory_id,area_id,subject,source_url,inputs,created_by)
    values('chattanooga',area,btrim(p_data->>'subject'),p_data->>'sourceUrl',p_data->'inputs',p_actor)
    on conflict do nothing
    returning id into packet;
    if packet is not null then
      insert into wadup_private.regional_packet_steps(packet_id,role) values(packet,initial_role);
    end if;
  elsif p_action='category_decide' then
    if (p_data->>'decision') is null or (p_data->>'decision') not in ('approved','rejected') then raise invalid_parameter_value; end if;
    update wadup_private.regional_category_requests set state=p_data->>'decision',reviewed_by=p_actor,reviewed_at=now()
      where packet_id=(p_data->>'packet')::bigint and state='pending';
    if not found then raise no_data_found; end if;
  elsif p_action<>'status' then
    raise invalid_parameter_value;
  end if;
  return jsonb_build_object(
    'packet',packet,
    'queue',(select coalesce(jsonb_object_agg(state,total),'{}'::jsonb) from
      (select s.state,count(*) total from wadup_private.regional_packet_steps s group by s.state) counts),
    'areas',(select coalesce(jsonb_agg(to_jsonb(area_row) order by area_row.kind desc,area_row.name),'[]'::jsonb) from
      (select a.id,a.name,a.kind,count(distinct p.id) filter(where c.packet_id is not null) reviewed,
        max(c.observed_at) last_reviewed
       from wadup_private.regional_areas a left join wadup_private.regional_packets p
         on p.territory_id=a.territory_id and p.area_id=a.id left join wadup_private.regional_coverage_observations c on c.packet_id=p.id
       where a.territory_id='chattanooga' group by a.id,a.name,a.kind) area_row),
    'categoryRequests',(select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) from
      (select packet_id,category,subcategory,state from wadup_private.regional_category_requests order by packet_id desc limit 50) r),
    'recent',(select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) from
      (select p.id,p.subject,p.area_id,s.role,s.state,s.result->>'reason' reason
       from wadup_private.regional_packet_steps s join wadup_private.regional_packets p on p.id=s.packet_id
       order by s.queued_at desc,s.packet_id desc limit 40) s));
end;
$$;
revoke all on function public.wadup_regional_operations(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wadup_regional_operations(uuid,text,jsonb) to service_role;

create function public.wadup_regional_worker(p_device uuid,p_action text,p_data jsonb default '{}')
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
        case when jsonb_typeof(packet.inputs->regional_role)='object' then null else moment end,
        case when jsonb_typeof(packet.inputs->regional_role)='object' then null else '{"reason":"handoff_evidence_needed"}'::jsonb end)
      on conflict do nothing;
    end loop;
  end if;
  return jsonb_build_object('recorded',true,'state',final_state);
end;
$$;
revoke all on function public.wadup_regional_worker(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wadup_regional_worker(uuid,text,jsonb) to anon;


alter table public.venues add column regional_excluded boolean not null default false;

create table wadup_private.regional_venue_policies (
  venue_id uuid primary key references public.venues(id) on delete cascade,
  chain_id text references wadup_private.regional_chains(id),
  override text check(override in ('allow','exclude')),
  restore_hidden boolean,
  applied boolean not null default false,
  check(chain_id is not null or override is not null)
);
create index regional_venue_policy_chain_idx on wadup_private.regional_venue_policies(chain_id,venue_id);
alter table wadup_private.regional_venue_policies enable row level security;
revoke all on wadup_private.regional_venue_policies from public,anon,authenticated,service_role;

create function wadup_private.protect_regional_visibility() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.regional_excluded:=exists(select from wadup_private.regional_venue_policies p
    where p.venue_id=new.id and p.applied);
  if new.regional_excluded then new.is_hidden:=true; end if;
  return new;
end;
$$;
revoke all on function wadup_private.protect_regional_visibility() from public,anon,authenticated,service_role;
create trigger regional_venue_visibility_guard before insert or update on public.venues
for each row execute function wadup_private.protect_regional_visibility();

create function wadup_private.remember_independent_venue_hide() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- UPDATE OF sees an explicit independent hide even when the venue was
  -- already hidden by the regional decision. Ignore unrelated field writes.
  if new.is_hidden and old.regional_excluded then
    update wadup_private.regional_venue_policies set restore_hidden=true where venue_id=old.id and applied;
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.remember_independent_venue_hide() from public,anon,authenticated,service_role;
create trigger regional_venue_independent_hide before update of is_hidden on public.venues
for each row execute function wadup_private.remember_independent_venue_hide();

create policy regional_exclusion_visibility on public.venues as restrictive for select to anon,authenticated
using (not regional_excluded);

create function wadup_private.reconcile_regional_visibility(p_venue uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
  previous boolean;
  active boolean;
  original boolean;
  decision text;
begin
  select v.is_hidden into strict original from public.venues v where v.id=p_venue for update;
  select p.restore_hidden,p.applied,coalesce(p.override,wadup_private.regional_chain_decision(c.kind,c.worldwide_locations,c.decision))
    into previous,active,decision
  from wadup_private.regional_venue_policies p left join wadup_private.regional_chains c on c.id=p.chain_id
  where p.venue_id=p_venue for update of p;
  if decision='exclude' and not active then
    update wadup_private.regional_venue_policies set restore_hidden=original,applied=true where venue_id=p_venue;
    update public.venues set regional_excluded=true where id=p_venue;
  elsif decision is distinct from 'exclude' and active then
    update wadup_private.regional_venue_policies set restore_hidden=null,applied=false where venue_id=p_venue;
    update public.venues set is_hidden=previous where id=p_venue;
  end if;
end;
$$;
revoke all on function wadup_private.reconcile_regional_visibility(uuid) from public,anon,authenticated,service_role;

create function wadup_private.reconcile_regional_chain() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  listing uuid;
begin
  for listing in select p.venue_id from wadup_private.regional_venue_policies p where p.chain_id=new.id order by p.venue_id loop
    perform wadup_private.reconcile_regional_visibility(listing);
  end loop;
  return new;
end;
$$;
revoke all on function wadup_private.reconcile_regional_chain() from public,anon,authenticated,service_role;
create trigger regional_chain_visibility after update of decision,kind,worldwide_locations on wadup_private.regional_chains
for each row execute function wadup_private.reconcile_regional_chain();

create function public.wadup_regional_visibility(p_actor uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  listing uuid;
  chain text;
  choice text;
begin
  if not exists(select from public.admin_roles a join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=a.user_id where a.user_id=p_actor and a.role='super_admin'
    and u.email_confirmed_at is not null and not coalesce(p.is_suspended,false)) then
    raise insufficient_privilege;
  end if;
  if p_action='set' then
    listing:=(p_data->>'venue')::uuid;
    chain:=nullif(p_data->>'chain','');
    choice:=nullif(p_data->>'override','default');
    if choice is not null and choice not in ('allow','exclude') then raise invalid_parameter_value; end if;
    if chain is not null and not exists(select from wadup_private.regional_chains where id=chain for share) then
      raise no_data_found;
    end if;
    perform 1 from public.venues v where v.id=listing for update;
    if not found then raise no_data_found; end if;
    if chain is null and choice is null then
      update wadup_private.regional_venue_policies set override='allow' where venue_id=listing;
      perform wadup_private.reconcile_regional_visibility(listing);
      delete from wadup_private.regional_venue_policies where venue_id=listing;
    else
      insert into wadup_private.regional_venue_policies(venue_id,chain_id,override) values(listing,chain,choice)
      on conflict(venue_id) do update set chain_id=excluded.chain_id,override=excluded.override;
      perform wadup_private.reconcile_regional_visibility(listing);
    end if;
  elsif p_action<>'status' then
    raise invalid_parameter_value;
  end if;
  return jsonb_build_object('venues',(select coalesce(jsonb_agg(to_jsonb(v)),'[]'::jsonb) from
    (select v.id,v.name,v.regional_excluded,p.chain_id,p.override from wadup_private.regional_venue_policies p
     join public.venues v on v.id=p.venue_id order by v.name,v.id limit 100) v));
end;
$$;
revoke all on function public.wadup_regional_visibility(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wadup_regional_visibility(uuid,text,jsonb) to service_role;
