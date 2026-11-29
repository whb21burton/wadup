begin;

create table public.food_specialties (
  id text primary key,
  label text not null unique
);
insert into public.food_specialties values
  ('burgers','Burgers'),('pizza','Pizza'),('steak','Steak'),('tacos','Tacos'),('sushi','Sushi'),
  ('bbq','BBQ'),('seafood','Seafood'),('breakfast','Breakfast'),('ramen','Ramen'),('wings','Wings');

create table public.venue_food_specialties (
  venue_id uuid not null references public.venues(id) on delete cascade,
  specialty text not null references public.food_specialties(id),
  primary key (venue_id,specialty)
);
insert into public.venue_food_specialties
  select distinct v.id,s.id from public.venues v
  cross join lateral unnest(coalesce(nullif(v.subcategories,'{}'),array[v.subcategory])) a(label)
  join public.food_specialties s on s.id = lower(btrim(a.label));

create table public.rating_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  venue_id uuid not null references public.venues(id) on delete cascade,
  kind text not null check (kind in ('restaurant','bar')),
  specialty text not null default '' check (kind = 'restaurant' or specialty = ''),
  rating_day date not null,
  score numeric not null check (score between 1 and 10),
  content text check (char_length(content) <= 4000),
  created_at timestamptz not null default statement_timestamp(),
  imported boolean not null default false,
  unique (user_id,venue_id,kind,specialty,rating_day)
);
create index rating_visits_member_day on public.rating_visits(user_id,rating_day,kind,venue_id);
create index rating_visits_venue on public.rating_visits(venue_id,created_at desc);

alter table public.food_specialties enable row level security;
alter table public.venue_food_specialties enable row level security;
alter table public.rating_visits enable row level security;
revoke all on public.food_specialties, public.venue_food_specialties, public.rating_visits from public,anon,authenticated;
grant select on public.food_specialties, public.venue_food_specialties, public.rating_visits to anon,authenticated;
grant all on public.food_specialties, public.venue_food_specialties, public.rating_visits to service_role;
create policy food_specialties_read on public.food_specialties for select using (true);
create policy venue_food_specialties_read on public.venue_food_specialties for select using (
  exists(select from public.venues v where v.id = venue_id and not coalesce(v.is_hidden,false))
);
create policy rating_visits_read on public.rating_visits for select using (
  user_id = (select auth.uid()) or exists(select from public.venues v where v.id = venue_id and not coalesce(v.is_hidden,false))
);
create function public.wadup_profile_visit_count(member uuid) returns integer
language sql stable security invoker set search_path='' as $$
  select count(distinct (venue_id,kind,rating_day))::integer from public.rating_visits where user_id=member and not imported;
$$;
revoke execute on function public.wadup_profile_visit_count(uuid) from public,anon,authenticated;
grant execute on function public.wadup_profile_visit_count(uuid) to anon,authenticated;
revoke insert,update,delete on public.reviews from anon,authenticated;
revoke update (overall_rating,subcategory_ratings,user_id,venue_id) on public.reviews from anon,authenticated;

alter table public.venues add column restaurant_weighted_rating numeric, add column restaurant_rater_count integer,
  add column bar_weighted_rating numeric, add column bar_rater_count integer, add column food_rater_counts jsonb;

-- Preserve the original review rows and import their existing scores. Imported
-- rows carry no contribution credit for photo-based qualification.
insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content,created_at,imported)
select r.user_id,r.venue_id,case when 'restaurant'=any(c.categories) then 'restaurant' else 'bar' end,
  '',(r.created_at at time zone 'America/New_York')::date,r.overall_rating,left(r.content,4000),r.created_at,true
from public.reviews r join public.venues v on v.id = r.venue_id
cross join lateral (select coalesce(nullif(v.categories,'{}'),array[v.category]) as categories) c
where r.created_at is not null and r.overall_rating between 1 and 10 and
  c.categories && array['restaurant','nightlife','bars']
on conflict do nothing;

insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,created_at,imported)
select r.user_id,r.venue_id,'restaurant',s.specialty,(r.created_at at time zone 'America/New_York')::date,
  (a.value #>> '{}')::numeric,r.created_at,true
from public.reviews r
cross join lateral jsonb_each(case when jsonb_typeof(r.subcategory_ratings)='object' then r.subcategory_ratings else '{}'::jsonb end) a
join public.venue_food_specialties s on s.venue_id = r.venue_id and s.specialty = lower(btrim(a.key))
where r.created_at is not null and
  case when jsonb_typeof(a.value)='number' then (a.value #>> '{}')::numeric between 1 and 10 else false end
on conflict do nothing;

create function wadup_private.rating_vote_weight(member uuid,specialty text,venue_lat double precision,venue_lng double precision)
returns integer language sql stable set search_path = '' as $$
  select wadup_private.local_weight(member,venue_lat,venue_lng);
$$;

create function wadup_private.refresh_visit_ratings(target uuid) returns jsonb
language sql volatile set search_path = '' as $$
  with personal as (
    select r.user_id,r.kind,r.specialty,avg(r.score) as score
    from public.rating_visits r where r.venue_id=target and
      (r.specialty='' or exists(select from public.venue_food_specialties s where s.venue_id=target and s.specialty=r.specialty))
    group by r.user_id,r.kind,r.specialty
  ), weighted as (
    select p.*,wadup_private.rating_vote_weight(p.user_id,p.specialty,v.lat,v.lng) as weight
    from personal p cross join public.venues v where v.id=target
  ), community as (
    select kind,specialty,round(sum(score*weight)/sum(weight),1) as score,count(*)::integer as raters
    from weighted group by kind,specialty
  ), summary as (
    select max(score) filter(where kind='restaurant' and specialty='') as restaurant_score,
      max(raters) filter(where kind='restaurant' and specialty='') as restaurant_count,
      max(score) filter(where kind='bar' and specialty='') as bar_score,
      max(raters) filter(where kind='bar' and specialty='') as bar_count,
      coalesce(jsonb_object_agg(f.label,c.score) filter(where f.id is not null),'{}'::jsonb) as food_scores,
      coalesce(jsonb_object_agg(f.label,c.raters) filter(where f.id is not null),'{}'::jsonb) as food_counts
    from community c left join public.food_specialties f on f.id=c.specialty
  ), changed as (
    update public.venues v set
      restaurant_weighted_rating = s.restaurant_score,restaurant_rater_count = coalesce(s.restaurant_count,0),
      bar_weighted_rating = s.bar_score,bar_rater_count = coalesce(s.bar_count,0),
      weighted_rating = coalesce(s.restaurant_score,s.bar_score,0),
      weighted_rating_count = coalesce(s.restaurant_count,s.bar_count,0),
      subcategory_weighted_ratings = s.food_scores,food_rater_counts = s.food_counts
    from summary s where v.id=target
    returning v.weighted_rating,v.weighted_rating_count,v.restaurant_weighted_rating,v.restaurant_rater_count,
      v.bar_weighted_rating,v.bar_rater_count,v.subcategory_weighted_ratings,v.food_rater_counts
  )
  select to_jsonb(changed) from changed;
$$;

create function public.wadup_submit_visit_rating(member uuid,target uuid,visit_kind text,
  overall numeric,foods jsonb,review_content text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare day_today date := (statement_timestamp() at time zone 'America/New_York')::date;
declare v public.venues;
declare cats text[];
declare item record;
declare result jsonb;
begin
  -- Lock all writes for a member's rating day before counting distinct venues.
  perform pg_advisory_xact_lock(hashtextextended('wadup-rating-day:'||member::text||day_today::text,0));
  select * into v from public.venues where id=target and not coalesce(is_hidden,false) for update;
  if v.id is null then raise exception 'Venue not found' using errcode='P0002'; end if;
  if not exists (select from public.profiles where id=member and not coalesce(is_suspended,false)) then
    raise exception 'Account cannot submit ratings' using errcode='42501';
  end if;
  cats := coalesce(nullif(v.categories,'{}'),array[v.category]);
  if visit_kind is null or not coalesce((
    (visit_kind='restaurant' and 'restaurant'=any(cats)) or
    (visit_kind='bar' and cats && array['bars','nightlife'])
  ),false) then raise exception 'This rating type is not available at the venue' using errcode='22023'; end if;
  if (overall is not null and overall not between 1 and 10)
    or jsonb_typeof(foods) is distinct from 'object'
    or (overall is null and foods='{}')
    or (visit_kind='bar' and foods<>'{}')
    or char_length(review_content)>4000 then
    raise exception 'Choose a valid overall or food rating' using errcode='22023';
  end if;
  for item in select key,value from jsonb_each(foods) loop
    if not exists(select from public.venue_food_specialties s where s.venue_id=target and s.specialty=item.key)
      or jsonb_typeof(item.value)<>'number' or (item.value #>> '{}')::numeric not between 1 and 10 then
      raise exception 'This food rating is not available at the venue' using errcode='22023';
    end if;
  end loop;
  if not exists(select from public.rating_visits r where r.user_id=member and r.rating_day=day_today and r.kind=visit_kind and r.venue_id=target)
    and (select count(distinct venue_id) from public.rating_visits r where r.user_id=member and r.rating_day=day_today and r.kind=visit_kind)>=3 then
    raise exception 'Daily limit reached for this venue category' using errcode='22023';
  end if;

  if overall is not null then
    insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content)
      values(member,target,visit_kind,'',day_today,overall,review_content)
      on conflict(user_id,venue_id,kind,specialty,rating_day) do update set score=excluded.score,content=excluded.content;
  end if;
  insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content)
    select member,target,visit_kind,a.key,day_today,(a.value #>> '{}')::numeric,review_content from jsonb_each(foods) a
    on conflict(user_id,venue_id,kind,specialty,rating_day) do update set score=excluded.score,content=excluded.content;
  select wadup_private.refresh_visit_ratings(target) into result;
  return result;
end;
$$;

create function public.wadup_replace_food_specialties(target uuid,foods text[]) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.venues v where v.id=target and
    'restaurant'=any(coalesce(nullif(v.categories,'{}'),array[v.category])) for update) then
    raise exception 'Choose a restaurant venue' using errcode='22023';
  end if;
  if foods is null or exists(select from unnest(foods) name left join public.food_specialties f on f.id=name where f.id is null) then
    raise exception 'Choose standardized food specialties' using errcode='22023';
  end if;
  delete from public.venue_food_specialties s where s.venue_id=target and not (s.specialty=any(foods));
  insert into public.venue_food_specialties(venue_id,specialty)
    select target,name from unnest(foods) name on conflict do nothing;
  perform wadup_private.refresh_visit_ratings(target);
end;
$$;

do $$
declare target uuid;
begin
  for target in select distinct venue_id from public.rating_visits order by venue_id loop
    perform wadup_private.refresh_visit_ratings(target);
  end loop;
end;
$$;

revoke execute on function wadup_private.refresh_visit_ratings(uuid) from public,anon,authenticated;
revoke execute on function wadup_private.rating_vote_weight(uuid,text,double precision,double precision) from public,anon,authenticated;
revoke execute on function public.wadup_submit_visit_rating(uuid,uuid,text,numeric,jsonb,text) from public,anon,authenticated;
grant execute on function public.wadup_submit_visit_rating(uuid,uuid,text,numeric,jsonb,text) to service_role;
revoke execute on function public.wadup_replace_food_specialties(uuid,text[]) from public,anon,authenticated;
grant execute on function public.wadup_replace_food_specialties(uuid,text[]) to service_role;

commit;
