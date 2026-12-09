create table wadup_private.hot_deal_research (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  source_url text not null check (source_url ~ '^https://[A-Za-z0-9.-]+(/[^[:space:]]*)?$'),
  title text not null check (char_length(trim(title)) between 2 and 120),
  details text not null check (char_length(trim(details)) between 10 and 1500),
  regular_cents integer check (regular_cents > 0),
  offer_cents integer check (offer_cents >= 0),
  weekdays integer[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6] and array_position(weekdays,null) is null),
  start_time time,
  end_time time check (end_time is null or start_time is not null),
  verified_on date not null,
  recheck_on date generated always as (verified_on + 90) stored,
  unique (venue_id,source_url,title)
);
alter table wadup_private.hot_deal_research enable row level security;
revoke all on wadup_private.hot_deal_research from public,anon,authenticated,service_role;

create function public.wadup_hot_deal_research_queue(p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false)
    for share of a,p;
  if not found then raise exception 'Super administrator required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(d) order by d.verified_on desc,d.title,d.id)
    from (select r.*,v.name as venue_name
      from wadup_private.hot_deal_research r join public.venues v on v.id=r.venue_id
      where r.recheck_on>(statement_timestamp() at time zone 'America/New_York')::date
        and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false)
      order by r.verified_on desc,r.title,r.id limit 200) d),'[]');
end;
$$;
revoke all on function public.wadup_hot_deal_research_queue(uuid) from public,anon,authenticated;
grant execute on function public.wadup_hot_deal_research_queue(uuid) to service_role;
