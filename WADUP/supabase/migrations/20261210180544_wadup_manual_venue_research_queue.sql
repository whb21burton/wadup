create table wadup_private.venue_research_controls (
  singleton boolean primary key default true check(singleton),
  paused boolean not null default true,
  daily_limit integer not null default 12 check(daily_limit between 1 and 30)
);
insert into wadup_private.venue_research_controls default values;

create table wadup_private.venue_research_jobs (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  kind text not null check(kind in ('identity','hours','menu','cover','gallery','activity','special','event','hot_deal','freshness')),
  priority integer not null,
  status text not null default 'pending' check(status in ('pending','running','completed','failed','held')),
  due_at timestamptz not null default now(),
  lease uuid,
  leased_until timestamptz,
  attempts integer not null default 0 check(attempts>=0),
  note text,
  updated_at timestamptz not null default now(),
  unique(venue_id,kind),
  check ((lease is null)=(leased_until is null)),
  check ((status='running')=(lease is not null))
);
create index venue_research_jobs_ready on wadup_private.venue_research_jobs(priority desc,due_at,id) where status in ('pending','failed');
create table wadup_private.venue_research_attempts (
  lease uuid primary key,
  job_id uuid not null references wadup_private.venue_research_jobs(id) on delete restrict,
  requested_by uuid not null,
  started_at timestamptz not null,
  eastern_day date not null,
  ended_at timestamptz,
  outcome text check(outcome in ('completed','failed','held')),
  allowed_sources text[] not null default '{}',
  evidence jsonb not null default '[]',
  note text
);
create index venue_research_attempt_day on wadup_private.venue_research_attempts(eastern_day);
create index venue_research_attempt_job on wadup_private.venue_research_attempts(job_id,started_at desc);
alter table wadup_private.venue_research_controls enable row level security;
alter table wadup_private.venue_research_jobs enable row level security;
alter table wadup_private.venue_research_attempts enable row level security;
revoke all on wadup_private.venue_research_controls,wadup_private.venue_research_jobs,wadup_private.venue_research_attempts from public,anon,authenticated,service_role;

create function wadup_private.seed_venue_research_jobs()
returns integer language sql set search_path='' as $$
  with public_venues as (
    select v.*,l.content,c.recheck_on
    from public.venues v
    left join wadup_private.business_listings l on l.venue_id=v.id
    left join lateral(select r.recheck_on from wadup_private.venue_research_checks r
      where r.venue_id=v.id order by r.checked_on desc limit 1)c on true
    where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
  ), queued as (
    insert into wadup_private.venue_research_jobs(venue_id,kind,priority,due_at)
    select v.id,w.kind,
      (case when lower(coalesce(v.city,'')) in ('chattanooga','hixson','ooltewah','east ridge') and v.state='TN' then 40 else 0 end)
      +(case when v.category in ('restaurant','nightlife','activities') or v.categories && array['restaurant','nightlife','activities']::text[] then 25 else 0 end)
      +w.weight,
      case when w.kind='freshness' and v.recheck_on is not null then v.recheck_on::timestamp at time zone 'America/New_York' else now() end
    from public_venues v
    cross join lateral(values
      ('identity',20,nullif(btrim(v.address),'') is null or nullif(btrim(v.website),'') is null or nullif(btrim(v.phone),'') is null or nullif(btrim(v.description),'') is null),
      ('hours',16,coalesce(v.hours,'null'::jsonb) in ('null','{}','[]','""') and not exists(select 1 from public.venue_schedule h where h.venue_id=v.id and h.open_time is not null and h.close_time is not null) and not exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(v.content->'hours')='array' then v.content->'hours' else '[]'::jsonb end) a(val) where nullif(btrim(a.val),'') is not null)),
      ('menu',12,v.category in ('restaurant','nightlife') and not exists(select 1 from wadup_private.menu_dishes d where d.venue_id=v.id and d.archived_at is null)),
      ('cover',9,coalesce(nullif(btrim(v.cover_photo_url),''),nullif(btrim(v.cover_photo_mobile_url),'')) is null),
      ('gallery',6,case when jsonb_typeof(v.content->'gallery')='array' then jsonb_array_length(v.content->'gallery')=0 else true end),
      ('activity',14,v.category in ('restaurant','nightlife','activities','events') and not exists(select 1 from public.venue_schedule_items s where s.venue_id=v.id and s.is_active and s.recurrence='weekly' and (s.ends_on is null or s.ends_on>=current_date))),
      ('special',11,v.category in ('restaurant','nightlife','activities') and not exists(select 1 from public.venue_schedule_items s where s.venue_id=v.id and s.is_active and s.kind in ('happy_hour','specials','promotion') and (s.ends_on is null or s.ends_on>=current_date))),
      ('event',13,v.category in ('nightlife','activities','events') and not exists(select 1 from public.wadup_effective_venue_events e where e.venue_id=v.id and not e.canceled and e.start_time>=current_date)),
      ('hot_deal',7,v.category in ('restaurant','nightlife','activities')),
      ('freshness',10,true)
    ) w(kind,weight,needed)
    where w.needed
    on conflict(venue_id,kind) do update
      set priority=excluded.priority,
        status=case when wadup_private.venue_research_jobs.status='completed' and wadup_private.venue_research_jobs.due_at<=now() then 'pending' else wadup_private.venue_research_jobs.status end
      where wadup_private.venue_research_jobs.priority<>excluded.priority
        or (wadup_private.venue_research_jobs.status='completed' and wadup_private.venue_research_jobs.due_at<=now())
    returning 1
  ) select count(*)::integer from queued
$$;
revoke all on function wadup_private.seed_venue_research_jobs() from public,anon,authenticated,service_role;

create function public.wadup_venue_research_queue(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ctl wadup_private.venue_research_controls;
  job wadup_private.venue_research_jobs;
  active_attempt wadup_private.venue_research_attempts;
  moment timestamptz:=clock_timestamp();
  local_day date:=(moment at time zone 'America/New_York')::date;
  per_run integer;
  used integer;
  change_count integer;
  status_filter text:=p_data->>'status';
  result jsonb:='[]';
  sources text[];
  outcome_value text;
  report jsonb;
  evidence_value jsonb;
  report_note text;
  batch_uuid uuid;
  page_offset integer:=least(greatest(coalesce((p_data->>'offset')::integer,0),0),250000);
  kind_filter text:=p_data->>'kind';
begin
  if not exists(select 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=p.id
    where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false) and u.email_confirmed_at is not null)
  then raise exception 'Super admin access required' using errcode='42501'; end if;

  if p_action='status' then
    if status_filter is not null and status_filter not in ('pending','running','completed','failed','held')
      then raise exception 'Unsupported status filter' using errcode='22023'; end if;
    select * into ctl from wadup_private.venue_research_controls where singleton;
    select count(*) into used from wadup_private.venue_research_attempts a where a.eastern_day=local_day;
    return jsonb_build_object('controls',jsonb_build_object('paused',ctl.paused,'daily_limit',ctl.daily_limit,'today_used',used),
      'counts',(select coalesce(jsonb_object_agg(status,n),'{}') from
        (select j.status,count(*) n from wadup_private.venue_research_jobs j group by j.status) t),
      'jobs',(select coalesce(jsonb_agg(to_jsonb(rows)),'[]') from (
        select j.id,v.name,v.city,v.category,j.kind,j.status,j.priority,j.due_at,j.leased_until,j.attempts,j.note,
          last.evidence,last.outcome
        from wadup_private.venue_research_jobs j join public.venues v on v.id=j.venue_id
        left join lateral(select a.evidence,a.outcome from wadup_private.venue_research_attempts a
          where a.job_id=j.id and a.ended_at is not null order by a.started_at desc limit 1) last on true
        where status_filter is null or j.status=status_filter
        order by j.priority desc,j.due_at,j.id offset page_offset limit 60
      ) rows));
  end if;

  select * into ctl from wadup_private.venue_research_controls where singleton for update;
  if p_action in ('pause','resume','limit') then
    if p_action='limit' then
      per_run:=(p_data->>'daily_limit')::integer;
      if per_run is null or per_run not between 1 and 30 then raise exception 'Choose 1 to 30 tasks per day' using errcode='22023'; end if;
      update wadup_private.venue_research_controls set daily_limit=per_run where singleton;
    else
      update wadup_private.venue_research_controls set paused=(p_action='pause') where singleton;
    end if;
    return jsonb_build_object('updated',true);
  end if;

  if p_action in ('retry','claim') then
    update wadup_private.venue_research_attempts a set ended_at=moment,outcome='failed',note='Manual lease expired'
      from wadup_private.venue_research_jobs j where j.lease=a.lease and j.status='running' and j.leased_until<=moment and a.ended_at is null;
    update wadup_private.venue_research_jobs j set status='failed',lease=null,leased_until=null,
      due_at=moment+interval '7 days',note='Manual lease expired',updated_at=moment where j.status='running' and j.leased_until<=moment;
  end if;

  if p_action='retry' then
    update wadup_private.venue_research_jobs set status='pending',due_at=moment,attempts=0,note='Operator requested retry',updated_at=moment
    where id=(p_data->>'id')::uuid and status in ('failed','held');
    if not found then raise exception 'Only failed or held tasks can be retried' using errcode='22023'; end if;
    return jsonb_build_object('updated',true);
  end if;

  if p_action='refresh' then
    return jsonb_build_object('updated',wadup_private.seed_venue_research_jobs());
  end if;

  if p_action='claim' then
    if ctl.paused then raise exception 'Research queue is paused' using errcode='22023'; end if;
    select count(*) into used from wadup_private.venue_research_attempts a where a.eastern_day=local_day;
    per_run:=least(greatest(coalesce((p_data->>'size')::integer,3),1),10,greatest(ctl.daily_limit-used,0));
    for job in
      select j.* from wadup_private.venue_research_jobs j join public.venues v on v.id=j.venue_id
      where j.status in ('pending','failed') and j.attempts<3 and j.due_at<=moment
        and (kind_filter is null or j.kind=kind_filter)
        and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
      order by j.priority desc,j.due_at,j.id limit per_run for update of j skip locked
    loop
      batch_uuid:=gen_random_uuid();
      select array(select distinct s.url from (
        select website url from public.venues where id=job.venue_id
        union all select entry->>'url' from wadup_private.venue_research_checks c
          cross join lateral jsonb_array_elements(c.sources) entry
          where c.venue_id=job.venue_id and c.checked_on=(select max(checked_on) from wadup_private.venue_research_checks where venue_id=job.venue_id)
      ) s where s.url ~ '^https://[A-Za-z0-9.-]+(/[^[:space:]]*)?$' and char_length(s.url)<=500 order by s.url limit 20) into sources;
      update wadup_private.venue_research_jobs j set status='running',lease=batch_uuid,leased_until=moment+interval '90 minutes',
        attempts=j.attempts+1,note=null,updated_at=moment where j.id=job.id;
      insert into wadup_private.venue_research_attempts(lease,job_id,requested_by,started_at,eastern_day,allowed_sources)
        values(batch_uuid,job.id,p_actor,moment,local_day,sources);
      result:=result||(select jsonb_build_array(jsonb_build_object('id',job.id,'lease',batch_uuid,'venue_id',v.id,'name',v.name,
        'address',v.address,'city',v.city,'kind',job.kind,'sources',to_jsonb(sources),'expires_at',moment+interval '90 minutes'))
        from public.venues v where v.id=job.venue_id);
    end loop;
    return jsonb_build_object('version',1,'project','abershsbvasnmexgaeje','mode','manual','jobs',result);
  end if;

  if p_action='finish' then
    if p_data->>'project' is distinct from 'abershsbvasnmexgaeje' or p_data->>'mode' is distinct from 'manual'
       or jsonb_typeof(p_data->'results') is distinct from 'array' or jsonb_array_length(p_data->'results') not between 1 and 10 then
      raise exception 'Select a DEV manual run receipt' using errcode='22023';
    end if;
    change_count:=0;
    for report in select value from jsonb_array_elements(p_data->'results')
    loop
      select * into active_attempt from wadup_private.venue_research_attempts a where a.lease=(report->>'lease')::uuid for update;
      if not found or active_attempt.job_id is distinct from (report->>'id')::uuid
        then raise exception 'Receipt does not belong to a queue task' using errcode='22023'; end if;
      if active_attempt.ended_at is not null then
        if active_attempt.note='Manual lease expired' then raise exception 'Task lease expired' using errcode='22023'; end if;
        continue;
      end if;
      select * into job from wadup_private.venue_research_jobs j where j.id=active_attempt.job_id for update;
      if job.status<>'running' or job.lease is distinct from active_attempt.lease or job.leased_until<=moment then
        raise exception 'Task lease expired' using errcode='22023';
      end if;
      outcome_value:=report->>'status'; evidence_value:=coalesce(report->'evidence','[]'); report_note:=report->>'note';
      if outcome_value is null or outcome_value not in ('completed','failed','held') or jsonb_typeof(evidence_value)<>'array'
         or jsonb_array_length(evidence_value)>6 or length(evidence_value::text)>14000 or report_note is null or length(report_note)>400
         or exists(select 1 from jsonb_array_elements(evidence_value) e where (e->>'url'=any(active_attempt.allowed_sources)) is not true
           or (e->>'checkedAt') is null or (e->>'checkedAt')::timestamptz not between active_attempt.started_at-interval '5 minutes' and moment+interval '5 minutes'
           or nullif(btrim(e->>'license'),'') is null or length(e->>'license')>180 or e->>'field' is distinct from job.kind)
         or (outcome_value='completed' and (evidence_value='[]' or job.kind in ('hot_deal','cover','gallery')))
      then raise exception 'Invalid research evidence or outcome' using errcode='22023'; end if;
      update wadup_private.venue_research_attempts a set ended_at=moment,outcome=outcome_value,evidence=evidence_value,note=report_note
        where a.lease=active_attempt.lease;
      update wadup_private.venue_research_jobs j set status=outcome_value,lease=null,leased_until=null,
        due_at=moment+case when outcome_value='failed' then interval '7 days' when job.kind='event' then interval '14 days' else interval '90 days' end,
        attempts=case when outcome_value='completed' then 0 else j.attempts end,note=report_note,updated_at=moment where j.id=job.id;
      change_count:=change_count+1;
    end loop;
    return jsonb_build_object('updated',change_count);
  end if;
  raise exception 'Unsupported research action' using errcode='22023';
end;
$$;

revoke all on function public.wadup_venue_research_queue(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_venue_research_queue(uuid,text,jsonb) to service_role;
select wadup_private.seed_venue_research_jobs();
