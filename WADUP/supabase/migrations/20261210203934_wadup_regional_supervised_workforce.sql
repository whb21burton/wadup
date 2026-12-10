create table wadup_private.regional_territories (
  id text primary key check(id ~ '^[a-z][a-z0-9-]{2,60}$'),
  name text not null check(char_length(name) between 3 and 120),
  longitude numrange not null check(not isempty(longitude) and not lower_inf(longitude)
    and not upper_inf(longitude) and lower_inc(longitude) and not upper_inc(longitude)
    and lower(longitude)>=-180 and upper(longitude)<=180),
  latitude numrange not null check(not isempty(latitude) and not lower_inf(latitude)
    and not upper_inf(latitude) and lower_inc(latitude) and not upper_inc(latitude)
    and lower(latitude)>=-90 and upper(latitude)<=90),
  paused boolean not null default true,
  created_at timestamptz not null default now(),
  exclude using gist (longitude with &&, latitude with &&)
);

create table wadup_private.regional_agents (
  territory_id text not null references wadup_private.regional_territories(id),
  role text not null check(role in ('venue_discovery','categorization','website_research','schedule_and_deals','maintenance','local_events')),
  interval_days smallint check(interval_days in (1,7)),
  paused boolean not null default true,
  last_success_at timestamptz,
  next_due_at timestamptz,
  primary key(territory_id,role),
  check ((role='maintenance' and interval_days is not distinct from 7)
    or (role='local_events' and interval_days is not distinct from 1)
    or (role not in ('maintenance','local_events') and interval_days is null)),
  check ((interval_days is null)=(next_due_at is null))
);

create table wadup_private.regional_jobs (
  id bigint generated always as identity primary key,
  territory_id text not null,
  role text not null,
  scheduled_for date not null,
  state text not null default 'pending' check(state in ('pending','running','completed','failed')),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  lease uuid,
  lease_until timestamptz,
  attempts smallint not null default 0 check(attempts between 0 and 3),
  result jsonb check(result is null or (jsonb_typeof(result)='object' and length(result::text)<=12000)),
  foreign key(territory_id,role) references wadup_private.regional_agents(territory_id,role),
  unique(territory_id,role,scheduled_for),
  check ((state in ('pending','running'))=(completed_at is null)),
  check ((state='running')=(lease is not null and lease_until is not null))
);
create index regional_jobs_status_idx on wadup_private.regional_jobs(territory_id,state,scheduled_for,id);

create table wadup_private.regional_chains (
  id text primary key,
  name text not null,
  kind text not null check(kind in ('major_fast_food','regional_sit_down','other')),
  worldwide_locations integer check(worldwide_locations>0),
  decision text check(decision in ('allow','exclude')),
  source_url text check(source_url is null or source_url ~ '^https://[^[:space:]]+$'),
  popularity smallint not null default 0,
  check(worldwide_locations is null or source_url is not null)
);

alter table wadup_private.regional_territories enable row level security;
alter table wadup_private.regional_agents enable row level security;
alter table wadup_private.regional_jobs enable row level security;
alter table wadup_private.regional_chains enable row level security;
revoke all on wadup_private.regional_territories,wadup_private.regional_agents,wadup_private.regional_jobs,wadup_private.regional_chains from public,anon,authenticated,service_role;

create function wadup_private.seed_regional_agents() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into wadup_private.regional_agents(territory_id,role,interval_days,next_due_at)
  values(new.id,'venue_discovery',null,null),(new.id,'categorization',null,null),
    (new.id,'website_research',null,null),(new.id,'schedule_and_deals',null,null),
    (new.id,'maintenance',7,now()), (new.id,'local_events',1,now());
  return new;
end;
$$;
revoke all on function wadup_private.seed_regional_agents() from public,anon,authenticated,service_role;
create trigger regional_territory_agents after insert on wadup_private.regional_territories
for each row execute function wadup_private.seed_regional_agents();

insert into wadup_private.regional_territories(id,name,longitude,latitude)
values('chattanooga','Chattanooga and Cleveland',numrange(-86,-84.35,'[)'),numrange(34.55,35.60,'[)'));

insert into wadup_private.regional_chains(id,name,kind,decision,popularity) values
('mcdonalds','McDonald’s','major_fast_food','exclude',100),
('burger-king','Burger King','major_fast_food','exclude',90),
('wendys','Wendy’s','major_fast_food','exclude',80),
('taco-bell','Taco Bell','major_fast_food','exclude',70),
('texas-roadhouse','Texas Roadhouse','other','allow',50),
('j-alexanders','J. Alexander’s','other','allow',40),
('aubreys','Aubrey’s','regional_sit_down','allow',30);

create function wadup_private.regional_chain_decision(p_kind text,p_count integer,p_decision text) returns text
language sql immutable set search_path='' as $$
  select coalesce(p_decision,case
    when p_kind='major_fast_food' then 'exclude'
    when p_kind='regional_sit_down' and p_count between 1 and 50 then 'allow'
    else 'review' end);
$$;
revoke all on function wadup_private.regional_chain_decision(text,integer,text) from public,anon,authenticated,service_role;

create function public.wadup_regional_command(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  zone wadup_private.regional_territories;
  assignment wadup_private.regional_agents;
  eastern_date date := (now() at time zone 'America/New_York')::date;
  action_role text := p_data->>'role';
  territory_key text := coalesce(p_data->>'territory','chattanooga');
  changed integer := 0;
  claimed jsonb;
  finished_role text;
begin
  if not exists (select from public.admin_roles a join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=a.user_id where a.user_id=p_actor and a.role='super_admin'
    and u.email_confirmed_at is not null and not coalesce(p.is_suspended,false)) then
    raise insufficient_privilege;
  end if;

  if p_action='territory_pause' then
    if jsonb_typeof(p_data->'paused') is distinct from 'boolean' then raise invalid_parameter_value; end if;
    update wadup_private.regional_territories set paused=(p_data->>'paused')::boolean where id=territory_key;
    if not found then raise no_data_found; end if;
  elsif p_action='agent_pause' then
    if jsonb_typeof(p_data->'paused') is distinct from 'boolean' then raise invalid_parameter_value; end if;
    update wadup_private.regional_agents set paused=(p_data->>'paused')::boolean
    where territory_id=territory_key and role=action_role;
    if not found then raise no_data_found; end if;
  elsif p_action in ('plan_agent','plan_due') then
    select * into strict zone from wadup_private.regional_territories where id=territory_key for update;
    if zone.paused then raise invalid_parameter_value using message='Resume territory planning first.'; end if;
    if p_action='plan_agent' then
      select * into strict assignment from wadup_private.regional_agents
        where territory_id=zone.id and role=action_role for update;
      if assignment.paused then raise invalid_parameter_value using message='Resume agent planning first.'; end if;
      insert into wadup_private.regional_jobs(territory_id,role,scheduled_for,requested_by)
      values(zone.id,assignment.role,eastern_date,p_actor) on conflict do nothing;
      get diagnostics changed=row_count;
    else
      with due as (
        select r.territory_id,r.role from wadup_private.regional_agents r
        where r.territory_id=zone.id and not r.paused and r.next_due_at<=now()
          and not exists(select from wadup_private.regional_jobs j
            where j.territory_id=r.territory_id and j.role=r.role and j.state in ('pending','running'))
        order by r.next_due_at,r.role
        for update of r
      )
      insert into wadup_private.regional_jobs(territory_id,role,scheduled_for,requested_by)
      select territory_id,role,eastern_date,p_actor from due on conflict do nothing;
      get diagnostics changed=row_count;
    end if;
  elsif p_action='chain_decide' then
    if coalesce(p_data->>'decision','') not in ('allow','exclude','default') then raise invalid_parameter_value; end if;
    update wadup_private.regional_chains set decision=nullif(p_data->>'decision','default') where id=p_data->>'chain';
    if not found then raise no_data_found; end if;
  elsif p_action='claim_supervised' then
    select * into strict zone from wadup_private.regional_territories where id=territory_key for update;
    if zone.paused then raise invalid_parameter_value using message='Resume territory planning first.'; end if;

    -- A restart leaves the lease in place until its fixed deadline. An expired
    -- lease is reclaimable up to three attempts. The prior token becomes invalid.
    update wadup_private.regional_jobs set state='failed', completed_at=now(), lease=null, lease_until=null,
      result=jsonb_build_object('reason','lease_attempts_exhausted')
    where territory_id=zone.id and state='running' and lease_until<=now() and attempts>=3;

    if not exists(select from wadup_private.regional_jobs where territory_id=zone.id and state='running' and lease_until>now()) then
      with next_job as (
        select j.id from wadup_private.regional_jobs j join wadup_private.regional_agents a using (territory_id,role)
        where j.territory_id=zone.id and not a.paused
          and (j.state='pending' or (j.state='running' and j.lease_until<=now() and j.attempts<3))
        order by j.scheduled_for,j.id for update of j skip locked limit 1
      ), updated as (
        update wadup_private.regional_jobs j set state='running',lease=gen_random_uuid(),
          lease_until=now()+interval '30 minutes',attempts=j.attempts+1
        from next_job n where j.id=n.id
        returning j.id,j.territory_id,j.role,j.lease,j.lease_until
      ) select to_jsonb(updated) into claimed from updated;
    end if;
  elsif p_action='finish_supervised' then
    if jsonb_typeof(p_data->'ok') is distinct from 'boolean'
      or jsonb_typeof(p_data->'result') is distinct from 'object'
      or length((p_data->'result')::text)>12000 then raise invalid_parameter_value; end if;
    select * into strict zone from wadup_private.regional_territories where id=territory_key for update;
    update wadup_private.regional_jobs j
    set state=case when (p_data->>'ok')::boolean then 'completed' else 'failed' end,
      completed_at=now(), result=p_data->'result',lease=null,lease_until=null
    where j.territory_id=zone.id and j.id=(p_data->>'job')::bigint and j.state='running'
      and j.lease=(p_data->>'lease')::uuid and j.lease_until>now()
    returning j.role into finished_role;
    if not found then raise invalid_parameter_value using message='This supervised lease is unavailable or expired.'; end if;
    if (p_data->>'ok')::boolean then
      update wadup_private.regional_agents a set last_success_at=now(),
        next_due_at=case when a.interval_days is not null then now()+make_interval(days=>a.interval_days) end
      where a.territory_id=zone.id and a.role=finished_role;
    end if;
  elsif p_action<>'status' then
    raise invalid_parameter_value;
  end if;

  select * into strict zone from wadup_private.regional_territories where id=territory_key;
  return jsonb_build_object(
    'territory',to_jsonb(zone) || jsonb_build_object('west',lower(zone.longitude),'east',upper(zone.longitude),
      'south',lower(zone.latitude),'north',upper(zone.latitude)),
    'agentAssignments',(select jsonb_agg(to_jsonb(a) order by a.role) from wadup_private.regional_agents a where territory_id=zone.id),
    'jobs',coalesce((select jsonb_agg(to_jsonb(j)) from
      (select id,role,state,scheduled_for,requested_at,completed_at from wadup_private.regional_jobs
       where territory_id=zone.id order by id desc limit 30) j),'[]'::jsonb),
    'jobCounts',coalesce((select jsonb_object_agg(state,n) from (select state,count(*) n from wadup_private.regional_jobs
       where territory_id=zone.id group by state) counts),'{}'::jsonb),
    'chains',(select jsonb_agg(to_jsonb(c)||jsonb_build_object('status',wadup_private.regional_chain_decision(c.kind,c.worldwide_locations,c.decision))
         order by c.popularity desc,c.name) from wadup_private.regional_chains c),
    'inventoryCoverage',(select count(*) from public.venues v where not coalesce(v.is_hidden,false)
      and v.lng>=lower(zone.longitude) and v.lng<upper(zone.longitude)
      and v.lat>=lower(zone.latitude) and v.lat<upper(zone.latitude)),
    'approvedLessons',(select count(*) from wadup_private.website_training_feedback where kind='lesson'),
    'createdJobs',changed,'claimed',claimed,
    'executionEnabled',false,'paidBudgetCents',0
  );
end;
$$;
revoke all on function public.wadup_regional_command(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wadup_regional_command(uuid,text,jsonb) to service_role;
