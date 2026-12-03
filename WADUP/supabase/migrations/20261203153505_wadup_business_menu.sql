begin;

create function wadup_private.menu_name(value text) returns text
language sql immutable strict set search_path='' as $$
  select btrim(regexp_replace(lower(value),'[^[:alnum:]]+',' ','g'))
$$;

revoke all on function wadup_private.menu_name(text) from public,anon,authenticated,service_role;

create table wadup_private.menu_dishes (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  specialty text not null references public.food_specialties(id),
  name text not null check (char_length(trim(name)) between 1 and 120),
  normalized_name text generated always as (wadup_private.menu_name(name)) stored check (normalized_name<>''),
  description text not null default '' check (char_length(description)<=1000),
  price_cents integer check (price_cents between 0 and 1000000),
  photo_path text,
  archived_at timestamptz,
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  unique(venue_id,specialty,normalized_name)
);

create table wadup_private.menu_suggestions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  specialty text not null references public.food_specialties(id),
  name text not null check (char_length(trim(name)) between 1 and 120),
  normalized_name text generated always as (wadup_private.menu_name(name)) stored check (normalized_name<>''),
  status text not null default 'pending' check (status in ('pending','matched','dismissed')),
  dish_id uuid references wadup_private.menu_dishes(id),
  created_at timestamptz not null default now(),
  unique(venue_id,specialty,normalized_name)
);

create table wadup_private.menu_dish_reviews (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.rating_visits(id) on delete cascade,
  dish_id uuid references wadup_private.menu_dishes(id),
  suggestion_id uuid references wadup_private.menu_suggestions(id),
  source_key text not null,
  score numeric not null check (score between 1 and 10),
  content text check (char_length(content)<=4000),
  photo_path text,
  created_at timestamptz not null default now(),
  unique(visit_id,source_key)
);
create index menu_dish_rating_lookup on wadup_private.menu_dish_reviews(dish_id,visit_id) where dish_id is not null;
create index menu_suggestion_rating_lookup on wadup_private.menu_dish_reviews(suggestion_id) where suggestion_id is not null;

create table wadup_private.menu_ranking_policy (
  singleton boolean primary key default true check (singleton),
  minimum_unique_raters integer check (minimum_unique_raters between 2 and 10000)
);
insert into wadup_private.menu_ranking_policy default values;

alter table wadup_private.menu_dishes enable row level security;
alter table wadup_private.menu_suggestions enable row level security;
alter table wadup_private.menu_dish_reviews enable row level security;
alter table wadup_private.menu_ranking_policy enable row level security;
revoke all on wadup_private.menu_dishes,wadup_private.menu_suggestions,wadup_private.menu_dish_reviews,
  wadup_private.menu_ranking_policy from public,anon,authenticated,service_role;

alter table public.rating_visits add column direct_food_score numeric check (direct_food_score between 1 and 10);
alter table wadup_private.food_photo_claims
  add column dish_review_id uuid references wadup_private.menu_dish_reviews(id) on delete set null,
  add check (num_nonnulls(visit_id,dish_review_id)<=1);
create unique index active_food_photo_by_dish_review on wadup_private.food_photo_claims(dish_review_id)
  where invalidated_at is null and dish_review_id is not null;

create function wadup_private.menu_category_average(visit uuid, direct_score numeric) returns numeric
language sql stable set search_path='' as $$
  select avg(contribution.score) from (
    select avg(r.score) as score from wadup_private.menu_dish_reviews r
    where r.visit_id=visit group by coalesce(r.dish_id::text,r.source_key)
    union all select direct_score where direct_score is not null
  ) contribution
$$;
revoke all on function wadup_private.menu_category_average(uuid,numeric) from public,anon,authenticated,service_role;

-- Use the original visit admission checks and one category row per venue/day.
create function wadup_private.write_visit_rating(member uuid,target uuid,visit_kind text,
  overall numeric,foods jsonb,review_content text,direct_entry boolean) returns jsonb
language plpgsql set search_path='' as $$
declare day_today date := (statement_timestamp() at time zone 'America/New_York')::date;
declare v public.venues;
declare cats text[];
declare item record;
declare current_visit public.rating_visits;
begin
  perform pg_advisory_xact_lock(hashtextextended('wadup-rating-day:'||member::text||day_today::text,0));
  select * into v from public.venues where id=target and not coalesce(is_hidden,false) for update;
  if v.id is null then raise exception 'Venue not found' using errcode='P0002'; end if;
  if not exists (select from public.profiles where id=member and not coalesce(is_suspended,false)) then
    raise exception 'Account cannot submit ratings' using errcode='42501';
  end if;
  cats:=coalesce(nullif(v.categories,'{}'),array[v.category]);
  if visit_kind is null or not coalesce(
    (visit_kind='restaurant' and 'restaurant'=any(cats)) or
    (visit_kind='bar' and cats && array['bars','nightlife']),false) then
    raise exception 'This rating type is not available at the venue' using errcode='22023';
  end if;
  if (overall is not null and overall not between 1 and 10)
    or jsonb_typeof(foods) is distinct from 'object' or (overall is null and foods='{}')
    or (visit_kind='bar' and foods<>'{}') or char_length(review_content)>4000 then
    raise exception 'Choose a valid overall or food rating' using errcode='22023';
  end if;
  if not exists(select from public.rating_visits r where r.user_id=member and r.rating_day=day_today and r.kind=visit_kind and r.venue_id=target)
    and (select count(distinct venue_id) from public.rating_visits r where r.user_id=member and r.rating_day=day_today and r.kind=visit_kind)>=3 then
    raise exception 'Daily limit reached for this venue category' using errcode='22023';
  end if;
  if overall is not null then
    insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content)
      values(member,target,visit_kind,'',day_today,overall,review_content)
      on conflict(user_id,venue_id,kind,specialty,rating_day) do update set score=excluded.score,content=excluded.content;
  end if;
  for item in select key,value from jsonb_each(foods) loop
    if not exists(select from public.venue_food_specialties s where s.venue_id=target and s.specialty=item.key)
      or jsonb_typeof(item.value)<>'number' or (item.value #>> '{}')::numeric not between 1 and 10 then
      raise exception 'This food rating is not available at the venue' using errcode='22023';
    end if;
    select r.* into current_visit from public.rating_visits r where r.user_id=member and r.venue_id=target
      and r.kind=visit_kind and r.specialty=item.key and r.rating_day=day_today for update;
    if current_visit.id is null then
      insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content,direct_food_score)
        values (member,target,visit_kind,item.key,day_today,(item.value #>> '{}')::numeric,review_content,
          case when direct_entry then (item.value #>> '{}')::numeric end);
    elsif direct_entry then
      update public.rating_visits set
        score=wadup_private.menu_category_average(current_visit.id,(item.value #>> '{}')::numeric),
        direct_food_score=(item.value #>> '{}')::numeric,content=review_content where id=current_visit.id;
    end if;
  end loop;
  if direct_entry then return wadup_private.refresh_visit_ratings(target); end if;
  return '{}'::jsonb;
end;
$$;
revoke all on function wadup_private.write_visit_rating(uuid,uuid,text,numeric,jsonb,text,boolean)
  from public,anon,authenticated,service_role;

create or replace function public.wadup_submit_visit_rating(member uuid,target uuid,visit_kind text,
  overall numeric,foods jsonb,review_content text) returns jsonb
language sql security definer set search_path='' as $$
  select wadup_private.write_visit_rating(member,target,visit_kind,overall,foods,review_content,true)
$$;

create or replace function wadup_private.qualifying_food_visits(minimum_comment integer)
returns table(user_id uuid,venue_id uuid,specialty text,score numeric)
language sql stable set search_path='' as $$
  select r.user_id,r.venue_id,r.specialty,r.score from public.rating_visits r
  join public.venue_food_specialties s on s.venue_id=r.venue_id and s.specialty=r.specialty
  where r.kind='restaurant' and not r.imported and r.score between 1 and 10
    and not wadup_private.business_rating_conflict(r.venue_id,r.user_id)
    and (
      (r.photo_path is not null and r.content ~ '[^[:space:]]'
        and char_length(btrim(r.content))>=greatest(minimum_comment,1)
        and exists(select 1 from wadup_private.food_photo_claims p where p.visit_id=r.id and p.invalidated_at is null))
      or exists(select 1 from wadup_private.menu_dish_reviews d
        join wadup_private.food_photo_claims p on p.dish_review_id=d.id and p.invalidated_at is null
        where d.visit_id=r.id and d.photo_path is not null and d.content ~ '[^[:space:]]'
          and char_length(btrim(d.content))>=greatest(minimum_comment,1))
    );
$$;

create function public.wadup_rate_menu_dish(member uuid,target uuid,food text,item_id uuid,
  unlisted_name text,rating numeric,comment text,photo jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  today date := (statement_timestamp() at time zone 'America/New_York')::date;
  venue public.venues;
  dish wadup_private.menu_dishes;
  suggestion wadup_private.menu_suggestions;
  visit public.rating_visits;
  review wadup_private.menu_dish_reviews;
  draft text := nullif(wadup_private.menu_name(unlisted_name),'');
  input_key text;
  previous_photo text;
  score_baseline numeric;
  similarity bit(64);
begin
  if rating is null or rating not between 1 and 10 or char_length(comment)>4000 or char_length(unlisted_name)>120
    or not exists(select 1 from public.food_specialties s where s.id=food) then
    raise exception 'Choose an available food category and a score from one to ten.' using errcode='22023';
  end if;
  if photo is not null then
    if coalesce(photo->>'fingerprint','') !~ '^[a-f0-9]{64}$' or coalesce(photo->>'similarity','') !~ '^[01]{64}$'
      or coalesce(photo->>'path','') !~ ('^'||member::text||'/[a-f0-9-]{36}\.webp$') then
      raise exception 'Invalid dish photo.' using errcode='22023';
    end if;
    similarity:=(photo->>'similarity')::bit(64);
    perform pg_advisory_xact_lock(hashtextextended('wadup-food-photo-claims',0));
    if exists(select 1 from wadup_private.food_photo_claims p where
      p.fingerprint=photo->>'fingerprint' or bit_count(p.perceptual_hash # similarity)<=3) then
      raise exception 'A matching food photo has already been submitted.' using errcode='22023';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('wadup-rating-day:'||member::text||today::text,0));
  select v.* into venue from public.venues v where v.id=target and not coalesce(v.is_hidden,false) for update;
  if venue.id is null then raise exception 'Venue not found.' using errcode='P0002'; end if;
  if wadup_private.business_rating_conflict(target,member) then
    raise exception 'Affiliated accounts cannot rate this location.' using errcode='22023';
  end if;
  if item_id is not null then
    select d.* into dish from wadup_private.menu_dishes d where d.id=item_id and d.venue_id=target
      and d.specialty=food and d.archived_at is null;
    if dish.id is null then raise exception 'This dish is unavailable.' using errcode='P0002'; end if;
  elsif draft is not null then
    select d.* into dish from wadup_private.menu_dishes d where d.venue_id=target and d.specialty=food
      and d.normalized_name=draft and d.archived_at is null;
    if dish.id is null then
      insert into wadup_private.menu_suggestions as s(venue_id,specialty,name) values(target,food,trim(unlisted_name))
        on conflict(venue_id,specialty,normalized_name) do nothing;
      select s.* into suggestion from wadup_private.menu_suggestions s
        where s.venue_id=target and s.specialty=food and s.normalized_name=draft;
      if suggestion.status='matched' then
        select d.* into dish from wadup_private.menu_dishes d where d.id=suggestion.dish_id;
      end if;
    end if;
  end if;
  input_key:=coalesce('dish:'||dish.id,'unlisted:'||draft,'unlisted');
  select r.* into visit from public.rating_visits r where r.user_id=member and r.venue_id=target
    and r.specialty=food and r.kind='restaurant' and r.rating_day=today;
  if visit.id is not null and not visit.imported and
     not exists(select 1 from wadup_private.menu_dish_reviews d where d.visit_id=visit.id) then
    score_baseline:=coalesce(visit.direct_food_score,visit.score);
  end if;
  insert into public.venue_food_specialties(venue_id,specialty) values(target,food) on conflict do nothing;
  perform wadup_private.write_visit_rating(member,target,'restaurant',null,jsonb_build_object(food,rating),null,false);
  select r.* into visit from public.rating_visits r where r.user_id=member and r.venue_id=target
    and r.specialty=food and r.kind='restaurant' and r.rating_day=today;
  if visit.imported then raise exception 'An imported rating already occupies this visit day.' using errcode='22023'; end if;
  select d.* into review from wadup_private.menu_dish_reviews d where d.visit_id=visit.id
    and (d.source_key=input_key or (dish.id is not null and d.dish_id=dish.id))
    order by d.created_at,d.id limit 1;
  if review.id is null then
    if (select count(*) from wadup_private.menu_dish_reviews d where d.visit_id=visit.id)>=24 then
      raise exception 'Daily dish limit reached for this location and category.' using errcode='22023';
    end if;
    insert into wadup_private.menu_dish_reviews(visit_id,dish_id,suggestion_id,source_key,score,content)
      values(visit.id,dish.id,suggestion.id,input_key,rating,comment) returning * into review;
  else
    if review.photo_path is not null and review.content ~ '[^[:space:]]' and coalesce(comment,'') !~ '[^[:space:]]' then
      raise exception 'Keep a written comment on this photo rating.' using errcode='22023';
    end if;
    update wadup_private.menu_dish_reviews set score=rating,content=comment where id=review.id;
  end if;
  if photo is not null then
    previous_photo:=review.photo_path;
    update wadup_private.food_photo_claims set invalidated_at=now() where dish_review_id=review.id and invalidated_at is null;
    insert into wadup_private.food_photo_claims(fingerprint,perceptual_hash,dish_review_id)
      values(photo->>'fingerprint',similarity,review.id);
    update wadup_private.menu_dish_reviews set photo_path=photo->>'path' where id=review.id;
  end if;
  score_baseline:=coalesce(visit.direct_food_score,score_baseline);
  update public.rating_visits set direct_food_score=score_baseline,
    score=wadup_private.menu_category_average(visit.id,score_baseline) where id=visit.id;
  perform wadup_private.refresh_food_expert(member,food,false);
  return jsonb_build_object('id',review.id,'venue',wadup_private.refresh_visit_ratings(target),'previous_photo',previous_photo);
end;
$$;
revoke all on function public.wadup_rate_menu_dish(uuid,uuid,text,uuid,text,numeric,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.wadup_rate_menu_dish(uuid,uuid,text,uuid,text,numeric,text,jsonb) to service_role;

create function wadup_private.read_menu(target uuid) returns jsonb
language sql stable set search_path='' as $$
  with active as (
    select d.* from wadup_private.menu_dishes d where d.venue_id=target and d.archived_at is null
  ), daily as (
    select d.id,r.user_id,r.rating_day,avg(x.score) as score from active d
    join wadup_private.menu_dish_reviews x on x.dish_id=d.id join public.rating_visits r on r.id=x.visit_id
    where not wadup_private.business_rating_conflict(target,r.user_id)
    group by d.id,r.user_id,r.rating_day
  ), personal as (
    select id,user_id,avg(score) as score from daily group by id,user_id
  ), weighted as (
    select p.id,p.score,wadup_private.rating_vote_weight(p.user_id,d.specialty,v.lat,v.lng) as weight
    from personal p join active d on d.id=p.id join public.venues v on v.id=d.venue_id
  ), scores as (
    select id,round(sum(score*weight)/sum(weight),1) as score,count(*)::integer as raters from weighted group by id
  ), ranked as (
    select d.id,rank() over(partition by d.specialty order by s.score desc) as ranking
    from active d join scores s on s.id=d.id cross join wadup_private.menu_ranking_policy p
    where s.raters>=p.minimum_unique_raters
  )
  select coalesce(jsonb_agg(to_jsonb(menu)),'[]'::jsonb) from (
    select d.id,d.name,d.description,d.specialty,d.price_cents,d.photo_path,s.score,
      coalesce(s.raters,0) as raters,k.ranking,
      coalesce((select jsonb_agg(to_jsonb(recent)) from (
        select x.id,x.score,x.content,x.photo_path,x.created_at from wadup_private.menu_dish_reviews x
        join public.rating_visits r on r.id=x.visit_id
        where x.dish_id=d.id and not wadup_private.business_rating_conflict(target,r.user_id)
          and (x.content ~ '[^[:space:]]' or x.photo_path is not null)
        order by x.created_at desc,x.id limit 8
      ) recent),'[]'::jsonb) as reviews
    from active d left join scores s on s.id=d.id left join ranked k on k.id=d.id
    order by d.specialty,d.name,d.id limit 160
  ) menu
$$;
revoke all on function wadup_private.read_menu(uuid) from public,anon,authenticated,service_role;

create function public.wadup_menu_command(actor uuid,operation text,target uuid,details jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  venue public.venues;
  member_role text;
  admin_access boolean;
  dish wadup_private.menu_dishes;
  suggestion wadup_private.menu_suggestions;
  food text;
  dish_key uuid;
  affected_visit uuid;
begin
  if operation='public' then
    if not exists(select 1 from public.venues v where v.id=target and not coalesce(v.is_hidden,false)
      and not coalesce((to_jsonb(v)->>'is_private')::boolean,false)) then
      raise exception 'Location unavailable.' using errcode='P0002';
    end if;
    return jsonb_build_object('dishes',wadup_private.read_menu(target),
      'unlisted',coalesce((select jsonb_agg(to_jsonb(x)) from (
        select d.id,r.specialty,s.name,d.score,d.content,d.photo_path,d.created_at from wadup_private.menu_dish_reviews d
        join public.rating_visits r on r.id=d.visit_id
        left join wadup_private.menu_suggestions s on s.id=d.suggestion_id
        where r.venue_id=target and d.dish_id is null and not wadup_private.business_rating_conflict(target,r.user_id)
          and (d.content ~ '[^[:space:]]' or d.photo_path is not null)
        order by d.created_at desc,d.id limit 20
      ) x),'[]'::jsonb));
  end if;
  select v.* into venue from public.venues v where v.id=target and not coalesce(v.is_hidden,false) for update;
  if venue.id is null then raise exception 'Location unavailable.' using errcode='P0002'; end if;
  if not coalesce('restaurant'=any(coalesce(nullif(venue.categories,'{}'),array[venue.category])),false) then
    raise exception 'Permanent food menus are only available for restaurants.' using errcode='22023';
  end if;
  select m.role into member_role from wadup_private.business_members m
    join public.profiles p on p.id=m.member and not coalesce(p.is_suspended,false)
    where m.venue_id=target and m.member=actor and m.status='active' for share of m;
  select exists(select 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    where a.user_id=actor and a.role='super_admin' and not coalesce(p.is_suspended,false)) into admin_access;
  if operation='set_policy' then
    if not admin_access then raise exception 'Super-admin access is required.' using errcode='42501'; end if;
    update wadup_private.menu_ranking_policy set minimum_unique_raters=(details->>'minimum_unique_raters')::integer;
    return jsonb_build_object('saved',true);
  end if;
  if coalesce(member_role,'') not in ('owner','manager') and not (operation='manage' and admin_access) then
    raise exception 'A location owner or manager is required.' using errcode='42501';
  end if;
  if operation='manage' then
    return jsonb_build_object('venue_name',venue.name,'can_edit',coalesce(member_role,'') in ('owner','manager'),
      'admin_access',admin_access,
      'policy',case when admin_access then (select minimum_unique_raters from wadup_private.menu_ranking_policy) end,
      'dishes',coalesce((select jsonb_agg(to_jsonb(x)) from (
        select id,specialty,name,description,price_cents,photo_path,archived_at from wadup_private.menu_dishes
        where venue_id=target order by archived_at nulls first,specialty,name,id limit 160
      ) x),'[]'::jsonb),
      'suggestions',coalesce((select jsonb_agg(to_jsonb(x)) from (
        select s.id,s.specialty,s.name,(select count(*) from wadup_private.menu_dish_reviews x where x.suggestion_id=s.id) as ratings
        from wadup_private.menu_suggestions s where s.venue_id=target and s.status='pending'
        order by s.created_at,s.id limit 80
      ) x),'[]'::jsonb));
  end if;
  dish_key:=nullif(details->>'dish_id','')::uuid;
  if dish_key is not null then
    select d.* into dish from wadup_private.menu_dishes d where d.venue_id=target and d.id=dish_key;
    if dish.id is null then raise exception 'Menu item unavailable.' using errcode='P0002'; end if;
  end if;
  if operation in ('match','accept','dismiss') then
    select s.* into suggestion from wadup_private.menu_suggestions s where s.venue_id=target
      and s.id=(details->>'suggestion_id')::uuid and s.status='pending';
    if suggestion.id is null then raise exception 'Suggestion unavailable.' using errcode='P0002'; end if;
  end if;
  if operation in ('add','accept') then
    if (select count(*) from wadup_private.menu_dishes d where d.venue_id=target and d.archived_at is null)>=120 then
      raise exception 'A location can publish up to 120 menu items.' using errcode='22023';
    end if;
    food:=coalesce(suggestion.specialty,details->>'category');
    if not exists(select 1 from public.food_specialties where id=food) then
      raise exception 'Choose a food category.' using errcode='22023';
    end if;
    insert into wadup_private.menu_dishes(venue_id,specialty,name,description,price_cents,updated_by)
      values(target,food,trim(coalesce(details->>'name',suggestion.name)),coalesce(details->>'description',''),
        (details->>'price_cents')::integer,actor)
      returning * into dish;
  elsif operation='edit' then
    update wadup_private.menu_dishes set name=trim(details->>'name'),description=details->>'description',
      price_cents=(details->>'price_cents')::integer,updated_by=actor,updated_at=now() where id=dish.id;
  elsif operation='archive' then
    update wadup_private.menu_dishes set archived_at=coalesce(archived_at,now()),updated_by=actor,updated_at=now() where id=dish.id;
  elsif operation='restore' then
    if (select count(*) from wadup_private.menu_dishes d where d.venue_id=target and d.archived_at is null)>=120 then
      raise exception 'A location can publish up to 120 menu items.' using errcode='22023';
    end if;
    update wadup_private.menu_dishes set archived_at=null,updated_by=actor,updated_at=now() where id=dish.id;
  elsif operation='attach_photo' then
    update wadup_private.menu_dishes set photo_path=details->>'path',updated_by=actor,updated_at=now() where id=dish.id;
    return jsonb_build_object('previous_photo',dish.photo_path);
  elsif operation='dismiss' then
    update wadup_private.menu_suggestions set status='dismissed' where id=suggestion.id;
  elsif operation<>'match' then
    raise exception 'Unknown menu operation.' using errcode='22023';
  end if;
  if operation in ('match','accept') then
    if dish.id is null or dish.archived_at is not null or dish.specialty<>suggestion.specialty then
      raise exception 'Choose an active menu dish in the same category.' using errcode='22023';
    end if;
    update wadup_private.menu_suggestions set status='matched',dish_id=dish.id where id=suggestion.id;
    for affected_visit in select distinct d.visit_id from wadup_private.menu_dish_reviews d
      where d.suggestion_id=suggestion.id loop
      update wadup_private.menu_dish_reviews set dish_id=dish.id where suggestion_id=suggestion.id
        and visit_id=affected_visit;
      update public.rating_visits r set score=wadup_private.menu_category_average(r.id,r.direct_food_score)
        where r.id=affected_visit and not wadup_private.business_rating_conflict(r.venue_id,r.user_id);
    end loop;
    perform wadup_private.refresh_visit_ratings(target);
  end if;
  return jsonb_build_object('id',dish.id,'saved',true);
end;
$$;

revoke all on function public.wadup_menu_command(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_menu_command(uuid,text,uuid,jsonb) to service_role;

commit;
