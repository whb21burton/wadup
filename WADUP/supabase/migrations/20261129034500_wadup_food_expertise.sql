begin;

alter table public.rating_visits add column photo_path text;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('food-rating-photos','food-rating-photos',true,524288,array['image/webp']);

create table wadup_private.pro_policy (
  singleton boolean primary key default true check(singleton),
  required_ratings integer not null default 100 check(required_ratings>0),
  required_restaurants integer not null default 50 check(required_restaurants>0),
  minimum_comment_length integer not null default 0 check(minimum_comment_length between 0 and 4000)
);
insert into wadup_private.pro_policy default values;

create table wadup_private.food_photo_claims (
  fingerprint text primary key check(fingerprint ~ '^[a-f0-9]{64}$'),
  perceptual_hash bit(64) not null,
  visit_id uuid references public.rating_visits(id) on delete set null,
  invalidated_at timestamptz
);
create unique index active_food_photo_by_visit on wadup_private.food_photo_claims(visit_id)
  where invalidated_at is null and visit_id is not null;

create table wadup_private.food_experts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  specialty text not null references public.food_specialties(id),
  earned_at timestamptz not null default statement_timestamp(),
  required_ratings integer not null,
  required_restaurants integer not null,
  minimum_comment_length integer not null,
  primary key(user_id,specialty)
);
alter table wadup_private.food_photo_claims enable row level security;
alter table wadup_private.food_experts enable row level security;
revoke all on wadup_private.pro_policy,wadup_private.food_photo_claims,wadup_private.food_experts from public,anon,authenticated;

create function wadup_private.qualifying_food_visits(minimum_comment integer)
returns table(user_id uuid,venue_id uuid,specialty text,score numeric)
language sql stable set search_path='' as $$
  select r.user_id,r.venue_id,r.specialty,r.score
  from public.rating_visits r join wadup_private.food_photo_claims p on p.visit_id=r.id
  join public.venue_food_specialties s on s.venue_id=r.venue_id and s.specialty=r.specialty
  where r.kind='restaurant' and not r.imported and p.invalidated_at is null and r.photo_path is not null
    and char_length(btrim(coalesce(r.content,'')))>=minimum_comment;
$$;

create function wadup_private.refresh_food_expert(member uuid,food text, invalidate boolean default false)
returns void language plpgsql set search_path='' as $$
declare policy wadup_private.pro_policy;
declare certificate wadup_private.food_experts;
declare count_ratings integer;
declare count_venues integer;
begin
  select e.* into certificate from wadup_private.food_experts e where e.user_id=member and e.specialty=food;
  if found and not invalidate then return; end if;
  select * into policy from wadup_private.pro_policy;
  select count(*),count(distinct q.venue_id) into count_ratings,count_venues
    from wadup_private.qualifying_food_visits(coalesce(certificate.minimum_comment_length,policy.minimum_comment_length)) q
    where q.user_id=member and q.specialty=food;
  if count_ratings>=coalesce(certificate.required_ratings,policy.required_ratings)
    and count_venues>=coalesce(certificate.required_restaurants,policy.required_restaurants) then
    insert into wadup_private.food_experts(user_id,specialty,required_ratings,required_restaurants,minimum_comment_length)
    values(member,food,policy.required_ratings,policy.required_restaurants,policy.minimum_comment_length)
    on conflict do nothing;
  elsif invalidate then
    delete from wadup_private.food_experts e where e.user_id=member and e.specialty=food;
  end if;
end;
$$;

create or replace function wadup_private.rating_vote_weight(member uuid,specialty text,
  venue_lat double precision,venue_lng double precision)
returns integer language sql stable set search_path='' as $$
  select case when exists(select from wadup_private.food_experts e where e.user_id=member and e.specialty=$2)
    then 5 else wadup_private.local_weight(member,venue_lat,venue_lng) end;
$$;

create function public.wadup_food_progress(member uuid)
returns table(specialty text,label text,rating_count integer,restaurant_count integer,required_ratings integer,
  required_restaurants integer,earned boolean)
language sql stable security definer set search_path='' as $$
  select s.id,s.label,count(q.venue_id)::integer,count(distinct q.venue_id)::integer,
    p.required_ratings,p.required_restaurants,e.earned_at is not null
  from public.food_specialties s cross join wadup_private.pro_policy p
  left join wadup_private.qualifying_food_visits(p.minimum_comment_length) q on q.specialty=s.id and q.user_id=member
  left join wadup_private.food_experts e on e.user_id=member and e.specialty=s.id
  group by s.id,s.label,p.required_ratings,p.required_restaurants,e.earned_at order by s.label;
$$;

create function public.wadup_attach_food_photo(member uuid,target uuid,photo_fingerprint text,
  photo_similarity text,object_path text) returns text
language plpgsql security definer set search_path='' as $$
declare visit public.rating_visits;
declare previous text;
declare similarity bit(64);
begin
  if photo_similarity !~ '^[01]{64}$' or object_path !~ ('^'||member::text||'/[0-9a-f-]{36}\.webp$') then
    raise exception 'Invalid food photo' using errcode='22023';
  end if;
  similarity := photo_similarity::bit(64);
  perform pg_advisory_xact_lock(hashtextextended('wadup-food-photo-claims',0));
  select r.* into visit from public.rating_visits r
    where r.id=target and r.user_id=member and r.specialty<>'' and not r.imported for update;
  if visit.id is null then raise exception 'Your food rating was not found' using errcode='P0002'; end if;
  if exists(select from wadup_private.food_photo_claims p where p.fingerprint=photo_fingerprint
    or bit_count(p.perceptual_hash # similarity)<=3) then
    raise exception 'A matching food photo has already been submitted' using errcode='22023';
  end if;
  previous := visit.photo_path;
  update wadup_private.food_photo_claims set invalidated_at=statement_timestamp()
    where visit_id=target and invalidated_at is null;
  insert into wadup_private.food_photo_claims(fingerprint,perceptual_hash,visit_id) values(photo_fingerprint,similarity,target);
  update public.rating_visits set photo_path=object_path where id=target;
  perform wadup_private.refresh_food_expert(member,visit.specialty);
  return previous;
end;
$$;

create function public.wadup_invalidate_food_photo(target uuid) returns text
language plpgsql security definer set search_path='' as $$
declare visit public.rating_visits;
begin
  perform pg_advisory_xact_lock(hashtextextended('wadup-food-photo-claims',0));
  select r.* into visit from public.rating_visits r where r.id=target for update;
  if visit.id is null or visit.photo_path is null then return null; end if;
  update wadup_private.food_photo_claims set invalidated_at=statement_timestamp()
    where visit_id=target and invalidated_at is null;
  update public.rating_visits set photo_path=null where id=target;
  perform wadup_private.refresh_food_expert(visit.user_id,visit.specialty,true);
  return visit.photo_path;
end;
$$;

create function public.wadup_refresh_member_ratings(member uuid,food text default null) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  for target in
    select distinct r.venue_id from public.rating_visits r
    where r.user_id=member and (food is null or r.specialty=food) order by r.venue_id
  loop
    perform 1 from public.venues v where v.id=target for update;
    perform wadup_private.refresh_visit_ratings(target);
  end loop;
end;
$$;

revoke execute on function wadup_private.qualifying_food_visits(integer),
  wadup_private.refresh_food_expert(uuid,text,boolean) from public,anon,authenticated;
revoke execute on function public.wadup_food_progress(uuid),
  public.wadup_attach_food_photo(uuid,uuid,text,text,text),public.wadup_invalidate_food_photo(uuid),
  public.wadup_refresh_member_ratings(uuid,text)
  from public,anon,authenticated;
grant execute on function public.wadup_food_progress(uuid) to anon,authenticated;
grant execute on function public.wadup_attach_food_photo(uuid,uuid,text,text,text),public.wadup_invalidate_food_photo(uuid),
  public.wadup_refresh_member_ratings(uuid,text) to service_role;

commit;
