-- Approved Chattanooga DEV category and map refinements.
create table wadup_private.map_refinement_snapshot (
  venue_id uuid primary key references public.venues(id),
  old_category text, old_categories text[], old_subcategory text, old_subcategories text[],
  old_emoji text, expected_category text, expected_categories text[],
  expected_subcategory text, expected_subcategories text[], expected_emoji text
);
alter table wadup_private.map_refinement_snapshot enable row level security;
revoke all on wadup_private.map_refinement_snapshot from public,anon,authenticated,service_role;

create temporary table map_refinement(input_id uuid primary key,expected_name text,change_kind text,emoji text) on commit drop;
insert into map_refinement values
('3c8a426e-f903-47b5-94b0-34ad58ebaac1'::uuid,'Creative Discovery Museum','emoji','🎨'),
('606dd687-b750-4ac3-951f-f514585d30ce'::uuid,'Classic Arcade Pinball Museum','emoji','🕹️'),
('4da0ebce-f29d-4110-9e91-090da86ce2b6'::uuid,'Escape Experience Chattanooga','emoji','🔐'),
('abe0d867-e364-46b9-b2da-269a7a0636c8'::uuid,'Chattanooga Billiard Club — Downtown','emoji','🎱'),
('f781ee38-18fa-4862-b354-a6a37e67b71d'::uuid,'Chattanooga Billiard Club — East','emoji','🎱'),
('f4bb71ae-bc40-48a7-9882-1e2429be64ee'::uuid,'Ice on the Landing','emoji','⛸️'),
('4c28a76a-c4df-4c8e-af28-84fff5a40d23'::uuid,'Spare Time Hixson','emoji','🎳'),
('d7785084-37b2-45be-9b2d-11821acec34f'::uuid,'High Point Climbing and Fitness - Riverside','emoji','🧗'),
('1152ff15-fbf9-4674-8e76-8c7128af4dc0'::uuid,'Urban Air Trampoline and Adventure Park','emoji','🤸'),
('582647d4-5598-4832-a833-77768f92561a'::uuid,'Hamilton Skate Place','emoji','🛼'),
('79e5c3f9-153e-4df0-a354-fc6fa06fad24'::uuid,'Breakout Games','emoji','🎮'),
('12026ea0-712a-4a76-a213-78a362a540d0'::uuid,'Tennessee Aquarium','emoji','🐠'),
('c4ced788-31e0-4769-8f6e-0fc2be7956bc'::uuid,'Be Caffeinated','coffee',null),
('80a5f23e-672e-4929-b493-ebec1adc518e'::uuid,'Burlaep Print And Press','coffee',null),
('853e1285-de39-43b0-8892-af3cee0a8da9'::uuid,'Chattanooga Coffee Company / Chattz','coffee',null),
('2e3b8ddd-68c7-4cf1-9c71-c4a7ccfe1801'::uuid,'Goodman Coffee Roasters - St. Elmo','coffee',null),
('86af7fc4-1e73-4a5e-a936-e26b9aca09a6'::uuid,'Mayfly Coffee','coffee',null),
('7c491817-a967-4d27-8751-813795b680d0'::uuid,'Sunnyside Cup | Local Coffee | Drive-Thru Coffee','coffee',null),
('fb30e2be-cff5-4d59-93b9-2cf6e93465ee'::uuid,'Bonlife Coffee','verified_coffee',null),
('7bbce530-7b84-4487-aae8-1b69fc528ffd'::uuid,'First Bloom Coffee & Bakery','verified_coffee',null),
('df80232b-87cc-419a-88d5-1f565d2930af'::uuid,'Sing It or Wing It','karaoke',null);

do $$ begin
  if exists(select from map_refinement f left join public.venues v
      on v.id=f.input_id and v.name=f.expected_name and not coalesce(v.is_hidden,false) and not v.regional_excluded
      where v.id is null or f.change_kind='coffee' and (v.category is distinct from 'coffee' or coalesce(v.is_claimed,false)) or f.change_kind='verified_coffee' and (v.category is distinct from 'restaurant' or coalesce(v.is_claimed,false)) or
      f.change_kind='karaoke' and (v.category is distinct from 'nightlife' or cardinality(v.subcategories)>0 or coalesce(v.is_claimed,false))) then
    raise exception 'Reviewed refinement inventory changed';
  end if;
  if exists(select from public.venues v where
    v.id in ('8151a677-3806-4ca1-8952-6ec15b4b0502','e4527f9d-dfcf-49e1-8c38-8d212f91bd73') or
    lower(v.name) ~ 'ruby falls|rock city' or coalesce(v.address,'') ~* '1720.*scenic|1400.*patt(en|on)') then
    raise exception 'An approved restoration now matches an existing venue; review duplicate risk';
  end if;
  if exists(select from public.venues_pending p where lower(p.name) ~ 'ruby falls|rock city' or
    coalesce(p.address,'') ~* '1720.*scenic|1400.*patt(en|on)') then
    raise exception 'An approved restoration matches a pending venue';
  end if;
end $$;

insert into wadup_private.map_refinement_snapshot
select v.id,v.category,v.categories,v.subcategory,v.subcategories,v.custom_emoji,
  case when f.change_kind='coffee' then 'restaurant' else v.category end,
  case when f.change_kind='coffee' then array_prepend('restaurant',array_remove(v.categories,'restaurant')) else v.categories end,
  case when f.change_kind in ('coffee','verified_coffee') then 'Coffee & Cafés'
    when f.change_kind='karaoke' then 'Karaoke Bar' else v.subcategory end,
  case when f.change_kind in ('coffee','verified_coffee') then array_prepend('Coffee & Cafés',array_remove(v.subcategories,'Coffee & Cafés'))
    when f.change_kind='karaoke' then array['Karaoke Bar'] else v.subcategories end,
  coalesce(v.custom_emoji,f.emoji)
from map_refinement f join public.venues v on v.id=f.input_id;

update public.venues v set category=s.expected_category,categories=s.expected_categories,subcategory=s.expected_subcategory,
  subcategories=s.expected_subcategories,custom_emoji=s.expected_emoji
from wadup_private.map_refinement_snapshot s where s.venue_id=v.id;

create or replace function wadup_private.venue_experience_scope(place public.venues,scope text)
returns boolean language sql stable set search_path='' as $$
  select case
    when scope='must-see' then exists(select from wadup_private.must_see_decisions m where m.venue_id=place.id and m.approved)
    when scope='Coffee & Cafés' then
      coalesce(nullif(place.categories,'{}'),array[place.category]) @> array['restaurant'] and
      coalesce(nullif(place.subcategories,'{}'),array[place.subcategory]) @> array[scope]
    when scope=any(array['Bowling','Games & Experiences','Arts & Crafts','Museums','Rock Climbing','Hiking',
                         'Kayaking & Paddleboarding','Whitewater Rafting','Scenic Spots']) then
      coalesce(nullif(place.categories,'{}'),array[place.category]) @> array['activities'] and
      coalesce(nullif(place.subcategories,'{}'),array[place.subcategory]) @> array[scope]
    else false end;
$$;

-- Preserve original WADUP identities. Only independently sourced public
-- address/website facts and Census address geocodes are used for these pins.
insert into public.venues(id,name,address,city,state,lat,lng,website,source,custom_emoji,is_hidden,is_private)
values ('8151a677-3806-4ca1-8952-6ec15b4b0502','Ruby Falls',
  '1720 S Scenic Hwy','Chattanooga','TN',35.019112,-85.338968,'https://www.rubyfalls.com/',
  'WADUP reviewed official operator address and U.S. Census address geocode 2026-12-13','💧',false,false),
 ('e4527f9d-dfcf-49e1-8c38-8d212f91bd73','Rock City Gardens',
  '1400 Patten Rd','Lookout Mountain','GA',34.974018,-85.350455,'https://www.seerockcity.com/',
  'WADUP reviewed official operator address and U.S. Census address geocode 2026-12-13','🏞️',false,false);

do $$ declare admin uuid;
begin
  select user_id into strict admin from public.admin_roles where role='super_admin';
  perform public.wadup_decide_must_see(admin,'8151a677-3806-4ca1-8952-6ec15b4b0502',true,'Owner approved the Ruby Falls permanent Must-See restoration.');
  perform public.wadup_decide_must_see(admin,'e4527f9d-dfcf-49e1-8c38-8d212f91bd73',true,'Owner approved the Rock City permanent Must-See restoration.');
  if not exists(select from public.venues where id='3ffe74d9-5a70-4b58-992c-35816417f6d4' and
      categories @> array['activities','must-see'] and subcategories @> array['Museums']) then
    raise exception 'Hunter Museum classification changed since review';
  end if;
  perform public.wadup_decide_must_see(admin,'3ffe74d9-5a70-4b58-992c-35816417f6d4',false,
    'Owner requested removal from Must-See while preserving the museum and its profile.');
end $$;
