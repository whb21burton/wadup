-- DEV Admin only. Store aggregate counts, never profiles, URLs, credentials or evidence.
set local lock_timeout='2s';
create table wadup_private.profile_daily_totals (
  measured_day date primary key,
  measured_at timestamptz not null default statement_timestamp(),
  totals jsonb not null
);
alter table wadup_private.profile_daily_totals enable row level security;
revoke all on wadup_private.profile_daily_totals from public,anon,authenticated;
-- Edition of the offline distinct verified roster. A stage row alone is not a discovery.
create table wadup_private.discovery_verified_counts (
  as_of date primary key,
  verified integer not null check(verified>=0),
  awaiting_intake integer not null check(awaiting_intake between 0 and verified)
);
alter table wadup_private.discovery_verified_counts enable row level security;
revoke all on wadup_private.discovery_verified_counts from public,anon,authenticated;
create function public.wadup_admin_profile_history(p_actor uuid,p_totals jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  today date:=(statement_timestamp() at time zone 'America/New_York')::date;
  n int;
  field_key text;
  roster jsonb;
begin
  if not exists(select from public.admin_roles a join public.profiles p on p.id=a.user_id
    where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false))
  then raise exception 'Super admin required' using errcode='42501';end if;
  select to_jsonb(t) into roster from wadup_private.discovery_verified_counts t
    where as_of<=today order by as_of desc limit 1;
  if p_totals is not null then
    select count(*) into n from public.venues v where not coalesce(v.is_hidden,false)
      and not coalesce(v.regional_excluded,false) and not coalesce(v.is_private,false);
    if n=0 or jsonb_typeof(p_totals)<>'object' or (select count(*) from jsonb_object_keys(p_totals))<>10
      or (p_totals->>'total')::integer<>n or jsonb_typeof(p_totals->'mean') is distinct from 'number'
      or (p_totals->>'mean')::numeric not between 0 and 100 or length(p_totals::text)>480
    then raise exception 'Invalid summary';end if;
    foreach field_key in array array['total','address','phone','website','hours','verified','awaiting','conflicts','bound'] loop
      if jsonb_typeof(p_totals->field_key) is distinct from 'number'
        or (p_totals->>field_key)!~'^[0-9]+$' or (p_totals->>field_key)::integer>n then raise exception 'Invalid count';end if;
    end loop;
    if (p_totals->>'verified')::integer+(p_totals->>'awaiting')::integer<>n then raise exception 'Coverage mismatch';end if;
    insert into wadup_private.profile_daily_totals(measured_day,totals)
    values(today,p_totals||jsonb_build_object('roster',roster))
    on conflict(measured_day) do update set totals=excluded.totals, measured_at=excluded.measured_at
    where wadup_private.profile_daily_totals.totals is distinct from excluded.totals
      and wadup_private.profile_daily_totals.measured_at<excluded.measured_at;
  end if;
  return jsonb_build_object('roster',roster,
    'staged',(select count(*) from wadup_private.discovery_intake_rows i
      where i.withdrawn_at is null and not exists(select from public.venues v where v.id=i.venue_id)),
    'days',coalesce((select jsonb_agg(jsonb_build_object('day',measured_day,'at',measured_at)||totals order by measured_day desc)
      from wadup_private.profile_daily_totals where measured_day>=today-730),'[]'::jsonb));
end $$;
revoke all on function public.wadup_admin_profile_history(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_admin_profile_history(uuid,jsonb) to service_role;
