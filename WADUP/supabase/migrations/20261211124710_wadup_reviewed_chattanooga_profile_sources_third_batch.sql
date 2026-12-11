-- Additional exact first-party scopes for DEV-only supervised profile research.
-- Registration does not schedule a job or waive robots or per-request source checks.
with reviewed(id,area,name,city,url,path_pattern,address,time_zone,branch_shared) as (values
  ('naan-house-cleveland','cleveland','Cleveland Naan House','Cleveland','https://naanhouseclevelandtn.com/contact/','^/contact/?$','2151 Keith Street','America/New_York',false),
  ('farmhouse-cleveland','cleveland','Farmhouse Cleveland','Cleveland','https://farmhouserestaurantcleveland.com/','^/$','2260 Harrison','America/New_York',false),
  ('mash-hops-cleveland','cleveland','Mash & Hops','Cleveland','https://www.mashandhops.com/','^/$','168 First Street','America/New_York',false),
  ('masseys-lookout-mountain','chattanooga','Massey''s Kitchen','Lookout Mountain','https://www.masseyskitchen.com/contact-us','^/(contact-us|menus)/?$','826 Scenic','America/New_York',false),
  ('steves-landing-soddy','chattanooga','Steve''s Landing Waterfront Grill','Soddy-Daisy','https://steveslandingsoddy.com/','^/$','1145 Poling','America/New_York',false),
  ('fresh-burger-soddy','chattanooga','Fresh Burger Grill - Soddy-Daisy','Soddy-Daisy','https://www.freshburgergrill.com/','^/$','8968 Dayton','America/New_York',true),
  ('chenchos-south-pittsburg','jasper','Chencho''s Cocina & Cantina','South Pittsburg','https://chenchoscocina.com/','^/$','226 S Cedar','America/Chicago',false),
  ('blue-hole-ocoee','cleveland','Blue Hole BBQ','Ocoee','https://ocoeeriverexperience.com/bbq','^/bbq/?$','130 US Highway 64','America/New_York',true),
  ('pinball-museum-chattanooga','chattanooga','Classic Arcade Pinball Museum','Chattanooga','https://www.chattanoogapinballmuseum.com/','^/$','409 Broad','America/New_York',false)
)
insert into wadup_private.regional_source_scopes
 (id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone,profile_venue_id,branch_address,locality,branch_shared)
select r.id,'chattanooga',r.area,'website_research',r.url,substring(r.url from '^https://[^/]+'),r.path_pattern,
 null,null,r.name,r.time_zone,v.id,r.address,r.city,r.branch_shared
from reviewed r join public.venues v on v.name=r.name and v.city=r.city
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false);

do $$
begin
  if (select count(*) from wadup_private.regional_source_scopes
      where id in ('naan-house-cleveland','farmhouse-cleveland','mash-hops-cleveland','masseys-lookout-mountain','steves-landing-soddy','fresh-burger-soddy','chenchos-south-pittsburg','blue-hole-ocoee','pinball-museum-chattanooga')
      and profile_venue_id is not null and next_due is null)<>9 then
    raise exception 'Every reviewed scope must match an active DEV profile';
  end if;
end $$;
