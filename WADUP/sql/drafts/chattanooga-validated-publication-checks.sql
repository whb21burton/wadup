-- Run only inside the draft's transaction on DEV. Replace its commit with this file.
do $$
declare
  fixture constant uuid:='bc62060b-f62e-4ee6-8165-9ef0f4fcc7fe';
  duplicate_fixture constant uuid:='cc62060b-f62e-4ee6-8165-9ef0f4fcc7fe';
  target jsonb:=jsonb_build_array(jsonb_build_object('id',fixture,'k','website'));
  reviewed jsonb;
  digest text;
  actual text;
begin
  insert into public.venues(id,name,city,category) values
    (fixture,'Temporary publication validation fixture','Chattanooga','restaurant'),
    (duplicate_fixture,'Temporary duplicate validation fixture','Chattanooga','restaurant');

  insert into wadup_private.regional_source_scopes(id,territory,area,role,url,origin,path_pattern,label,time_zone,profile_venue_id,branch_address,locality)
  values('test-routine-venue-publication','chattanooga','chattanooga','website_research',
    'https://sample-gallery.example/','https://sample-gallery.example','^/$','Temporary fixture','America/New_York',fixture,'3141 Sample','Chattanooga');

  insert into wadup_private.venue_research_leads(venue_id,lead_key,title,evidence,source_url,checked_on)
  values(fixture,'profile-completeness:routine:website','Verified official website','https://sample-gallery.example/',
    'https://sample-gallery.example/',(now() at time zone 'America/New_York')::date);

  select p.outcome,p.fingerprint into actual,digest from wadup_private.supervised_venue_publication(target) p;
  if actual<>'ready' or digest is null then raise exception 'Expected the dry-run candidate'; end if;
  reviewed:=jsonb_build_array(jsonb_build_object('id',fixture,'k','website','expected',digest));

  begin
    perform * from wadup_private.supervised_venue_publication(reviewed,true);
    raise exception 'Disabled gate applied a change';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('service_role','wadup_private.supervised_venue_publication(jsonb,boolean)','EXECUTE')
    or has_function_privilege('authenticated','wadup_private.supervised_venue_publication(jsonb,boolean)','EXECUTE') then
    raise exception 'Application roles must not have execution access';
  end if;

  update public.venues set is_claimed=true where id=fixture;
  select p.outcome into actual from wadup_private.supervised_venue_publication(target) p;
  if actual<>'protected_listing' then raise exception 'Claimed listing was not protected'; end if;
  update public.venues set is_claimed=false where id=fixture;

  update public.venues set website='https://sample-gallery.example/' where id=duplicate_fixture;
  select p.outcome into actual from wadup_private.supervised_venue_publication(target) p;
  if actual<>'possible_duplicate_venue' then raise exception 'Duplicate website was not held'; end if;
  update public.venues set website=null where id=duplicate_fixture;

  select p.outcome into actual
  from wadup_private.supervised_venue_publication(jsonb_build_array(jsonb_build_object('id',fixture,'k','website','expected','stale'))) p;
  if actual<>'evidence_changed_or_unapproved' then raise exception 'Stale approval was not held'; end if;

  -- Temporary gate and writes are used only for disposable fixtures in this rolled-back transaction.
  update wadup_private.supervised_venue_publication_control set enabled_until=clock_timestamp()+interval '2 minutes';
  select p.outcome into actual from wadup_private.supervised_venue_publication(reviewed,true) p;
  if actual<>'published' or not exists(select from wadup_private.supervised_venue_publication_log where venue_id=fixture and fingerprint=digest)
      or not exists(select from public.venues where id=fixture and website='https://sample-gallery.example/') then
    raise exception 'Expected scoped fixture update and audit log';
  end if;
  begin
    perform * from wadup_private.supervised_venue_publication(reviewed,true);
    raise exception 'Repeat should have been rejected';
  exception when check_violation then null;
  end;
end $$;
select 'passed' as gate, 'passed' as ownership_and_duplicate, 'passed' as provenance_and_fixture_apply;
rollback;
