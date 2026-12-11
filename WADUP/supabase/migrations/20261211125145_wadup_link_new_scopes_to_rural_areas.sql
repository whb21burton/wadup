-- Route these reviewed sources through the existing rural coverage areas.
update wadup_private.regional_source_scopes
set area=case id
  when 'blue-hole-ocoee' then 'benton'
  else 'soddy-daisy'
end
where territory='chattanooga'
and id in ('blue-hole-ocoee','fresh-burger-soddy','steves-landing-soddy');
