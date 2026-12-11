-- Paste before the final COMMIT in the DEV pilot draft and replace that COMMIT with ROLLBACK.

create temp table regional_packet_claims(eastern_day date,device_id uuid) on commit drop;
create temp table regional_source_requests(eastern_day date,device_id uuid) on commit drop;
create trigger pilot_test_claim before insert on pg_temp.regional_packet_claims
for each row execute function wadup_private.enforce_supervised_pilot_claim_cap();
create trigger pilot_test_request before insert on pg_temp.regional_source_requests
for each row execute function wadup_private.enforce_supervised_pilot_reservation();

do $$
declare
  owner_device uuid:=gen_random_uuid();
  other_device uuid:=gen_random_uuid();
begin
  insert into wadup_private.research_worker_devices(id,label,digest,permitted_mode,expires_at)
    values(owner_device,'Rolled-back pilot control fixture',sha256(convert_to(owner_device::text,'UTF8')),'supervised',clock_timestamp()+interval '1 hour');
  update wadup_private.research_worker_control set pilot_start_day='2026-12-12',pilot_worker_id=owner_device,
    mode='supervised',until_at=clock_timestamp()+interval '15 minutes',daily_limit=100,public_http_daily_limit=200 where singleton;
  if not wadup_private.supervised_pilot_claim_allowed('2026-12-12','2026-12-18',499)
    or wadup_private.supervised_pilot_claim_allowed('2026-12-12','2026-12-18',500)
    or wadup_private.supervised_pilot_claim_allowed('2026-12-12','2026-12-19',0)
  then raise exception 'Aggregate or date predicate failed'; end if;
  insert into pg_temp.regional_packet_claims values ('2026-12-12',owner_device);
  insert into pg_temp.regional_source_requests values ('2026-12-12',owner_device);
  begin
    insert into pg_temp.regional_packet_claims values ('2026-12-12',other_device);
    raise exception 'Second worker claim accepted';
  exception when check_violation then null; end;
  begin
    insert into pg_temp.regional_source_requests values ('2026-12-12',other_device);
    raise exception 'Second worker website reservation accepted';
  exception when check_violation then null; end;
  begin
    insert into pg_temp.regional_source_requests values ('2026-12-19',owner_device);
    raise exception 'Day eight website reservation accepted';
  exception when check_violation then null; end;
  update wadup_private.research_worker_control set mode='off',until_at=null where singleton;
  begin
    insert into pg_temp.regional_packet_claims values ('2026-12-12',owner_device);
    raise exception 'Claim continued after OFF';
  exception when check_violation then null; end;
  begin
    insert into pg_temp.regional_source_requests values ('2026-12-12',owner_device);
    raise exception 'Website reservation continued after OFF';
  exception when check_violation then null; end;
end $$;
select (select count(*) from pg_temp.regional_packet_claims) fixture_claims,
       (select count(*) from pg_temp.regional_source_requests) fixture_reservations,
       true as cap_and_stop_rejection_checks;
