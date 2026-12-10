create table wadup_private.research_worker_control(
  singleton boolean primary key default true check(singleton),
  mode text not null default 'off' check(mode in ('off','supervised','scheduled')),
  until_at timestamptz,
  daily_limit integer not null default 12 check(daily_limit in (12,50,100,250,500)),
  publish_safe_facts boolean not null default false
);
insert into wadup_private.research_worker_control default values;

create table wadup_private.research_worker_devices(
  id uuid primary key default gen_random_uuid(),
  label text not null check(length(label) between 2 and 80),
  digest bytea not null,
  permitted_mode text not null check(permitted_mode in ('supervised','scheduled')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  heartbeat timestamptz,
  metrics jsonb not null default '{}'
);
create table wadup_private.research_worker_sources(
  venue_id uuid not null references public.venues on delete cascade,
  url text not null check(length(url)<=500 and url ~ '^https://[a-z0-9.-]+/[^[:space:]#]*$'),
  domain text generated always as (split_part(url,'/',3)) stored,
  kinds text[] not null,
  license text not null check(length(license) between 3 and 180),
  permission_note text not null check(length(permission_note) between 10 and 500),
  asset jsonb,
  dataset jsonb,
  auto_site boolean not null default false,
  primary key(venue_id,url),
  check(num_nonnulls(asset,dataset)<=1)
);
create table wadup_private.research_worker_requests(
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references wadup_private.research_worker_devices,
  lease uuid not null references wadup_private.venue_research_attempts on delete cascade,
  domain text not null,
  url text not null,
  eastern_day date not null,
  reserved_at timestamptz not null,
  outcome text check(outcome in ('checked','missing','held','failed')),
  bytes integer check(bytes between 0 and 524288)
);
create index research_worker_domain_day on wadup_private.research_worker_requests(domain,eastern_day,reserved_at);
create index research_worker_url_time on wadup_private.research_worker_requests(url,reserved_at desc);
create index research_worker_eastern_day on wadup_private.research_worker_requests(eastern_day);
create index research_worker_attempt_issuer on wadup_private.venue_research_attempts(requested_by,started_at desc);
create table wadup_private.research_worker_reviews(
  lease uuid primary key references wadup_private.venue_research_attempts on delete cascade,
  kind text not null,
  state text not null default 'pending' check(state in ('pending','reviewed','dismissed')),
  decided_at timestamptz
);
create table wadup_private.research_worker_public_facts(
  lease uuid primary key references wadup_private.venue_research_attempts on delete cascade,
  venue_id uuid not null references public.venues on delete cascade,
  field text not null check(field='website'),
  value text not null,
  source_url text not null,
  license text not null,
  applied_at timestamptz not null default now()
);
alter table wadup_private.research_worker_public_facts enable row level security;
alter table wadup_private.research_worker_control enable row level security;
alter table wadup_private.research_worker_devices enable row level security;
alter table wadup_private.research_worker_sources enable row level security;
alter table wadup_private.research_worker_requests enable row level security;
alter table wadup_private.research_worker_reviews enable row level security;
revoke all on wadup_private.research_worker_control,wadup_private.research_worker_devices,
  wadup_private.research_worker_sources,wadup_private.research_worker_requests,wadup_private.research_worker_reviews,
  wadup_private.research_worker_public_facts from public,anon,authenticated,service_role;

create function public.wadup_research_worker_admin(p_actor uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare new_id uuid; secret text; device_label text; setting integer;
begin
  if not exists(select 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=p.id where a.user_id=p_actor and a.role='super_admin'
      and not coalesce(p.is_suspended,false) and u.email_confirmed_at is not null)
    then raise exception 'Super admin access required' using errcode='42501'; end if;
  if p_action='worker_status' then
    return jsonb_build_object('control',(select to_jsonb(c)-'singleton' from wadup_private.research_worker_control c),
      'sources',(select count(*) from wadup_private.research_worker_sources),
      'pending_reviews',(select count(*) from wadup_private.research_worker_reviews where state='pending'),
      'recent_reviews',(select coalesce(jsonb_agg(x),'[]') from (
        select r.lease,r.kind,r.state,v.name,a.ended_at,a.evidence from wadup_private.research_worker_reviews r
        join wadup_private.venue_research_attempts a on a.lease=r.lease
        join wadup_private.venue_research_jobs j on j.id=a.job_id join public.venues v on v.id=j.venue_id
        where r.state='pending' order by a.ended_at desc limit 30
      )x),
      'devices',(select coalesce(jsonb_agg(x),'[]') from (
        select d.id,d.label,d.heartbeat,d.expires_at,d.revoked_at,d.permitted_mode,d.metrics,
          (select count(*) from wadup_private.venue_research_attempts a where a.requested_by=d.id and a.outcome='completed') completed,
          (select count(*) from wadup_private.venue_research_attempts a where a.requested_by=d.id and a.outcome='failed') errors,
          (select count(*) from wadup_private.research_worker_requests r where r.device_id=d.id and r.eastern_day=(now() at time zone 'America/New_York')::date) requests_today
        from wadup_private.research_worker_devices d order by d.heartbeat desc nulls last,d.label limit 20
      )x));
  end if;
  perform 1 from wadup_private.research_worker_control where singleton for update;
  if p_action='worker_stop' then
    update wadup_private.research_worker_control set mode='off',until_at=null,publish_safe_facts=false where singleton;
  elsif p_action='worker_arm_supervised' then
    update wadup_private.research_worker_control set mode='supervised',until_at=clock_timestamp()+interval '2 hours',publish_safe_facts=false where singleton;
  elsif p_action='worker_limit' then
    setting:=(p_data->>'daily_limit')::int;
    if setting is null or setting not in (12,50,100,250,500) then raise exception 'Choose a supported daily limit' using errcode='22023'; end if;
    update wadup_private.research_worker_control set daily_limit=setting where singleton;
  elsif p_action='worker_issue' then
    device_label:=btrim(p_data->>'label');
    if device_label is null or length(device_label) not between 2 and 80 then raise exception 'Enter a device label' using errcode='22023'; end if;
    secret:=rtrim(translate(encode(extensions.gen_random_bytes(32),'base64'),'+/','-_'),'=');
    insert into wadup_private.research_worker_devices(label,digest,permitted_mode,expires_at)
      values(device_label,sha256(convert_to(secret,'UTF8')),'supervised',now()+interval '24 hours') returning id into new_id;
    return jsonb_build_object('workerId',new_id,'token',secret);
  elsif p_action='worker_revoke' then
    update wadup_private.research_worker_devices set revoked_at=now() where id=(p_data->>'id')::uuid and revoked_at is null;
  elsif p_action='worker_review' then
    if p_data->>'state' not in ('reviewed','dismissed') or p_data->>'state' is null then
      raise exception 'Choose a review disposition' using errcode='22023'; end if;
    update wadup_private.research_worker_reviews set state=p_data->>'state',decided_at=now()
      where lease=(p_data->>'lease')::uuid and state='pending';
  else raise exception 'Unknown worker administration action' using errcode='22023';
  end if;
  return jsonb_build_object('updated',true);
end $$;
revoke all on function public.wadup_research_worker_admin(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_research_worker_admin(uuid,text,jsonb) to service_role;

create function public.wadup_research_worker(p_device uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  token text:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb->>'x-wadup-worker-token';
  device wadup_private.research_worker_devices;
  settings wadup_private.research_worker_control;
  attempt wadup_private.venue_research_attempts;
  job wadup_private.venue_research_jobs;
  source wadup_private.research_worker_sources;
  moment timestamptz:=clock_timestamp();
  local_day date:=(moment at time zone 'America/New_York')::date;
  allotted integer; used integer; open_count integer; changed integer:=0;
  lease_id uuid; request_id uuid; domain_name text; destination text; robots boolean;
  report jsonb; proof jsonb; item jsonb; outcome_value text; note_value text; value_site text;
  packet jsonb;
begin
  if token is null or token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Worker authorization required' using errcode='42501'; end if;
  -- Always hold locks in this order so emergency stop and budget changes take effect atomically.
  select * into settings from wadup_private.research_worker_control where singleton for update;
  select d.* into device from wadup_private.research_worker_devices d where d.id=p_device
    and d.digest=sha256(convert_to(token,'UTF8')) and d.revoked_at is null and d.expires_at>moment for update;
  if not found then raise exception 'Worker authorization required' using errcode='42501'; end if;
  update wadup_private.research_worker_devices set heartbeat=moment where id=p_device;
  if p_action='heartbeat' then
    if jsonb_typeof(p_data->'metrics')='object' and length((p_data->'metrics')::text)<2000 then
      update wadup_private.research_worker_devices set metrics=p_data->'metrics' where id=p_device;
    end if;
    return jsonb_build_object('enabled',settings.mode=device.permitted_mode and settings.until_at>moment,
      'mode',settings.mode,'daily_limit',settings.daily_limit);
  end if;
  if settings.mode<>device.permitted_mode or settings.until_at is null or settings.until_at<=moment then
    return jsonb_build_object('stopped',true);
  end if;

  if p_action='claim' then
    -- Share the manual allocator lock and Eastern-day ledger.
    perform 1 from wadup_private.venue_research_controls where singleton for update;
    perform wadup_private.seed_venue_research_jobs();
    update wadup_private.venue_research_attempts a set ended_at=moment,outcome='failed',note='Worker lease expired'
      from wadup_private.venue_research_jobs j join wadup_private.research_worker_devices d on true
      where a.requested_by=d.id and a.lease=j.lease and j.status='running' and j.leased_until<=moment and a.ended_at is null;
    update wadup_private.venue_research_jobs j set status='failed',lease=null,leased_until=null,
      due_at=moment+interval '1 hour',note='Worker lease expired',updated_at=moment
      where j.status='running' and j.leased_until<=moment and exists(
        select 1 from wadup_private.venue_research_attempts a join wadup_private.research_worker_devices d on d.id=a.requested_by
        where a.lease=j.lease);
    select count(*) into open_count from wadup_private.venue_research_jobs j join wadup_private.venue_research_attempts a on a.lease=j.lease
      where j.status='running' and a.requested_by=p_device and a.ended_at is null;
    if open_count=0 then
      select count(*) into used from wadup_private.venue_research_attempts where eastern_day=local_day;
      allotted:=least(greatest(coalesce((p_data->>'size')::int,10),1),10,greatest(settings.daily_limit-used,0));
      for job in
        select j.* from wadup_private.venue_research_jobs j join public.venues v on v.id=j.venue_id
        where j.status in ('pending','failed') and j.attempts<3 and j.due_at<=moment
          and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
          and exists(select 1 from wadup_private.research_worker_sources s where s.venue_id=v.id and j.kind=any(s.kinds))
        order by j.priority desc,j.venue_id,j.kind,j.id limit allotted for update of j skip locked
      loop
        lease_id:=gen_random_uuid();
        update wadup_private.venue_research_jobs set status='running',lease=lease_id,leased_until=moment+interval '30 minutes',
          attempts=attempts+1,note=null,updated_at=moment where id=job.id;
        insert into wadup_private.venue_research_attempts(lease,job_id,requested_by,started_at,eastern_day,allowed_sources)
          select lease_id,job.id,p_device,moment,local_day,array(
            select s.url from wadup_private.research_worker_sources s where s.venue_id=job.venue_id and job.kind=any(s.kinds) order by s.url limit 12);
      end loop;
    end if;
    select coalesce(jsonb_agg(x),'[]') into packet from (
      select j.id,j.lease,j.venue_id,j.kind,j.leased_until as expires_at,v.name,v.city,v.address,a.allowed_sources as sources,
        (select coalesce(jsonb_agg(jsonb_build_object('venueId',s.venue_id,'url',s.url,'kinds',s.kinds,'license',s.license,
           'permissionNote',s.permission_note,'asset',s.asset,'dataset',s.dataset)),'[]')
          from wadup_private.research_worker_sources s where s.venue_id=v.id and s.url=any(a.allowed_sources)
            and j.kind=any(s.kinds)) rules
      from wadup_private.venue_research_attempts a join wadup_private.venue_research_jobs j on j.lease=a.lease
      join public.venues v on v.id=j.venue_id
      where a.requested_by=p_device and a.ended_at is null and j.status='running' and j.leased_until>moment
      order by j.priority desc,j.venue_id,j.kind,j.id
    )x;
    return jsonb_build_object('version',1,'project','abershsbvasnmexgaeje','mode','manual','jobs',packet);
  end if;

  if p_action='request_result' then
    outcome_value:=p_data->>'outcome';
    if outcome_value is null or outcome_value not in ('checked','missing','held','failed') then
      raise exception 'Invalid request outcome' using errcode='22023'; end if;
    update wadup_private.research_worker_requests set outcome=outcome_value,bytes=greatest(0,least(524288,coalesce((p_data->>'bytes')::int,0)))
      where id=(p_data->>'id')::uuid and device_id=p_device and outcome is null;
    return jsonb_build_object('updated',found);
  end if;

  if p_action='permit' then
    lease_id:=(p_data->>'lease')::uuid;
    destination:=p_data->>'url';
    robots:=coalesce((p_data->>'robots')::boolean,false);
    if destination is null or length(destination)>500 then return jsonb_build_object('allowed',false,'reason','policy'); end if;
    select a.* into attempt from wadup_private.venue_research_attempts a join wadup_private.venue_research_jobs j on j.lease=a.lease
      where a.lease=lease_id and a.requested_by=p_device and a.ended_at is null and j.leased_until>moment;
    if not found then return jsonb_build_object('allowed',false,'reason','lease'); end if;
    select s.* into source from wadup_private.research_worker_sources s join wadup_private.venue_research_jobs j on j.venue_id=s.venue_id
      join public.venues v on v.id=j.venue_id and not coalesce(v.is_private,false) and not coalesce(v.is_hidden,false)
      where j.id=attempt.job_id and j.kind=any(s.kinds) and s.url=any(attempt.allowed_sources)
        and s.asset is null and s.dataset is null
        and ((not robots and s.url=destination) or (robots and destination='https://'||s.domain||'/robots.txt')) limit 1;
    if not found then return jsonb_build_object('allowed',false,'reason','policy'); end if;
    domain_name:=source.domain;
    if (select count(*) from wadup_private.research_worker_requests r where r.eastern_day=local_day)>=settings.daily_limit*2
      or (select count(*) from wadup_private.research_worker_requests r where r.domain=domain_name and r.eastern_day=local_day)>=3
      then return jsonb_build_object('allowed',false,'reason','budget'); end if;
    if exists(select 1 from wadup_private.research_worker_requests r where r.domain=domain_name and r.reserved_at>moment-interval '750 milliseconds')
      then return jsonb_build_object('allowed',false,'reason','spacing'); end if;
    if exists(select 1 from wadup_private.research_worker_requests r where r.url=destination and r.reserved_at>moment-
      case when r.outcome is null then interval '15 minutes' when r.outcome='checked' and not robots then interval '7 days'
        when r.outcome in ('failed','held') then interval '30 days' else interval '1 second' end)
      then return jsonb_build_object('allowed',false,'reason','cooldown'); end if;
    insert into wadup_private.research_worker_requests(device_id,lease,domain,url,eastern_day,reserved_at)
      values(p_device,lease_id,domain_name,destination,local_day,moment) returning id into request_id;
    return jsonb_build_object('allowed',true,'id',request_id);
  end if;

  if p_action='finish' then
    if jsonb_typeof(p_data->'results') is distinct from 'array' or jsonb_array_length(p_data->'results') not between 1 and 10 then
      raise exception 'Invalid worker receipt' using errcode='22023'; end if;
    for report in select value from jsonb_array_elements(p_data->'results')
    loop
      select * into attempt from wadup_private.venue_research_attempts a where a.lease=(report->>'lease')::uuid
        and a.requested_by=p_device and a.job_id=(report->>'id')::uuid for update;
      if not found then raise exception 'Receipt is outside worker scope' using errcode='42501'; end if;
      if attempt.ended_at is not null then continue; end if;
      select * into job from wadup_private.venue_research_jobs j where j.id=attempt.job_id and j.lease=attempt.lease
        and j.status='running' and j.leased_until>moment for update;
      if not found then return jsonb_build_object('expired',true,'updated',changed); end if;
      proof:=coalesce(report->'evidence','[]');outcome_value:=report->>'status';note_value:=report->>'note';
      if outcome_value is null or outcome_value not in ('completed','failed','held') or note_value is null or length(note_value)>400
        or jsonb_typeof(proof)<>'array' or jsonb_array_length(proof)>6 or length(proof::text)>14000
        or (outcome_value='completed' and proof='[]')
      then raise exception 'Invalid worker outcome' using errcode='22023'; end if;
      if job.kind in ('hot_deal','activity','special','cover','gallery') then outcome_value:='held'; end if;
      for item in select value from jsonb_array_elements(proof)
      loop
        select * into source from wadup_private.research_worker_sources s where s.venue_id=job.venue_id
          and s.url=item->>'url' and s.url=any(attempt.allowed_sources) and job.kind=any(s.kinds)
          and s.license=item->>'license';
        if not found or item->>'field' is distinct from job.kind
          or coalesce((item->>'checkedAt')::timestamptz between attempt.started_at-interval '5 minutes' and moment+interval '5 minutes',false) is not true
          or jsonb_typeof(item->'facts') is distinct from 'array'
          or (source.asset is null and source.dataset is null and not exists(select 1 from wadup_private.research_worker_requests r
            where r.device_id=p_device and r.url=source.url and r.outcome='checked' and r.reserved_at>=moment-interval '1 day'))
        then raise exception 'Evidence source or time is outside worker scope' using errcode='22023'; end if;
        -- Only a previously reviewed exact official website can fill a blank field.
        if settings.mode='scheduled' and settings.publish_safe_facts and job.kind='identity' and source.auto_site
          and exists(select 1 from jsonb_array_elements(item->'facts') f where f->>'field'='website' and f->>'value'=source.url)
        then
          update public.venues v set website=source.url where v.id=job.venue_id and v.website is null and v.owner_id is null
            and not coalesce(v.is_claimed,false) and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
            and not exists(select 1 from wadup_private.business_listing_history h where h.venue_id=v.id)
            and not exists(select 1 from wadup_private.business_claims c where c.venue_id=v.id and c.status='verified')
          returning v.website into value_site;
          if found then
            insert into wadup_private.research_worker_public_facts(lease,venue_id,field,value,source_url,license)
              values(attempt.lease,job.venue_id,'website',value_site,source.url,source.license);
          end if;
        end if;
      end loop;
      update wadup_private.venue_research_attempts set ended_at=moment,outcome=outcome_value,evidence=proof,note=note_value
        where lease=attempt.lease;
      update wadup_private.venue_research_jobs set status=outcome_value,lease=null,leased_until=null,
        due_at=moment+case when outcome_value='failed' then interval '7 days' when job.kind='event' then interval '14 days' else interval '90 days' end,
        attempts=case when outcome_value='completed' then 0 else job.attempts end,note=note_value,updated_at=moment where id=job.id;
      if exists(select 1 from jsonb_array_elements(proof) e where jsonb_array_length(e->'facts')>0) then
        insert into wadup_private.research_worker_reviews(lease,kind) values(attempt.lease,job.kind) on conflict do nothing;
      end if;
      changed:=changed+1;
    end loop;
    return jsonb_build_object('updated',changed);
  end if;
  raise exception 'Unsupported worker action' using errcode='22023';
end $$;
revoke all on function public.wadup_research_worker(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_research_worker(uuid,text,jsonb) to anon;

insert into wadup_private.research_worker_sources(venue_id,url,kinds,license,permission_note,asset,dataset)
select s.venue_id,s.url,s.kinds,s.license,s.permission_note,s.asset,s.dataset
from jsonb_to_recordset('[{"venue_id":"3c8a426e-f903-47b5-94b0-34ad58ebaac1","url":"https://www.cdmfun.org/contact","kinds":["identity","hours","freshness","menu","activity","special","event","hot_deal"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"3c8a426e-f903-47b5-94b0-34ad58ebaac1","url":"https://www.cdmfun.org/events/sensory-night","kinds":["event","activity"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"3ffe74d9-5a70-4b58-992c-35816417f6d4","url":"https://www.huntermuseum.org/contact","kinds":["identity","hours","freshness","menu","activity","special","event","hot_deal"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"b7f10972-b07a-4265-84f4-46733dec58a2","url":"https://www.oddstorybrewing.co/central-taproom","kinds":["identity","hours","menu","activity","special","hot_deal","freshness","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"b7f10972-b07a-4265-84f4-46733dec58a2","url":"https://www.oddstorybrewing.co/central-events","kinds":["event","activity"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"2be552af-0069-4676-9eb1-5be9951775b1","url":"https://budssportsbar.com/contact/","kinds":["identity","hours","freshness","menu","activity","special","event","hot_deal"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"2be552af-0069-4676-9eb1-5be9951775b1","url":"https://budssportsbar.com/menus-2/happy-hour/","kinds":["menu","special","hot_deal","identity","hours","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"173955a2-5bae-474b-aba1-0375e708bae7","url":"https://www.urbanstack.com/contact","kinds":["identity","hours","menu","freshness","activity","special","event","hot_deal"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"c5e3f10f-1476-4798-94d4-e6113151e6b2","url":"https://www.rosecombbar.com/","kinds":["identity","hours","menu","special","hot_deal","freshness","activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"3c8a426e-f903-47b5-94b0-34ad58ebaac1","url":"https://commons.wikimedia.org/wiki/File:Creative_Discovery_Museum.jpg","kinds":["cover","gallery"],"license":"CC0 1.0","permission_note":"Verified Commons file metadata; private proposal only. No download is performed by the worker.","asset":{"author":"Acdixon","captured":"2015-10-09","use":"historic exterior only pending post-renovation comparison","licenseUrl":"https://creativecommons.org/publicdomain/zero/1.0/"},"dataset":null},
{"venue_id":"3ffe74d9-5a70-4b58-992c-35816417f6d4","url":"https://commons.wikimedia.org/wiki/File:Hunter_Museum_of_American_Art,_Chattanooga.jpg","kinds":["cover","gallery"],"license":"CC BY-SA 4.0","permission_note":"Verified Commons file metadata; private proposal only. No download is performed by the worker.","asset":{"author":"JJonahJackalope","captured":"2022-02-06","use":"exterior gallery when per-asset credit and share-alike handling are available","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/"},"dataset":null},
{"venue_id":"3c8a426e-f903-47b5-94b0-34ad58ebaac1","url":"https://docs.overturemaps.org/guides/places/","kinds":["identity","freshness"],"license":"CDLA Permissive 2.0","permission_note":"Read-only provenance from the prior approved pilot. This pinned release is historical evidence; verify current status independently.","asset":null,"dataset":{"release":"2026-11-18.0","id":"1142b911-3ba3-4df3-b0b4-db514a64379e","licenseUrl":"https://cdla.dev/permissive-2-0/","fields":["name","address","coordinates"]}},
{"venue_id":"b80d495d-9fc2-430a-acc3-6d1d7baf3b7c","url":"https://alleiarestaurant.com/contact/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"a86ec6d7-81ac-405b-bdd4-218fc8f3cc79","url":"https://basecampcha.com/menu","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"a86ec6d7-81ac-405b-bdd4-218fc8f3cc79","url":"https://basecampcha.com/order","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"d3365fca-595c-4c95-a1e1-c6da725e1bc1","url":"https://bluemooseburgersandwings.com/locations/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"f3f6d990-15f7-4a92-bff5-4c4387a4ef8d","url":"https://brewhausbar.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"f3f6d990-15f7-4a92-bff5-4c4387a4ef8d","url":"https://brewhausbar.com/drinks/","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"802dad26-0eca-4c1b-ab30-abe33810d619","url":"https://champyschicken.com/locations/lee-hwy","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"802dad26-0eca-4c1b-ab30-abe33810d619","url":"https://champyschicken.com/contact/mlk","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"dbacadc2-8bef-4d65-9995-7f44d824338b","url":"https://champyschicken.com/contact/mlk","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"dbacadc2-8bef-4d65-9995-7f44d824338b","url":"https://champyschicken.com/locations/lee-hwy","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"86e674b3-a506-40e9-a6f3-5c31ae48f21d","url":"https://www.feedtableandtavern.com/contact-us","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"86e674b3-a506-40e9-a6f3-5c31ae48f21d","url":"https://www.feedtableandtavern.com/about-feed","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"d7cfb0ec-e0de-465c-b7c1-59bd7a4fdcf7","url":"https://www.mainstreetmeatschatt.com/downtown-restaurants-chattanooga-tn","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"32edd5ff-1ba1-4cf9-b5eb-d5f1f883e699","url":"https://publichousechattanooga.com/places-to-eat-in-chattanooga","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"173955a2-5bae-474b-aba1-0375e708bae7","url":"https://www.urbanstack.com/faq","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"ce4751ef-00c3-4d10-9350-7716fc6f6018","url":"https://backstagechattanooga.com/contact/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"ce4751ef-00c3-4d10-9350-7716fc6f6018","url":"https://backstagechattanooga.com/menu/","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"b310c0a2-d4d9-4e5f-ba32-57d030c58ff0","url":"https://www.chattabrew.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"b310c0a2-d4d9-4e5f-ba32-57d030c58ff0","url":"https://www.chattabrew.com/links","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"37df27f7-4af6-4071-bf50-3bea4e5f9316","url":"https://www.reagansretrobar.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"37df27f7-4af6-4071-bf50-3bea4e5f9316","url":"https://www.reagansretrobar.com/about","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"2512e906-f3c4-4ca2-a058-7765cc137b57","url":"https://www.thesouthsidesocial.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"4af32847-12a3-47aa-a8ac-c0d55a81a03e","url":"https://www.tailgatebeer.com/chattanooga","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"dd0bb7f6-2bd9-4a6a-b29d-cd715c219718","url":"https://www.boneyardbar.com/contact","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"dd0bb7f6-2bd9-4a6a-b29d-cd715c219718","url":"https://www.boneyardbar.com/calender","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"0602885c-2dee-4ff7-afbc-d9a9012e4ce4","url":"https://thewoodshoplisteningroom.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"0602885c-2dee-4ff7-afbc-d9a9012e4ce4","url":"https://thewoodshoplisteningroom.com/about","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"90b331cc-a2cf-47c9-8d74-11a3522951f3","url":"https://www.unknowncallerbar.com/home","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"d05894ff-96ec-4267-b440-5ed9523750ab","url":"https://whiskeycowgirltn.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"d05894ff-96ec-4267-b440-5ed9523750ab","url":"https://whiskeycowgirltn.com/shows-and-events/","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"79e5c3f9-153e-4df0-a354-fc6fa06fad24","url":"https://breakoutgames.com/chattanooga","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"606dd687-b750-4ac3-951f-f514585d30ce","url":"https://www.chattanoogapinballmuseum.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"582647d4-5598-4832-a833-77768f92561a","url":"https://www.hamiltonskate.com/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"582647d4-5598-4832-a833-77768f92561a","url":"https://www.hamiltonskate.com/session-times-themes","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"d7785084-37b2-45be-9b2d-11821acec34f","url":"https://www.highpointclimbing.com/locations/riverside","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"d7785084-37b2-45be-9b2d-11821acec34f","url":"https://www.highpointclimbing.com/locations/riverside/rates","kinds":["identity","hours","menu","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"3ffe74d9-5a70-4b58-992c-35816417f6d4","url":"https://www.huntermuseum.org/","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"4c28a76a-c4df-4c8e-af28-84fff5a40d23","url":"https://www.sparetimeentertainment.com/hixson/","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"521c60bc-08a5-4743-bb49-2b0932b202c0","url":"https://www.chattzoo.org/visit","kinds":["identity","hours","menu","activity","special","event","hot_deal","freshness"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null},
{"venue_id":"521c60bc-08a5-4743-bb49-2b0932b202c0","url":"https://chattzoo.org/visit/memberships","kinds":["activity","event"],"license":"Official public factual evidence; no content copyright license assumed","permission_note":"Branch-specific URL checked in the existing DEV private research tracker. Consult robots and access terms; retain only factual leads for private review.","asset":null,"dataset":null}]'::jsonb)
  as s(venue_id uuid,url text,kinds text[],license text,permission_note text,asset jsonb,dataset jsonb)
join public.venues v on v.id=s.venue_id and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
on conflict(venue_id,url) do nothing;
