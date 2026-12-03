-- Disposable and rollback-only. Never use real account or venue identifiers.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('2a1e2d33-9ce9-4157-aaaf-0041e0000001','claims-owner@example.test','{"username":"claims_owner"}'),
 ('2a1e2d33-9ce9-4157-aaaf-0041e0000002','claims-manager@example.test','{"username":"claims_manager"}'),
 ('2a1e2d33-9ce9-4157-aaaf-0041e0000003','claims-reviewer@example.test','{"username":"claims_reviewer"}'),
 ('2a1e2d33-9ce9-4157-aaaf-0041e0000004','claims-customer@example.test','{"username":"claims_customer"}');
insert into public.admin_roles(user_id,role) values ('2a1e2d33-9ce9-4157-aaaf-0041e0000003','super_admin');
insert into public.venues(id,name,category,categories,city,state,lat,lng)
values ('2a1e2d33-9ce9-4157-aaaf-0041e0000022','Other branch of Fixture Local Kitchen','restaurant','{restaurant}','Chattanooga','TN',35.05,-85.31);

do $$
declare
  owner_id constant uuid := '2a1e2d33-9ce9-4157-aaaf-0041e0000001';
  manager constant uuid := '2a1e2d33-9ce9-4157-aaaf-0041e0000002';
  reviewer constant uuid := '2a1e2d33-9ce9-4157-aaaf-0041e0000003';
  customer constant uuid := '2a1e2d33-9ce9-4157-aaaf-0041e0000004';
  venue constant uuid := '003e0534-cfa3-4b7e-9aaa-70c56e5e5bb7';
  other constant uuid := '2a1e2d33-9ce9-4157-aaaf-0041e0000022';
  evidence constant jsonb := '{"name":"Fixture Owner","relationship":"owner","email":"claims-owner@example.test","method":"email","confirmed_email":true,"evidence":"Independently verifiable fixture authorization."}';
  note constant jsonb := '{"note":"Reviewed independent fixture authorization."}';
  claim_id uuid;
  listing_request uuid;
  listing_history uuid;
  customer_review uuid;
  listing_identity jsonb;
begin
  begin
    insert into auth.users(id,email,raw_user_meta_data) values
      (gen_random_uuid(),'legacy-owner-attempt@example.test','{"username":"legacy_attempt","account_type":"venue_owner"}');
    raise exception 'Unverified signup self-created business ownership';
  exception when invalid_parameter_value then null;
  end;
  if has_function_privilege('anon','public.wadup_business_command(uuid,text,uuid,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.wadup_business_command(uuid,text,uuid,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.wadup_business_command(uuid,text,uuid,jsonb)','EXECUTE')
    or has_table_privilege('authenticated','wadup_private.business_claims','SELECT')
    or has_table_privilege('service_role','wadup_private.business_access_audit','UPDATE') then
    raise exception 'Private business authorization grants are incorrect';
  end if;
  perform public.wadup_submit_visit_rating(owner_id,venue,'restaurant',10,'{}','History survives review');
  perform public.wadup_submit_visit_rating(manager,venue,'restaurant',9,'{}','History survives employee consent');
  perform public.wadup_submit_visit_rating(customer,venue,'restaurant',4,'{}','Customer rating');
  claim_id := (public.wadup_business_command(owner_id,'claim',venue,evidence)->>'id')::uuid;
  if jsonb_array_length(public.wadup_business_command(owner_id,'mine')->'locations')<>0 then
    raise exception 'Email confirmation granted ownership prematurely';
  end if;
  perform public.wadup_business_command(customer,'claim',venue,evidence);
  begin
    perform public.wadup_business_command(owner_id,'claim',venue,evidence);
    raise exception 'Duplicate pending claim was accepted';
  exception when unique_violation then null;
  end;
  begin
    perform public.wadup_business_command(owner_id,'approve',claim_id,note);
    raise exception 'An ordinary account approved a claim';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_business_command(reviewer,'approve',claim_id,note);
  if public.wadup_business_command(owner_id,'mine')->'locations'->0->>'role'<>'owner'
    or public.wadup_business_command(customer,'mine')->'claims'->0->>'status'<>'rejected' then
    raise exception 'Approval or competing claim state is incorrect';
  end if;
  if has_function_privilege('authenticated','public.wadup_business_listing(uuid,text,uuid,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.wadup_business_listing(uuid,text,uuid,jsonb)','EXECUTE')
    or has_table_privilege('authenticated','wadup_private.business_listings','SELECT') then
    raise exception 'Listing grants are incorrect';
  end if;
  begin
    perform public.wadup_business_listing(owner_id,'publish',other,'{"revision":0,"content":{"description":"Unauthorized"}}');
    raise exception 'Cross-location listing edit was accepted';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_business_listing(owner_id,'publish',venue,'{"revision":0,"content":{"description":"Verified details","amenities":["dog_friendly"]}}');
  update public.venues set description='Imported description' where id=venue;
  if public.wadup_business_listing(null,'public',venue)->'content'->>'description' is distinct from 'Verified details' then
    raise exception 'An imported description took precedence over a verified listing';
  end if;
  begin
    perform public.wadup_business_listing(owner_id,'publish',venue,'{"revision":0,"content":{"description":"Stale edit"}}');
    raise exception 'A stale draft overwrote the saved listing';
  exception when serialization_failure then null;
  end;
  listing_identity:=public.wadup_business_listing(owner_id,'manage',venue)->'identity';
  perform public.wadup_business_listing(owner_id,'request_identity',venue,jsonb_build_object(
    'changes',listing_identity||'{"name":"Fixture Kitchen Verified"}'::jsonb));
  listing_request:=(public.wadup_business_listing(reviewer,'manage',venue)->'requests'->0->>'id')::uuid;
  if (select name from public.venues where id=venue)<>'Fixture Local Kitchen' then
    raise exception 'An unapproved identity change altered the venue';
  end if;
  begin
    perform public.wadup_business_listing(owner_id,'approve_identity',venue,jsonb_build_object('request_id',listing_request,'reason','Unauthorized'));
    raise exception 'Owner approved a protected identity change';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_business_listing(reviewer,'approve_identity',venue,jsonb_build_object('request_id',listing_request,'reason','Reviewed test update'));
  if (select name from public.venues where id=venue)<>'Fixture Kitchen Verified' then
    raise exception 'Approved identity change was not written';
  end if;
  select id into listing_history from wadup_private.business_listing_history
    where venue_id=venue and action='approve_identity';
  perform public.wadup_business_listing(reviewer,'restore_identity',venue,jsonb_build_object('change_id',listing_history));
  if (select name from public.venues where id=venue)<>'Fixture Local Kitchen' then
    raise exception 'Administrator could not reverse an approved identity change';
  end if;
  if public.wadup_business_listing(null,'protected_import_locations',null,
    jsonb_build_object('ids',jsonb_build_array(venue,other)))->0->>'id' is distinct from venue::text then
    raise exception 'The import guard did not isolate the verified location';
  end if;
  select r.id into customer_review from public.rating_visits r where r.venue_id=venue and r.user_id=customer;
  perform public.wadup_business_listing(owner_id,'respond',venue,jsonb_build_object(
    'target_kind','visit','target_id',customer_review,'content','Thank you for the feedback'));
  perform public.wadup_business_listing(owner_id,'report',venue,jsonb_build_object(
    'target_kind','visit','target_id',customer_review,'reason','Fictional report for moderator review'));
  if public.wadup_business_listing(null,'public',venue)->'responses'->0->>'content' is distinct from 'Thank you for the feedback'
    or (select score from public.rating_visits where id=customer_review)<>4
    or exists(select 1 from jsonb_array_elements(public.wadup_business_listing(null,'public',venue)->'responses') as item(value)
      where item.value ? 'updated_by') then
    raise exception 'Public response presentation changed a score or exposed editor account information';
  end if;
  perform public.wadup_business_listing(owner_id,'publish',venue,'{"revision":1,"content":{"description":"Revised verified details"}}');
  select id into listing_history from wadup_private.business_listing_history
    where venue_id=venue and current->>'description'='Revised verified details';
  perform public.wadup_business_listing(reviewer,'restore',venue,jsonb_build_object('revision',2,'change_id',listing_history));
  if public.wadup_business_listing(null,'public',venue)->'content'->>'description' is distinct from 'Verified details' then
    raise exception 'Administrator could not restore a previous listing revision';
  end if;
  begin
    perform public.wadup_business_command(owner_id,'team',other);
    raise exception 'Permission leaked to another franchise location';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_business_command(owner_id,'invite',venue,'{"username":"claims_manager","role":"manager"}');
  if wadup_private.business_rating_conflict(venue,manager) then raise exception 'Invitation without consent changed a rating'; end if;
  perform public.wadup_business_command(manager,'accept',venue);
  if (select restaurant_weighted_rating from public.venues where id=venue)<>4 then
    raise exception 'Affiliated votes affected venue ranking';
  end if;
  if (select count(*) from public.rating_visits where venue_id=venue and user_id in (owner_id,manager,customer))<>3 then
    raise exception 'Claim or invitation removed rating history';
  end if;
  begin
    perform public.wadup_submit_visit_rating(manager,venue,'restaurant',1,'{}',null);
    raise exception 'Affiliated account could rate its own venue';
  exception when invalid_parameter_value then null;
  end;
  perform public.wadup_submit_visit_rating(manager,other,'restaurant',8,'{}',null);
  begin
    perform public.wadup_business_command(manager,'invite',venue,'{"username":"claims_customer","role":"employee"}');
    raise exception 'Manager escalated to owner';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_business_command(owner_id,'remove',venue,jsonb_build_object('member',manager));
  if jsonb_array_length(public.wadup_business_command(manager,'mine')->'locations')<>0 then
    raise exception 'Removed team member kept location access';
  end if;
  begin
    perform public.wadup_business_listing(manager,'publish',venue,'{"revision":3,"content":{}}');
    raise exception 'Removed team member kept listing edit access';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_business_command(reviewer,'suspend',claim_id,note);
  if jsonb_array_length(public.wadup_business_command(owner_id,'mine')->'locations')<>0 then
    raise exception 'Suspended business kept location access';
  end if;
  perform public.wadup_business_command(reviewer,'revoke',claim_id,note);
  if public.wadup_business_command(owner_id,'mine')->'claims'->0->>'status'<>'revoked'
    or not wadup_private.business_rating_conflict(venue,owner_id)
    or (select count(*) from wadup_private.business_access_audit where venue_id=venue)<9 then
    raise exception 'Revocation, rating recusal or audit history is incomplete';
  end if;
end;
$$;
rollback;
