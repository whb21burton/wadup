-- Private evidence and worker scopes only. Chattanooga territory remains unscheduled.
with approved(id,name,url,path_pattern,address) as (values
  ('brewhaus-chattanooga','Brewhaus','https://brewhausbar.com/','^/$','224 Frazier'),
  ('mikes-hole-in-wall','Mike''s Hole in the Wall','https://mikesholeinthewall.com/','^/($|chattanooga-northshore-mike-s-hole-in-the-wall-specials/?$)','535 Cherokee'),
  ('fiamma-chattanooga','Fiamma Pizza Company','https://fiammapizzaco.com/','^/(contact/?|about/?|menu/?)?$','405 North Market'),
  ('little-coyote-chattanooga','Little Coyote','https://littlecoyote.com/texas-style-bbq-contact','^/(texas-style-bbq-contact/?)?$','3950 Tennessee')
)
insert into wadup_private.regional_source_scopes
(id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone,profile_venue_id,branch_address,locality,branch_shared)
select a.id,'chattanooga','chattanooga','website_research',a.url,substring(a.url from '^https://[^/]+'),a.path_pattern,
null,null,v.name,'America/New_York',v.id,a.address,v.city,false
from approved a join public.venues v on v.name=a.name and v.city='Chattanooga'
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false)
on conflict (id) do nothing;

with verified(scope,lead_key,title,fact,state,url) as (values
  ('brewhaus-chattanooga','operator:hours-2026-12-11','Current official hours','Tuesday–Saturday 11 AM–9 PM, Sunday noon–5 PM, Monday explicitly closed. Existing hours protected pending reconciliation.','validated','https://brewhausbar.com/'),
  ('brewhaus-chattanooga','operator:food-and-drink-menu','Official menu availability','Separate on-site food and drink menus linked from the homepage. Retain links rather than menu images.','researched','https://brewhausbar.com/'),
  ('mikes-hole-in-wall','routine:website','Official website','https://mikesholeinthewall.com/','validated','https://mikesholeinthewall.com/'),
  ('mikes-hole-in-wall','routine:address','Venue address','535 Cherokee Boulevard','validated','https://mikesholeinthewall.com/'),
  ('mikes-hole-in-wall','routine:phone','Business phone','+14234755259','validated','https://mikesholeinthewall.com/'),
  ('mikes-hole-in-wall','operator:hours','Operating hours','Sunday–Wednesday 11 AM–midnight; Thursday–Saturday 11 AM–2 AM next day. 21+ after 7 PM.','validated','https://mikesholeinthewall.com/'),
  ('mikes-hole-in-wall','operator:tuesday-trivia','Trivia and specials','Homepage advertises trivia and recurring themed specials. The indexed dated specials page confirms December 1 trivia 7–9 PM. Hold future dates and any exceptional discount until freshly verified.','held','https://mikesholeinthewall.com/chattanooga-northshore-mike-s-hole-in-the-wall-specials'),
  ('fiamma-chattanooga','routine:website','Official website','https://fiammapizzaco.com/','validated','https://fiammapizzaco.com/'),
  ('fiamma-chattanooga','routine:address','Venue address','405 North Market Street','validated','https://fiammapizzaco.com/'),
  ('fiamma-chattanooga','routine:phone','Business phone','+14237137742','validated','https://fiammapizzaco.com/'),
  ('fiamma-chattanooga','operator:hours','Operating hours','Sunday through Thursday 11 AM–9 PM, Friday and Saturday 11 AM–10 PM Eastern.','validated','https://fiammapizzaco.com/'),
  ('little-coyote-chattanooga','routine:website','Official restaurant contact page','https://littlecoyote.com/texas-style-bbq-contact','validated','https://littlecoyote.com/texas-style-bbq-contact'),
  ('little-coyote-chattanooga','routine:phone','Business phone','+14238007483','validated','https://littlecoyote.com/texas-style-bbq-contact'),
  ('little-coyote-chattanooga','operator:kitchen-and-bar-hours','Service-dependent hours','Kitchen Mon–Thu 4–8:30 PM, Fri 4–9 PM, Sat 11:30 AM–9 PM, Sun 11:30 AM–8:30 PM Eastern. Bar opens daily at 4 PM; no general bar closing time listed.','validated','https://littlecoyote.com/texas-style-bbq-contact')
)
insert into wadup_private.venue_research_leads(venue_id,lead_key,title,evidence,source_url,checked_on,validation_state)
select s.profile_venue_id,'profile-completeness:'||v.lead_key,v.title,v.fact,v.url,date '2026-12-11',v.state
from verified v join wadup_private.regional_source_scopes s on s.id=v.scope
on conflict(venue_id,lead_key) do nothing;
