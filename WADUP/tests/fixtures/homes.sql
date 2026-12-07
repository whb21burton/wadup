-- Test only in the disposable Supabase database after the Auth fixture.
begin;
insert into auth.users (id,email,raw_user_meta_data)
values ('c6322f15-6489-4222-8808-aaa4bd43fef1','homes-fixture@example.test','{"username":"homes_fixture"}');
insert into public.venues (id,name,lat,lng)
values ('b83f2799-d00f-46db-869e-585bb171a272','Boundary fixture',0,0);

do $$
declare member uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef1';
declare fixture uuid := 'b83f2799-d00f-46db-869e-585bb171a272';
declare day_local date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if wadup_private.local_weight(member,0,0) <> 1 then raise exception 'Legacy Local flag must have no influence'; end if;
  perform public.wadup_set_home(member,1,'Fixture Primary Home',0,0,'America/New_York');
  if (select weight from public.wadup_rating_weights(fixture,array[member])) <> 3 then raise exception 'Nearby primary must count as 3x'; end if;
  if wadup_private.local_weight(member,degrees(24.99/3958.7613),0) <> 3
    or wadup_private.local_weight(member,degrees(25.01/3958.7613),0) <> 1 then
    raise exception '25-mile boundary mismatch';
  end if;
  if public.wadup_public_local(member) is distinct from true then raise exception 'Public Local badge missing'; end if;

  perform public.wadup_set_home(member,2,'Fixture Second Home',40,-120,'America/Los_Angeles');
  perform public.wadup_record_home_day(member,40,-120);
  perform public.wadup_record_home_day(member,40,-120);
  if wadup_private.second_home_progress(member,'America/Los_Angeles',now()) <> 1 then
    raise exception 'Repeating a location check must record one local date';
  end if;
  begin
    perform public.wadup_record_home_day(member,55,-120);
    raise exception 'A distant verification unexpectedly succeeded';
  exception when invalid_parameter_value then null;
  end;
  insert into wadup_private.second_home_days(user_id,local_day)
    select member,day_local-i from generate_series(1,38) i;
  insert into wadup_private.second_home_days(user_id,local_day) values(member,day_local-80);
  if wadup_private.local_weight(member,40,-120) <> 1 then raise exception '39 of 80 days must be 1x'; end if;
  insert into wadup_private.second_home_days(user_id,local_day) values(member,day_local-79);
  if wadup_private.local_weight(member,40,-120) <> 3 then raise exception '40 of 80 days must earn 3x'; end if;
  if wadup_private.second_home_progress(member,'America/Los_Angeles',now()+interval '1 day') <> 39 then
    raise exception 'Rolling window should expire the old qualification';
  end if;
  perform public.wadup_set_home(member,2,'Different Fixture Address',55,-120,'America/Los_Angeles');
  if wadup_private.second_home_progress(member,'America/Los_Angeles',now()) <> 0 then
    raise exception 'Changing the second address must clear its previous days';
  end if;
  perform public.wadup_set_home(member,1,null,null,null,null);
  if public.wadup_public_local(member) then raise exception 'Deleting the qualifying home must remove Local'; end if;
end;
$$;

set local role authenticated;
do $$
begin
  begin
    perform public.wadup_home_settings('c6322f15-6489-4222-8808-aaa4bd43fef1');
    raise exception 'An ordinary member could read private home settings';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.wadup_record_home_day('c6322f15-6489-4222-8808-aaa4bd43fef1',40,-120);
    raise exception 'An ordinary member could assign verification days';
  exception when insufficient_privilege then null;
  end;
  begin
    perform lat from wadup_private.member_homes;
    raise exception 'An ordinary member could read private coordinates';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
