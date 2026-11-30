-- Apply exclusively to verified WADUP-DEV. Deploy the corresponding function first.
begin;

do $$
begin
  if not exists (select 1 from cron.job
    where jobname = 'wadup-second-home-rating-refresh' and active)
    or not exists (select 1 from pg_namespace where nspname = 'wadup_private')
    or to_regprocedure('public.write_official_venue_snapshot(text,timestamptz,text,text,jsonb,boolean)') is null then
    raise exception 'Expected initialized WADUP-DEV only';
  end if;
end $$;

create extension if not exists pg_net;
create table if not exists wadup_private.dev_venue_refresh_requests (
  token uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null default clock_timestamp() + interval '2 minutes'
);
alter table wadup_private.dev_venue_refresh_requests enable row level security;
revoke all on wadup_private.dev_venue_refresh_requests from public, anon, authenticated, service_role;

create or replace function public.wadup_claim_dev_venue_refresh(request_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from wadup_private.dev_venue_refresh_requests r
    where r.token = request_token and r.expires_at > clock_timestamp();
  return found;
end;
$$;
revoke execute on function public.wadup_claim_dev_venue_refresh(uuid) from public, anon, authenticated;
grant execute on function public.wadup_claim_dev_venue_refresh(uuid) to service_role;

create or replace function wadup_private.enqueue_dev_venue_refresh()
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  request_token uuid;
  gateway_jwt text;
begin
  select decrypted_secret into gateway_jwt from vault.decrypted_secrets
    where name = 'wadup_dev_venue_gateway_anon_jwt';
  if gateway_jwt is null then
    raise exception 'WADUP-DEV anonymous gateway JWT is not configured';
  end if;
  delete from wadup_private.dev_venue_refresh_requests where expires_at <= clock_timestamp();
  insert into wadup_private.dev_venue_refresh_requests default values returning token into request_token;
  return net.http_post(
    url := 'https://abershsbvasnmexgaeje.supabase.co/functions/v1/wadup-dev-venue-refresh',
    headers := jsonb_build_object('Content-Type','application/json',
      'Authorization','Bearer ' || gateway_jwt,'x-wadup-refresh-token',request_token),
    timeout_milliseconds := 120000
  );
end;
$$;
revoke execute on function wadup_private.enqueue_dev_venue_refresh() from public, anon, authenticated, service_role;

-- Call the enqueue function once and inspect the HTTP result and venue checked_at
-- before scheduling it with cron.schedule at 15 minutes past every six hours.
commit;
