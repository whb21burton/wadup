-- All sources here are manually dispatched and limited to named paths.
insert into wadup_private.regional_source_scopes (id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone) values
('dunlap-visitor-guide','chattanooga','dunlap','venue_discovery','https://www.dunlapmercantile.com/restaurants','https://www.dunlapmercantile.com','^/restaurants$',null,null,'Dunlap visitor guide leads','America/Chicago'),
('sequatchie-brewery','chattanooga','dunlap','website_research','https://www.svbrewco.com/','https://www.svbrewco.com','^/$',null,null,'Sequatchie Valley Brewing Company','America/Chicago'),
('cookie-jar-cafe','chattanooga','dunlap','website_research','https://thecookiejarcafe.com/','https://thecookiejarcafe.com','^/$',null,null,'Cookie Jar Cafe','America/Chicago'),
('sequatchie-byway-events','chattanooga','dunlap','local_events','https://sequatchievalleyscenicbyway.com/events/2026-12-12/','https://sequatchievalleyscenicbyway.com','^/(events/2026-12-12/|event/cruise-in-toy-drive-finale/)$',null,null,'Sequatchie Byway December 12 event verification','America/Chicago');
