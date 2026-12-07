begin;

insert into auth.users(id,email,raw_user_meta_data) values
  ('75b601e1-8dd5-4c8f-a32b-d44e8b711b90','expiring-home@example.test','{"username":"expiring_home"}'),
  ('e726d70c-4bff-4120-bec3-b2a826f2137d','expiry-visitor@example.test','{"username":"expiry_visitor"}');

do $$
declare member uuid := '75b601e1-8dd5-4c8f-a32b-d44e8b711b90';
declare visitor uuid := 'e726d70c-4bff-4120-bec3-b2a826f2137d';
declare venue uuid := 'c561ef6c-73b0-4dbd-aa88-9f8a09eb1b41';
declare food_rating uuid := '6c75b39d-e93f-41c5-9039-72dd63a9ccab';
declare home_zone text := 'America/Los_Angeles';
declare today date := (statement_timestamp() at time zone home_zone)::date;
declare tomorrow timestamptz := (today + 1)::timestamp at time zone home_zone;
begin
  insert into public.venues(id,name,category,lat,lng) values(venue,'Expiry fixture','restaurant',35,-85);
  insert into public.venue_food_specialties(venue_id,specialty) values(venue,'pizza');
  perform public.wadup_set_home(member,2,'Second-home fixture',35,-85,home_zone);
  insert into wadup_private.second_home_days(user_id,local_day)
    select member,today-i from generate_series(40,79) i;
  insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score)
    values(member,venue,'restaurant','',today,10),(visitor,venue,'restaurant','',today,2);

  perform public.wadup_refresh_member_ratings(member,null);
  if (select weighted_rating from public.venues where id=venue) is distinct from 8::numeric
    or (select due_at from wadup_private.second_home_rating_refreshes where member_id=member) is distinct from tomorrow then
    raise exception 'The qualifying cache or the home-local expiration deadline is incorrect';
  end if;
  if wadup_private.second_home_weight_expires(member,tomorrow) is not null
    or wadup_private.refresh_expired_second_home_ratings()<>0 then
    raise exception 'Eligibility should disappear at home-local midnight, without an early refresh';
  end if;

  -- Move only the cutoff visit before the window to simulate the rollover.
  update wadup_private.second_home_days set local_day=today-80 where user_id=member and local_day=today-79;
  update wadup_private.second_home_rating_refreshes set due_at=statement_timestamp() where member_id=member;
  perform public.wadup_refresh_member_ratings(member,'pizza');
  if not exists(select from wadup_private.second_home_rating_refreshes where member_id=member) then
    raise exception 'A food-only refresh swallowed the pending overall refresh';
  end if;
  if wadup_private.refresh_expired_second_home_ratings()<>1 then
    raise exception 'Expected one due second-home refresh';
  end if;
  if (select weighted_rating from public.venues where id=venue) is distinct from 6::numeric
    or (select weighted_rating_count from public.venues where id=venue) is distinct from 2
    or wadup_private.refresh_expired_second_home_ratings()<>0 then
    raise exception 'The due refresh must replace 3x with 1x exactly once';
  end if;

  insert into public.rating_visits(id,user_id,venue_id,kind,specialty,rating_day,score,content,photo_path)
  values(food_rating,member,venue,'restaurant','pizza',today,9,E'\t\n','test.webp');
  insert into wadup_private.food_photo_claims(fingerprint,perceptual_hash,visit_id)
    values(lpad('555',64,'0'),1::bit(64),food_rating);
  if (select rating_count from public.wadup_food_progress(member) where specialty='pizza')<>0 then
    raise exception 'A whitespace-only comment earned Pro progress';
  end if;
  update public.rating_visits set content='Crisp bottom and bright sauce.' where id=food_rating;
  if (select rating_count from public.wadup_food_progress(member) where specialty='pizza')<>1 then
    raise exception 'The numerical rating, unique photo and comment should qualify together';
  end if;
  begin
    update public.rating_visits set content=null where id=food_rating;
    raise exception 'A correction removed the qualifying written evidence';
  exception when invalid_parameter_value then null;
  end;
  update wadup_private.food_photo_claims set invalidated_at=statement_timestamp() where visit_id=food_rating;
  if (select rating_count from public.wadup_food_progress(member) where specialty='pizza')<>0 then
    raise exception 'An invalidated photo earned Pro progress';
  end if;
end;
$$;
rollback;
