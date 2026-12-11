-- APPROVAL DRAFT. Execute only against WADUP-DEV (abershsbvasnmexgaeje).
-- Outside supabase/migrations so normal deployments cannot apply it.
-- This changes the constraint and installs a dormant 500-claim guard.
-- It does not set 100/200 or arm a worker.
begin;

do $$
begin
  if not exists(select 1 from wadup_private.research_worker_control where singleton and mode='off'
    and daily_limit=12 and public_http_daily_limit=24 and public_http_domain_limit=3 and not publish_safe_facts)
    or not exists(select 1 from wadup_private.regional_source_scopes where id='dunlap-chamber-directory') then
    raise exception 'Expected paused DEV preflight state';
  end if;
end $$;

alter table wadup_private.research_worker_control
  add column pilot_start_day date,
  add column pilot_worker_id uuid references wadup_private.research_worker_devices(id),
  drop constraint research_worker_control_public_http_daily_limit_check,
  add constraint research_worker_control_public_http_daily_limit_check
    check (public_http_daily_limit between 0 and 200
      and (public_http_daily_limit<=24 or pilot_start_day is not null)),
  add constraint research_worker_control_supervised_pilot_check
    check ((pilot_start_day is null) = (pilot_worker_id is null)
      and (pilot_start_day is null or (daily_limit<=100 and mode in ('off','supervised') and not publish_safe_facts
        and (mode='off' or (until_at is not null and until_at<=(pilot_start_day+7)::timestamp at time zone 'America/New_York')))));

create function wadup_private.supervised_pilot_claim_allowed(start_day date, claim_day date, used bigint)
returns boolean language sql immutable strict set search_path='' as $$
  select claim_day>=start_day and claim_day<start_day+7 and used<500
$$;

create function wadup_private.enforce_supervised_pilot_claim_cap()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  start_day date;
  tally bigint;
  active_device uuid;
  worker_mode text;
  lease_stop timestamptz;
begin
  select pilot_start_day,pilot_worker_id,mode,until_at into start_day,active_device,worker_mode,lease_stop
  from wadup_private.research_worker_control where singleton;
  if start_day is null then
    return new;
  end if;

  if tg_table_name <> 'regional_packet_claims' then
    raise exception 'Legacy worker claims are paused during the supervised pilot' using errcode='23514';
  end if;
  if worker_mode<>'supervised' or lease_stop is null or lease_stop<=clock_timestamp() then
    raise exception 'Supervised pilot is stopped' using errcode='23514';
  end if;
  if new.device_id is distinct from active_device then
    raise exception 'Only the designated pilot worker can claim' using errcode='23514';
  end if;

  -- Serialize this aggregate across the existing legacy and regional ledgers.
  -- Use a separate transaction lock to avoid reversing either allocator's row lock order.
  perform pg_advisory_xact_lock(912611,500);
  select
    (select count(*) from wadup_private.venue_research_attempts a where a.eastern_day>=start_day and a.eastern_day<start_day+7)
    +(select count(*) from wadup_private.regional_packet_claims c where c.eastern_day>=start_day and c.eastern_day<start_day+7)
  into tally;

  if not wadup_private.supervised_pilot_claim_allowed(start_day,new.eastern_day,tally) then
    raise exception 'Supervised pilot claim window or 500-claim limit reached' using errcode='23514';
  end if;
  return new;
end $$;

revoke all on function wadup_private.supervised_pilot_claim_allowed(date,date,bigint),wadup_private.enforce_supervised_pilot_claim_cap() from public,anon,authenticated,service_role;

create trigger enforce_supervised_pilot_claim_cap before insert on wadup_private.venue_research_attempts
for each row execute function wadup_private.enforce_supervised_pilot_claim_cap();
create trigger enforce_supervised_pilot_claim_cap before insert on wadup_private.regional_packet_claims
for each row execute function wadup_private.enforce_supervised_pilot_claim_cap();

create function wadup_private.enforce_supervised_pilot_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  settings wadup_private.research_worker_control;
begin
  select * into settings from wadup_private.research_worker_control where singleton for update;
  if settings.pilot_start_day is null then return new; end if;
  if tg_table_name<>'regional_source_requests' or new.device_id is distinct from settings.pilot_worker_id
    or settings.mode<>'supervised' or settings.until_at is null or settings.until_at<=clock_timestamp()
    or new.eastern_day<settings.pilot_start_day or new.eastern_day>=settings.pilot_start_day+7
  then raise exception 'Supervised pilot reservation is stopped or unassigned' using errcode='23514'; end if;
  return new;
end $$;
revoke all on function wadup_private.enforce_supervised_pilot_reservation() from public,anon,authenticated,service_role;
create trigger enforce_supervised_pilot_reservation before insert on wadup_private.regional_source_requests
for each row execute function wadup_private.enforce_supervised_pilot_reservation();
create trigger enforce_supervised_pilot_reservation before insert on wadup_private.research_worker_requests
for each row execute function wadup_private.enforce_supervised_pilot_reservation();

commit;
