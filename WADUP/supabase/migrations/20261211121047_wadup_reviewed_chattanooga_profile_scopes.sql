-- Narrow, unscheduled website research scopes for eight existing DEV profiles.
alter table wadup_private.regional_source_scopes
  add column profile_venue_id uuid references public.venues(id) on delete set null,
  add column branch_address text,
  add column locality text,
  add column branch_shared boolean not null default false;

with approved(id,area,name,city,url,path_pattern,address,time_zone,branch_shared) as (values
  ('cafe-roma-cleveland','cleveland','Café Roma','Cleveland','https://caferomatn.com/','^/$','220 North Ocoee','America/New_York',false),
  ('inman-social-cleveland','cleveland','Inman Social','Cleveland','https://www.inmansocial.com/','^/$','201 Keith Street','America/New_York',false),
  ('aubreys-cleveland','cleveland','Aubrey''s - Cleveland','Cleveland','https://aubreysrestaurants.com/cleveland/','^/cleveland(/directions)?/$','275 Ocoee Crossing','America/New_York',false),
  ('top-of-rock-jasper','jasper','Top of the Rock Restaurant & Brewery','Jasper','https://topoftherockbrewery.com/','^/$','1584 Jasper Highlands','America/Chicago',false),
  ('cortile-red-bank','chattanooga','Pizzeria Cortile','Red Bank','https://www.pizzeriacortile.com/restaurant','^/restaurant/?$','4400 Dayton','America/New_York',false),
  ('be-caffeinated-red-bank','chattanooga','Be Caffeinated','Red Bank','https://www.becaffcoffee.com/our-locations','^/our-locations/?$','3601 Dayton','America/New_York',true),
  ('local-goat-ooltewah','chattanooga','Local Goat - Ooltewah','Ooltewah','https://www.local-goat.com/locations','^/locations/?$','6108 Artesian','America/New_York',true),
  ('woodshop-chattanooga','chattanooga','The Woodshop','Chattanooga','https://thewoodshoplisteningroom.com/','^/($|about/?$)','5500 Saint Elmo','America/New_York',false)
)
insert into wadup_private.regional_source_scopes
 (id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone,profile_venue_id,branch_address,locality,branch_shared)
select a.id,'chattanooga',a.area,'website_research',a.url,substring(a.url from '^https://[^/]+'),a.path_pattern,
 null,null,a.name,a.time_zone,v.id,a.address,a.city,a.branch_shared
from approved a
join public.venues v on v.name=a.name and v.city=a.city
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false);

do $$
begin
  if (select count(*) from wadup_private.regional_source_scopes where profile_venue_id is not null and cadence_days is null)<>8 then
    raise exception 'All eight approved profiles must match active DEV inventory';
  end if;
end $$;
