-- Unscheduled exact DEV scopes for operator-supervised profile research.
with reviewed(id,area,name,city,url,path_pattern,address,time_zone,branch_shared) as (values
  ('reeko-cleveland','cleveland','Reeko''s Sushi & Thai Cuisine','Cleveland','https://www.reekosthaisushicleveland.com/','^/$','3830 Candies Creek','America/New_York',false),
  ('first-bloom-cleveland','cleveland','First Bloom Coffee & Bakery','Cleveland','https://www.firstbloomcoffee.com/','^/$','445 Church','America/New_York',false),
  ('ruddles-cleveland','cleveland','Ruddle''s Bread & Book','Cleveland','https://www.ruddlesbreadandbook.com/','^/$','241 Inman','America/New_York',false),
  ('gondolier-cleveland','cleveland','Gondolier Restaurant','Cleveland','https://gondoliertn.com/','^/$','3300 Keith','America/New_York',true),
  ('boneyard-chattanooga','chattanooga','The Boneyard','Chattanooga','https://www.boneyardbar.com/contact','^/contact/?$','26 Station','America/New_York',false),
  ('cdm-chattanooga','chattanooga','Creative Discovery Museum','Chattanooga','https://www.cdmfun.org/visit','^/visit/?$','321 Chestnut','America/New_York',false),
  ('reflection-riding-chattanooga','chattanooga','Reflection Riding Arboretum & Nature Center','Chattanooga','https://reflectionriding.org/plan-your-visit','^/(plan-your-visit|events)/?$','400 Garden','America/New_York',false),
  ('zoo-chattanooga','chattanooga','Chattanooga Zoo','Chattanooga','https://www.chattzoo.org/visit/tickets','^/visit/tickets/?$','301 North Holtzclaw','America/New_York',false)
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
      where id in ('reeko-cleveland','first-bloom-cleveland','ruddles-cleveland','gondolier-cleveland','boneyard-chattanooga','cdm-chattanooga','reflection-riding-chattanooga','zoo-chattanooga')
      and profile_venue_id is not null and next_due is null)<>8 then
    raise exception 'Every reviewed scope must match an active DEV profile';
  end if;
end $$;
