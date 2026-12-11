-- Exact first-party scope allowlist for operator-supervised profile research.
-- Per-request authorization, robots inspection and source restrictions still apply.
with reviewed(id,area,name,city,url,path_pattern,address,time_zone,branch_shared) as (values
  ('acropolis-chattanooga','chattanooga','Acropolis Grill','Chattanooga','https://acropolisgrill.com/hamilton-place-restaurants-contact/','^/hamilton-place-restaurants-contact/?$','2213 Hamilton Place','America/New_York',false),
  ('big-chill-chattanooga','chattanooga','The Big Chill & Grill','Chattanooga','https://bigchillchatt.com/','^/((contact|events)/?)?$','103 Cherokee','America/New_York',false),
  ('songbirds-chattanooga','chattanooga','Songbirds','Chattanooga','https://venue.songbirds.org/concert-schedule/','^/(concert-schedule/?|event/(bronwyn26|triptych26|bellalam26|sloppystreettacos26)/?)$','206 W Main','America/New_York',false),
  ('big-toms-cleveland','cleveland','Big Tom''s Backyard Grill & Bar','Cleveland','https://www.bigtomsbackyardgrillandbar.com/','^/(about-us/?)?$','88 Mouse Creek','America/New_York',false),
  ('bonlife-cleveland','cleveland','Bonlife Coffee','Cleveland','https://www.bonlifecoffee.com/contact','^/(contact|faq)/?$','1807 Keith','America/New_York',false),
  ('misfit-tacos-cleveland','cleveland','Misfit Tacos','Cleveland','https://misfittacos.com/','^/(our-menu/?)?$','810 Stuart','America/New_York',false),
  ('countryside-ooltewah','chattanooga','Countryside Café','Ooltewah','https://www.countrysidecafe.net/','^/$','8223 Mahan Gap','America/New_York',false),
  ('mayfly-signal-mountain','chattanooga','Mayfly Coffee','Signal Mountain','https://www.mayflycoffee.com/','^/$','708 Mississippi','America/New_York',true)
)
insert into wadup_private.regional_source_scopes
 (id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone,profile_venue_id,branch_address,locality,branch_shared)
select r.id,'chattanooga',r.area,'website_research',r.url,substring(r.url from '^https://[^/]+'),r.path_pattern,
 null,null,r.name,r.time_zone,v.id,r.address,r.city,r.branch_shared
from reviewed r
join public.venues v on v.name=r.name and v.city=r.city
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false);

do $$
begin
  if (select count(*) from wadup_private.regional_source_scopes
      where id in ('acropolis-chattanooga','big-chill-chattanooga','songbirds-chattanooga','big-toms-cleveland','bonlife-cleveland','misfit-tacos-cleveland','countryside-ooltewah','mayfly-signal-mountain')
      and profile_venue_id is not null and next_due is null)<>8 then
    raise exception 'All eight reviewed scopes require active DEV profile matches';
  end if;
end $$;
