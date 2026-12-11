-- Unscheduled exact DEV scopes for operator-supervised profile research.
with reviewed(id,area,name,city,url,path_pattern,address,time_zone,branch_shared) as (values
  ('public-house-chattanooga','chattanooga','Public House','Chattanooga','https://publichousechattanooga.com/','^/(bars-in-chattanooga/?)?$','1110 Market','America/New_York',true),
  ('zaya-chattanooga','chattanooga','Zaya 1943 Korean Steakhouse','Chattanooga','https://www.zayakorean.com/','^/$','300 Cherokee','America/New_York',false),
  ('el-don-cleveland','cleveland','El Don Mexican Brunch & Dinner','Cleveland','https://eldonmexican.com/','^/(el-don-mexican-brunch--dinner/locations/?)?$','270 S Ocoee','America/New_York',false),
  ('han-thai-cleveland','cleveland','Han Thai','Cleveland','https://hanthaitogo.com/location','^/(location|about)/?$','2558 Dalton','America/New_York',false),
  ('blended-pedaler-cleveland','cleveland','Blended Pedaler','Cleveland','https://blendedpedaler.com/','^/$','170 N Ocoee','America/New_York',true),
  ('beef-obradys-ooltewah','chattanooga','Beef ''O'' Brady''s - Ooltewah','Ooltewah','https://www.beefobradys.com/ooltewah','^/ooltewah/?$','5958 Snow Hill','America/New_York',false),
  ('kantis-jasper','jasper','Kanti''s Bar & Grill','Jasper','https://www.kantisbarandgrill.com/','^/(about/?)?$','4165 Main','America/Chicago',false)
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
      where id in ('public-house-chattanooga','zaya-chattanooga','el-don-cleveland','han-thai-cleveland','blended-pedaler-cleveland','beef-obradys-ooltewah','kantis-jasper')
      and profile_venue_id is not null and next_due is null)<>7 then
    raise exception 'Every reviewed scope must match an active DEV profile';
  end if;
end $$;
