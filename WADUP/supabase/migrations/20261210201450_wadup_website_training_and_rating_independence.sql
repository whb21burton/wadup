create table wadup_private.website_training_feedback (
  id uuid primary key default gen_random_uuid(),
  venue_key text not null check(venue_key ~ '^[a-z][a-z0-9-]{2,60}$'),
  run_key text not null check(run_key ~ '^[a-z][a-z0-9-]{2,80}$'),
  kind text not null check(kind in ('missed','correction','lesson')),
  note text not null check(char_length(btrim(note)) between 8 and 1600),
  strategy text check(strategy in ('exact_branch','follow_location_menu','check_faq','check_embeds','check_linked_documents')),
  actor uuid not null,
  created_at timestamptz not null default now(),
  check ((kind='lesson')=(strategy is not null))
);
alter table wadup_private.website_training_feedback enable row level security;
revoke all on wadup_private.website_training_feedback from public,anon,authenticated,service_role;
create index website_training_feedback_venue_run_idx on wadup_private.website_training_feedback(venue_key,run_key,created_at desc);

create function public.wadup_website_training_feedback(
  p_actor uuid, p_venue text, p_run text, p_kind text default null,
  p_note text default null, p_strategy text default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare answer jsonb;
begin
  if not exists (
    select 1 from public.admin_roles a
    join public.profiles p on p.id=a.user_id
    join auth.users u on u.id=a.user_id
    where a.user_id=p_actor and a.role='super_admin'
      and not coalesce(p.is_suspended,false) and u.email_confirmed_at is not null
  ) then raise insufficient_privilege; end if;

  if p_kind is not null then
    insert into wadup_private.website_training_feedback(venue_key,run_key,kind,note,strategy,actor)
    values(p_venue,p_run,p_kind,btrim(p_note),p_strategy,p_actor);
  end if;

  select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) into answer from (
    select id,kind,note,strategy,created_at,venue_key,run_key
    from wadup_private.website_training_feedback
    where (venue_key=p_venue and run_key=p_run) or kind='lesson'
    order by created_at desc,id desc
    limit 250
  ) f;
  return answer;
end;
$$;
revoke all on function public.wadup_website_training_feedback(uuid,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.wadup_website_training_feedback(uuid,text,text,text,text,text) to service_role;

create or replace function public.wadup_search_map_venues(lookup text)
returns table(id uuid,name text,city text,category text,categories text[], lat double precision,lng double precision)
language sql stable security invoker set search_path='' as $$
  select v.id,v.name,v.city,v.category,v.categories,v.lat::double precision,v.lng::double precision
  from public.venues v
  cross join (select pg_catalog.lower(pg_catalog.btrim(lookup)) as q) search
  where pg_catalog.char_length(search.q) between 1 and 100
    and v.is_hidden=false and v.lat between -90 and 90 and v.lng between -180 and 180
    and (
      pg_catalog.strpos(pg_catalog.lower(v.name),search.q)>0
      or pg_catalog.strpos(pg_catalog.lower(v.city),search.q)>0
      or pg_catalog.strpos(pg_catalog.lower(v.subcategory),search.q)>0
      or exists(
        select 1 from pg_catalog.unnest(coalesce(nullif(v.categories,'{}'),array[v.category])) as c(kind)
        where pg_catalog.strpos(case c.kind
          when 'nightlife' then 'bars & nightlife' when 'restaurant' then 'restaurants'
          when 'events' then 'events' when 'sports' then 'sports' when 'outdoors' then 'outdoors'
          when 'activities' then 'activities' when 'must-see' then 'must-see' else ''
        end,search.q)>0
      )
    )
  order by (pg_catalog.strpos(pg_catalog.lower(v.name),search.q)>0) desc,
    case when v.weighted_rating_count>=5 then coalesce(v.weighted_rating,0)
      else coalesce(v.admin_rating,0) end desc,v.name,v.id
  limit 8;
$$;
