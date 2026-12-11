-- DEV unscheduled official source and private arts research.
insert into wadup_private.regional_source_scopes
(id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone,profile_venue_id,branch_address,locality,branch_shared)
select 'sing-it-or-wing-it-chattanooga','chattanooga','chattanooga','website_research',
'https://singitorwingitchattanooga.com/','https://singitorwingitchattanooga.com','^/(-events/?)?$',
null,null,v.name,'America/New_York',v.id,'410 Market',v.city,false
from public.venues v where v.name='Sing It or Wing It' and v.city='Chattanooga' and v.address='410 Market St'
  and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false)
on conflict(id) do nothing;

with evidence(name, key, title, fact, url, state) as (values
 ('The Woodshop','tuesday-bluesday','Tuesday Bluesday','Weekly Tuesday 18:00–20:30 Eastern at 5500 Saint Elmo Avenue. Ticket page confirms the show window and a standard admission option with variable price; doors 17:00.','https://kickassconcerts.ticketspice.com/tuesday-bluesday','validated'),
 ('The Woodshop','forever-bluegrass','Forever Bluegrass Fridays','Weekly Friday 20:00–22:00 Eastern. Some Fridays have separately ticketed early shows. Do not combine occurrences or assign the early show the recurring ticket link.','https://kickassconcerts.ticketspice.com/foreverbluegrass','validated'),
 ('The Woodshop','thursday-soul','Scenic City Soul Night','Official calendar announces Thursdays at 20:00 Eastern. Check date-specific exceptions, including the Dec 17 announcement and inconsistent New Year heading.','https://thewoodshoplisteningroom.com/','held'),
 ('Mean Jeen’s','ordinary-happy-hours','Ordinary recurring happy hours','Mon–Fri 16:00–19:00 and Sat–Sun 12:00–19:00 Eastern. Menu lists $2 Coors, $4 wells and three named $6 cocktails. No baseline price was verified. Manually checked official page. No worker access granted.','https://www.meanjeens.com/','validated'),
 ('Mean Jeen’s','monthly-trivia-and-bingo','Monthly trivia and bingo','Stroke of Jeenius first Tuesday 19:30 Eastern; bingo last Tuesday 20:00 Eastern. End times unspecified. Manually checked official page. No worker access granted.','https://www.meanjeens.com/','validated'),
 ('Sing It or Wing It','weekday-karaoke','Weekday karaoke','Official homepage links the notice for Tuesday–Friday karaoke beginning at 14:00 Eastern. End time unspecified. Hold other weekdays pending explicit evidence.','https://singitorwingitchattanooga.com/','validated')
)
insert into wadup_private.venue_research_leads(venue_id,lead_key,title,evidence,source_url,checked_on,validation_state)
select v.id,'profile-completeness:operator:'||e.key,e.title,e.fact,e.url,date '2026-12-11',e.state
from evidence e join public.venues v on v.name=e.name and v.city='Chattanooga'
where not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false)
on conflict(venue_id,lead_key) do nothing;
