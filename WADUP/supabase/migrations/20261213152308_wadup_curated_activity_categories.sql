-- DEV rehearsal first. Preserve venue IDs and existing role-specific ratings.
create table wadup_private.category_restructure_snapshot (
  venue_id uuid primary key references public.venues(id),
  original_category text, original_categories text[], original_subcategory text,
  original_subcategories text[], expected_categories text[], expected_subcategories text[],
  excluded boolean not null
);
alter table wadup_private.category_restructure_snapshot enable row level security;
revoke all on wadup_private.category_restructure_snapshot from public,anon,authenticated,service_role;

create temporary table restructure_retags (
  id uuid primary key,name text, old_categories text[],old_subcategories text[],categories text[],subcategories text[]
) on commit drop;
insert into restructure_retags values
 ('79e5c3f9-153e-4df0-a354-fc6fa06fad24'::uuid,'Breakout Games',array['activities']::text[],array['Escape Room','Arcade']::text[],array['activities']::text[],array['Games & Experiences']::text[]),
 ('abe0d867-e364-46b9-b2da-269a7a0636c8'::uuid,'Chattanooga Billiard Club — Downtown',array['nightlife','activities']::text[],array['Pool Hall','Arcades & Games']::text[],array['nightlife','activities']::text[],array['Pool Hall','Games & Experiences']::text[]),
 ('f781ee38-18fa-4862-b354-a6a37e67b71d'::uuid,'Chattanooga Billiard Club — East',array['nightlife','activities']::text[],array['Pool Hall','Arcades & Games']::text[],array['nightlife','activities']::text[],array['Pool Hall','Games & Experiences']::text[]),
 ('606dd687-b750-4ac3-951f-f514585d30ce'::uuid,'Classic Arcade Pinball Museum',array['activities']::text[],array['Arcade','Arcades & Games']::text[],array['activities']::text[],array['Games & Experiences','Museums']::text[]),
 ('3c8a426e-f903-47b5-94b0-34ad58ebaac1'::uuid,'Creative Discovery Museum',array['activities']::text[],array['Museums','museum']::text[],array['activities']::text[],array['Museums']::text[]),
 ('ad2e7fef-abbf-4076-8f7b-74dfedce6c8c'::uuid,'Enterprise South Nature Park',array['outdoors']::text[],array['Park']::text[],array['activities']::text[],array['Hiking']::text[]),
 ('4da0ebce-f29d-4110-9e91-090da86ce2b6'::uuid,'Escape Experience Chattanooga',array['activities']::text[],array['Escape Room','Escape Rooms']::text[],array['activities']::text[],array['Games & Experiences']::text[]),
 ('582647d4-5598-4832-a833-77768f92561a'::uuid,'Hamilton Skate Place',array['activities']::text[],array['Skating Rink']::text[],array['activities']::text[],array['Games & Experiences']::text[]),
 ('d7785084-37b2-45be-9b2d-11821acec34f'::uuid,'High Point Climbing and Fitness - Riverside',array['activities']::text[],array['Climbing Gym']::text[],array['activities']::text[],array['Rock Climbing']::text[]),
 ('3ffe74d9-5a70-4b58-992c-35816417f6d4'::uuid,'Hunter Museum of American Art',array['activities','must-see']::text[],array['Museums','Museums & Learning']::text[],array['activities','must-see']::text[],array['Museums']::text[]),
 ('f4bb71ae-bc40-48a7-9882-1e2429be64ee'::uuid,'Ice on the Landing',array['activities']::text[],array['Games & Entertainment']::text[],array['activities']::text[],array['Games & Experiences']::text[]),
 ('1800026d-b708-401e-9fbc-406917b4b81a'::uuid,'Lula Lake Land Trust',array['outdoors']::text[],array['Hiking Trail','Hiking','hiking area']::text[],array['activities']::text[],array['Hiking']::text[]),
 ('cbb3ea96-5efa-49db-a413-87fb970e3744'::uuid,'Point Park',array['outdoors']::text[],array['Park']::text[],array['activities']::text[],array['Scenic Spots']::text[]),
 ('c3ffee69-48ab-44e4-975e-d4071bcafaf9'::uuid,'Reflection Riding Arboretum & Nature Center',array['outdoors']::text[],array['Nature Preserve','Hiking Trail']::text[],array['activities']::text[],array['Hiking']::text[]),
 ('2512e906-f3c4-4ca2-a058-7765cc137b57'::uuid,'Southside Social',array['nightlife','activities']::text[],array['Social Bar','Bowling','Arcades & Games']::text[],array['nightlife','activities']::text[],array['Social Bar','Bowling','Games & Experiences']::text[]),
 ('4c28a76a-c4df-4c8e-af28-84fff5a40d23'::uuid,'Spare Time Hixson',array['activities']::text[],array['Bowling','bowling alley']::text[],array['activities']::text[],array['Bowling']::text[]),
 ('e23436a7-268d-4018-9fee-47a91be6631e'::uuid,'Sunset Rock',array['outdoors']::text[],array['Park']::text[],array['activities']::text[],array['Scenic Spots']::text[]),
 ('1d29cdf3-ac7a-4d5e-a3a4-d78065a82c7e'::uuid,'Tennessee Valley Railroad Museum',array['activities']::text[],array['Museums']::text[],array['activities']::text[],array['Museums']::text[]),
 ('ef912009-93cc-4ca0-acf5-ead41c355753'::uuid,'The Chattery',array['activities']::text[],array['Creative Classes']::text[],array['activities']::text[],array['Arts & Crafts']::text[]),
 ('1152ff15-fbf9-4674-8e76-8c7128af4dc0'::uuid,'Urban Air Trampoline and Adventure Park',array['activities']::text[],array['Games & Entertainment']::text[],array['activities']::text[],array['Games & Experiences']::text[]);

create temporary table restructure_exclusions (id uuid primary key,name text) on commit drop;
insert into restructure_exclusions values
 ('72fc816a-48bf-45f2-8425-c775fa9c98e3'::uuid,'Boynton Park'),
 ('a524967c-c536-4b2b-82eb-67e61faca718'::uuid,'Brainerd Golf Course'),
 ('bcd0a50d-b188-4814-ad92-f5c6af1d7a42'::uuid,'Brown Acres Golf Course'),
 ('542b4014-bfde-4f52-896f-8a68a52b9756'::uuid,'Caruthers Park'),
 ('80824fbb-10d9-4271-b1f4-4c31d2ec4c1e'::uuid,'Chattanooga Chew Chew Canine Park'),
 ('9d6adf5e-cf8e-4fd0-90bd-91ddcd4691a7'::uuid,'East Ridge Dog Park'),
 ('bd132730-c5d6-40c7-adf1-9db8da34a61a'::uuid,'Harris-Johnson Park'),
 ('30a4ffd1-bac0-4a9d-b901-7e60d6b58efe'::uuid,'John C. Wilson Memorial Park'),
 ('d0ab53e5-1cdc-4edc-a75c-c0517addc964'::uuid,'Moccasin Bend Golf Course'),
 ('061f315b-8a33-4d85-a944-e15e93cf75ab'::uuid,'Mountain Creek Road Park'),
 ('00c421fd-e11f-4e7e-9f0e-bdf9dacc3d07'::uuid,'Red Bank Dog Park'),
 ('aa3e9444-c1ca-434d-950f-30835d217e02'::uuid,'St. Elmo Park'),
 ('c31dba4a-7c44-4570-a2c4-1f18aa0f26d2'::uuid,'Tatum Park');

do $$
begin
  if exists (
    select from restructure_retags r left join public.venues v on v.id=r.id and v.name=r.name
       and v.categories=r.old_categories and v.subcategories=r.old_subcategories
       and v.category=r.old_categories[1] and v.subcategory=r.old_subcategories[1]
    where v.id is null
  ) or exists (
    select from restructure_exclusions r left join public.venues v on v.id=r.id and v.name=r.name
       and not coalesce(v.is_claimed,false) and v.owner_id is null and not coalesce(v.regional_excluded,false)
       left join wadup_private.regional_venue_policies p on p.venue_id=r.id
    where v.id is null or p.venue_id is not null
  ) then
    raise exception 'Category inventory changed; review the affected venues before migration';
  end if;
end $$;

insert into wadup_private.category_restructure_snapshot
select v.id,v.category,v.categories,v.subcategory,v.subcategories,r.categories,r.subcategories,false
from restructure_retags r join public.venues v on v.id=r.id
union all
select v.id,v.category,v.categories,v.subcategory,v.subcategories,null,null,true
from restructure_exclusions r join public.venues v on v.id=r.id;

update public.venues v set category=r.categories[1],categories=r.categories,
  subcategory=r.subcategories[1],subcategories=r.subcategories
from restructure_retags r where v.id=r.id;
insert into wadup_private.regional_venue_policies(venue_id,override)
select id,'exclude' from restructure_exclusions;
select wadup_private.reconcile_regional_visibility(id) from restructure_exclusions;

create table wadup_private.must_see_decisions (
  venue_id uuid primary key references public.venues(id) on delete cascade,
  approved boolean not null,
  actor uuid references auth.users(id) on delete set null,
  reason text not null,
  decided_at timestamptz not null default now()
);
alter table wadup_private.must_see_decisions enable row level security;
revoke all on wadup_private.must_see_decisions from public,anon,authenticated,service_role;

-- Carry forward the two existing manual Must-See placements.
insert into wadup_private.must_see_decisions(venue_id,approved,reason)
select id,true,'Existing manually curated Must-See destination' from public.venues
where (id,name) in (
  ('3ffe74d9-5a70-4b58-992c-35816417f6d4'::uuid,'Hunter Museum of American Art'),
  ('12026ea0-712a-4a76-a213-78a362a540d0'::uuid,'Tennessee Aquarium')
) and (category='must-see' or coalesce(categories,'{}') @> array['must-see']);

do $$ begin
  if (select count(*) from wadup_private.must_see_decisions)<>2
    or exists(select from public.venues v where (v.category='must-see' or coalesce(v.categories,'{}') @> array['must-see'])
      and not exists(select from wadup_private.must_see_decisions m where m.venue_id=v.id)) then
    raise exception 'Existing Must-See decisions need manual reconciliation';
  end if;
end $$;

create function wadup_private.enforce_must_see_decision() returns trigger
language plpgsql security definer set search_path='' as $$
declare requested boolean;
begin
  requested:=coalesce(new.category='must-see',false) or coalesce(new.categories,'{}') @> array['must-see'];
  if requested is distinct from exists(select from wadup_private.must_see_decisions m where m.venue_id=new.id and m.approved) then
    raise exception 'Must-See inclusion changes require an administrator decision' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.enforce_must_see_decision() from public,anon,authenticated,service_role;
create trigger wadup_must_see_guard before insert or update of category,categories on public.venues
for each row execute function wadup_private.enforce_must_see_decision();

create function public.wadup_decide_must_see(actor_id uuid,target uuid,include boolean,review_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare place public.venues;
declare kinds text[];
begin
  if not exists (
    select from public.admin_roles a join public.profiles p on p.id=a.user_id join auth.users u on u.id=a.user_id
    where a.user_id=actor_id and a.role='super_admin' and u.email_confirmed_at is not null and not coalesce(p.is_suspended,false)
  ) then raise exception 'Super-admin access required' using errcode='42501'; end if;
  if include is null or coalesce(length(btrim(review_reason)),0) not between 8 and 500 then
    raise exception 'Provide a review reason' using errcode='22023';
  end if;
  select * into place from public.venues where id=target for update;
  if not found or include and (coalesce(place.is_hidden,false) or coalesce(place.is_private,false) or place.regional_excluded) then
    raise exception 'Eligible public venue not found' using errcode='P0002';
  end if;
  kinds:=array_remove(coalesce(nullif(place.categories,'{}'),array_remove(array[place.category],null)),'must-see');
  if include then
    if place.category='must-see' then kinds:=array_prepend('must-see',kinds);
    else kinds:=array_append(kinds,'must-see'); end if;
  end if;
  insert into wadup_private.must_see_decisions(venue_id,approved,actor,reason)
  values(target,include,actor_id,btrim(review_reason))
  on conflict(venue_id) do update set approved=excluded.approved,actor=excluded.actor,
    reason=excluded.reason,decided_at=now();
  update public.venues set category=kinds[1],categories=kinds where id=target;
end;
$$;
revoke all on function public.wadup_decide_must_see(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.wadup_decide_must_see(uuid,uuid,boolean,text) to service_role;

create function wadup_private.venue_experience_scope(place public.venues,scope text)
returns boolean language sql stable set search_path='' as $$
  select case
    when scope='must-see' then exists(select from wadup_private.must_see_decisions m where m.venue_id=place.id and m.approved)
    when scope=any(array['Bowling','Games & Experiences','Arts & Crafts','Museums','Rock Climbing','Hiking',
                         'Kayaking & Paddleboarding','Whitewater Rafting','Scenic Spots']) then
      coalesce(nullif(place.categories,'{}'),array[place.category]) @> array['activities'] and
      coalesce(nullif(place.subcategories,'{}'),array[place.subcategory]) @> array[scope]
    else false end;
$$;
revoke all on function wadup_private.venue_experience_scope(public.venues,text) from public,anon,authenticated,service_role;

create table wadup_private.experience_votes (
  venue_id uuid not null references public.venues(id) on delete cascade,
  scope text not null,
  member uuid not null references public.profiles(id) on delete cascade,
  score numeric not null check(score between 1 and 10 and score*2=trunc(score*2)),
  changed_at timestamptz not null default now(),
  primary key(venue_id,scope,member)
);
alter table wadup_private.experience_votes enable row level security;
revoke all on wadup_private.experience_votes from public,anon,authenticated,service_role;

create function public.wadup_rate_experience(actor_id uuid,target uuid,rating_scope text,rating numeric)
returns void language plpgsql security definer set search_path='' as $$
declare place public.venues;
begin
  if not exists (
    select from public.profiles p join auth.users u on u.id=p.id
    where p.id=actor_id and not coalesce(p.is_suspended,false) and u.email_confirmed_at is not null
  ) then raise exception 'A verified member is required' using errcode='42501'; end if;
  select * into place from public.venues where id=target for share;
  if not found or coalesce(place.is_hidden,false) or coalesce(place.is_private,false) or place.regional_excluded then
    raise exception 'Venue not found' using errcode='P0002'; end if;
  if rating is null or not (rating between 1 and 10 and rating*2=trunc(rating*2)) or
     not coalesce(wadup_private.venue_experience_scope(place,rating_scope),false) then
    raise exception 'Choose an experience listed for this venue and a valid score' using errcode='22023';
  end if;
  if wadup_private.business_rating_conflict(target,actor_id) then
    raise exception 'You cannot rate an affiliated business' using errcode='42501';
  end if;
  insert into wadup_private.experience_votes(venue_id,scope,member,score)
  values(target,rating_scope,actor_id,rating)
  on conflict(venue_id,scope,member) do update set score=excluded.score,changed_at=now();
end;
$$;
revoke all on function public.wadup_rate_experience(uuid,uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.wadup_rate_experience(uuid,uuid,text,numeric) to service_role;

-- Expose only scores and totals. Residency and memberships always stay private.
create function public.wadup_experience_rankings(venue_ids uuid[])
returns table(venue_id uuid,scope text,score numeric,raters integer)
language sql stable security definer set search_path='' as $$
  with rating_inputs as materialized (
    select r.venue_id,r.scope,r.score,wadup_private.local_weight(r.member,v.lat,v.lng) weight
    from public.venues v join wadup_private.experience_votes r on r.venue_id=v.id
      join public.profiles p on p.id=r.member
    where cardinality(venue_ids) between 1 and 400 and v.id=any(venue_ids)
      and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not v.regional_excluded
      and not coalesce(p.is_suspended,false) and not wadup_private.business_rating_conflict(v.id,r.member)
      and wadup_private.venue_experience_scope(v,r.scope)
  )
  select r.venue_id,r.scope,round(sum(r.score*r.weight)/sum(r.weight),2),count(*)::integer
  from rating_inputs r group by r.venue_id,r.scope;
$$;
revoke all on function public.wadup_experience_rankings(uuid[]) from public;
grant execute on function public.wadup_experience_rankings(uuid[]) to anon,authenticated,service_role;
