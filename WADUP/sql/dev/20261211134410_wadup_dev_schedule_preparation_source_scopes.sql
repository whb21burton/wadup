-- Operator-reviewed scopes and private leads. No public listing, calendar or worker-control writes.
with reviewed(id,area,name,city,url,path_pattern,address,time_zone,branch_shared) as (values
  ('alleia-chattanooga','chattanooga','Alleia','Chattanooga','https://alleiarestaurant.com/contact/','^/(contact/?)?$','25 E Main','America/New_York',false),
  ('brick-vine-cleveland','cleveland','Brick & Vine','Cleveland','https://brickandvinepizza.com/','^/$','166 1st','America/New_York',false),
  ('lupis-cleveland','cleveland','Lupi''s Pizza Pies - Cleveland','Cleveland','https://lupi.com/','^/$','2382 North Ocoee','America/New_York',true),
  ('el-metate-soddy-daisy','soddy-daisy','El Metate - Soddy-Daisy','Soddy-Daisy','https://www.elmetatemexicanrestaurants.com/soddy-daisy/','^/soddy-daisy(/menu)?/?$','9332 Dayton','America/New_York',false)
)
insert into wadup_private.regional_source_scopes
(id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone,profile_venue_id,branch_address,locality,branch_shared)
select r.id,'chattanooga',r.area,'website_research',r.url,substring(r.url from '^https://[^/]+'),r.path_pattern,
null,null,r.name,r.time_zone,v.id,r.address,r.city,r.branch_shared
from reviewed r join public.venues v on v.name=r.name and v.city=r.city
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false)
on conflict (id) do nothing;

do $$
begin
  if (select count(*) from wadup_private.regional_source_scopes where id in ('alleia-chattanooga','brick-vine-cleveland','lupis-cleveland','el-metate-soddy-daisy') and profile_venue_id is not null and next_due is null)<>4 then
    raise exception 'Every source must resolve to one active development venue';
  end if;
end $$;

with evidence(scope,lead_key,title,fact,state) as (values
  ('alleia-chattanooga','operator:holiday-review','Holiday closures','Official contact page lists Christmas Eve, Christmas Day and New Year''s Day closures without a year. Confirm dated applicability before publishing exceptions.','held'),
  ('brick-vine-cleveland','routine:website','Official website','https://brickandvinepizza.com/','validated'),
  ('brick-vine-cleveland','routine:address','Street address','166 1st Street Northeast','validated'),
  ('brick-vine-cleveland','operator:menu-page','Official menu link','The public branch page links separate food and drink menus. Ordering and checkout are outside the source permit.','researched'),
  ('lupis-cleveland','operator:branch-contact','Cleveland location contact','2382 North Ocoee Street; +14234769464. Shared brand homepage ties these facts to Cleveland. Keep the site association branch-specific.','researched'),
  ('el-metate-soddy-daisy','routine:website','Official website','https://www.elmetatemexicanrestaurants.com/soddy-daisy/','validated'),
  ('el-metate-soddy-daisy','routine:address','Street address','9332 Dayton Pike, Suite 110','validated'),
  ('el-metate-soddy-daisy','routine:phone','Business phone','+14233323190','validated'),
  ('el-metate-soddy-daisy','operator:hours','Recurring business hours','Daily 11:00–22:00 Eastern. Holiday hours are unspecified.','validated'),
  ('el-metate-soddy-daisy','operator:menu-page','Official menu link','The location links to /soddy-daisy/menu/. Retain the link and factual venue fields only.','researched')
)
insert into wadup_private.venue_research_leads(venue_id,lead_key,title,evidence,source_url,checked_on,validation_state)
select s.profile_venue_id,'profile-completeness:'||e.lead_key,e.title,e.fact,s.url,date '2026-12-11',e.state
from evidence e join wadup_private.regional_source_scopes s on s.id=e.scope
on conflict (venue_id,lead_key) do nothing;

with evidence(name,city,source_url,fact) as (values
  ('Stevarino''s Italian Eatery','South Pittsburg','https://stevarinos.com/','The restaurant site has a broad content reuse restriction. Hold website-derived details for independent verification and keep brand imagery out of intake.'),
  ('Farm to Fork','Ringgold','https://www.farmtoforkga.com/events/','Official calendar confirms Wednesday karaoke and Thursday Singo already in DEV. Sunday karaoke and Monday trivia are leads. Automated robots endpoint returned 403; no worker scope.'),
  ('Mestizo Cocina & Cantina','Cleveland','https://tastemestizo.com/menu','Menu and Chamber match 2595 Georgetown Road NW. Website and company text still use both Mestizo and Ch’orti’ names. Hold canonical site and name change until resolved.'),
  ('Giardino','Chattanooga','https://www.giardinochattanooga.com/','Official page confirms 2503 Westside Dr, +14236482222, Sunday closed and dinner Mon–Thu 17:00–21:00, Fri–Sat 16:00–21:00 Eastern. AI crawler restrictions are explicit. Manual evidence only.'),
  ('Hennen''s','Chattanooga','https://www.hennens.net/','Official page confirms 193 Chestnut St, +14236345160, Mon–Sat 16:00–22:00 and Sun 16:00–21:00 Eastern. No worker scope because of explicit AI-crawler restrictions.'),
  ('Kenny''s','Chattanooga','https://www.kennyssandwiches.com/','Official page confirms 1251 Market St, +14234985888 and breakfast/lunch Mon–Fri 07:00–14:00, Sat–Sun 07:00–15:00 Eastern. No worker scope because of explicit AI-crawler restrictions.')
)
insert into wadup_private.venue_research_leads(venue_id,lead_key,title,evidence,source_url,checked_on,validation_state)
select v.id,'profile-completeness:operator:dec11-source-policy','Source verification hold',e.fact,e.source_url,date '2026-12-11','held'
from evidence e join public.venues v on v.name=e.name and v.city=e.city
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false)
on conflict (venue_id,lead_key) do nothing;
