-- Register one manually dispatched, private Venue Discovery source for Chattanooga.
alter table wadup_private.regional_source_scopes
  drop constraint regional_source_scopes_role_check,
  add constraint regional_source_scopes_role_check
    check (role in ('website_research','local_events','maintenance','venue_discovery'));

insert into wadup_private.regional_source_scopes
  (id,territory,area,role,url,origin,path_pattern,cadence_days,next_due,label,time_zone)
values
  ('dunlap-chamber-directory','chattanooga','dunlap','venue_discovery',
   'https://www.sequatchie.com/directory/','https://www.sequatchie.com',
   '^/directory/$',null,null,'Dunlap Chamber directory leads','America/Chicago');
