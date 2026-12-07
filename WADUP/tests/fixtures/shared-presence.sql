begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('c6322f15-6489-4222-8808-aaa4bd43fef1','presence-a@example.test','{"username":"presence_a"}'),
 ('c6322f15-6489-4222-8808-aaa4bd43fef2','presence-b@example.test','{"username":"presence_b"}'),
 ('c6322f15-6489-4222-8808-aaa4bd43fef3','presence-c@example.test','{"username":"presence_c"}');
do $$
declare a uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef1';
declare b uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef2';
declare c uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef3';
declare venue uuid := '003e0534-cfa3-4b7e-9aaa-70c56e5e5bb7';
begin
  perform public.wadup_change_connection(a,b,'follow');
  perform public.wadup_change_connection(b,a,'follow');
  perform public.wadup_change_connection(a,c,'follow');
  perform public.wadup_change_connection(c,a,'follow');
  perform set_config('request.jwt.claim.sub',b::text,true);
  insert into public.saved_events(user_id,event_key,event_name,event_date,lat,lng,venue_id)
    values(a,'test-performance','Fictional performance',current_date,35,-85,venue);
  if exists(select from public.wadup_friend_event_attendance('test-performance')) then
    raise exception 'New event save was shared by default';
  end if;
  update public.saved_events set attendance='going',share_with_friends=true where user_id=a;
  if not exists(select from public.wadup_friend_event_attendance('test-performance') where attendance='going'
    and recently_verified_at is null) then raise exception 'Going created or omitted a separate presence signal'; end if;
  if exists(select from public.wadup_friend_presence(venue)) then raise exception 'Going created a map marker'; end if;
  begin
    perform public.wadup_verify_presence(a,venue,37,-85,10,'all','{}');
    raise exception 'Remote device location was accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.wadup_verify_presence(a,venue,35.0456,-85.3096,10,'none','{}');
  if exists(select from public.wadup_friend_presence(venue)) then raise exception 'Private verification was visible'; end if;
  perform public.wadup_verify_presence(a,venue,35.0456,-85.3096,10,'selected',array[b],'test-performance');
  if not exists(select from public.wadup_friend_presence(venue) where member=a)
    or not exists(select from public.wadup_friend_event_attendance('test-performance') where recently_verified_at is not null) then
    raise exception 'Selected friend could not see consented presence';
  end if;
  perform set_config('request.jwt.claim.sub',c::text,true);
  if exists(select from public.wadup_friend_presence(venue)) then raise exception 'An unselected friend saw presence'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  update wadup_private.member_presence set expires_at=statement_timestamp()-interval '1 second' where member=a;
  if exists(select from public.wadup_friend_presence(venue)) then raise exception 'Expired check-in was visible'; end if;
  perform public.wadup_verify_presence(a,venue,35.0456,-85.3096,10,'all','{}');
  perform public.wadup_end_presence(a);
  if exists(select from public.wadup_friend_presence(venue)) then raise exception 'Ended check-in was visible'; end if;
  perform public.wadup_verify_presence(a,venue,35.0456,-85.3096,10,'all','{}');
  perform public.wadup_change_connection(a,b,'block');
  if exists(select from public.wadup_friend_presence(venue))
    or exists(select from public.wadup_friend_event_attendance('test-performance')) then
    raise exception 'Blocked friend could still see presence or attendance';
  end if;
  if (select count(*) from public.checkins where user_id=a) <> 1 then raise exception 'Verifications duplicated history'; end if;
end;
$$;
set local role authenticated;
do $$
begin
  begin
    perform * from wadup_private.member_presence;
    raise exception 'Ordinary account queried raw presence';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.wadup_verify_presence('c6322f15-6489-4222-8808-aaa4bd43fef1','003e0534-cfa3-4b7e-9aaa-70c56e5e5bb7',35,-85,10,'all','{}');
    raise exception 'Ordinary account could spoof privileged verification';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
