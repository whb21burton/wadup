begin;
insert into auth.users(id,email,raw_user_meta_data) values
  ('c6322f15-6489-4222-8808-aaa4bd43fef1','local-rating@example.test','{"username":"local_rating_fixture"}'),
  ('c6322f15-6489-4222-8808-aaa4bd43fef2','visitor-rating@example.test','{"username":"visitor_rating_fixture"}');
insert into public.venues(id,name,categories,lat,lng)
select ('80000000-0000-0000-0000-00000000000'||i)::uuid,'Dual venue '||i,array['restaurant','nightlife'],35,-85
from generate_series(1,4) i;
insert into public.venue_food_specialties values('80000000-0000-0000-0000-000000000001','burgers');

do $$
declare local_user uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef1';
declare visitor uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef2';
declare first_venue uuid := '80000000-0000-0000-0000-000000000001';
declare fourth_venue uuid := '80000000-0000-0000-0000-000000000004';
declare today date := (statement_timestamp() at time zone 'America/New_York')::date;
declare result jsonb;
declare i integer;
declare scope text;
begin
  perform public.wadup_set_home(local_user,1,'Fixture Address',35,-85,'America/New_York');
  insert into public.admin_roles(user_id,role) values(visitor,'super_admin');
  perform public.wadup_submit_visit_rating(local_user,first_venue,'restaurant',8,'{"burgers":4}','Fresh food');
  perform public.wadup_submit_visit_rating(local_user,first_venue,'restaurant',10,'{"burgers":6}','Updated food review');
  if (select count(*) from public.rating_visits where user_id=local_user) <> 2 then raise exception 'Same-day corrections duplicated a rating'; end if;
  insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score)
  select local_user,first_venue,'restaurant','burgers',today-days_ago,8 from generate_series(1,4) days_ago;
  perform public.wadup_submit_visit_rating(visitor,first_venue,'restaurant',2,'{"burgers":10}',null);
  result := public.wadup_submit_visit_rating(visitor,first_venue,'bar',3,'{}',null);
  if (result->>'restaurant_weighted_rating')::numeric <> 8
    or (result->>'bar_weighted_rating')::numeric <> 3
    or (result->'subcategory_weighted_ratings'->>'Burgers')::numeric <> 8.2
    or (result->'food_rater_counts'->>'Burgers')::integer <> 2 then
    raise exception 'Repeat averaging or scope separation failed: %',result;
  end if;
  begin
    perform public.wadup_submit_visit_rating(visitor,first_venue,'restaurant',null,'{"pizza":10}',null);
    raise exception 'An unassigned specialty was accepted';
  exception when invalid_parameter_value then null;
  end;
  foreach scope in array array['restaurant','bar'] loop
    for i in 1..3 loop
      perform public.wadup_submit_visit_rating(local_user,('80000000-0000-0000-0000-00000000000'||i)::uuid,scope,8,'{}',null);
    end loop;
    begin
      perform public.wadup_submit_visit_rating(local_user,fourth_venue,scope,9,'{}',null);
      raise exception 'Fourth same-day venue accepted in %',scope;
    exception when invalid_parameter_value then null;
    end;
    perform public.wadup_submit_visit_rating(local_user,first_venue,scope,9,'{}','Correction after daily limit');
  end loop;
end;
$$;

set local role authenticated;
do $$
begin
  begin
    update public.rating_visits set score=10;
    raise exception 'Ordinary account could write directly to rating visits';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.wadup_submit_visit_rating('c6322f15-6489-4222-8808-aaa4bd43fef1',
      '80000000-0000-0000-0000-000000000001','restaurant',10,'{}',null);
    raise exception 'Ordinary account could bypass rating endpoint';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
