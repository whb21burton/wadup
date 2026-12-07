begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('c6322f15-6489-4222-8808-aaa4bd43fef1','ranking-a@example.test','{"username":"ranking_alpha"}'),
 ('c6322f15-6489-4222-8808-aaa4bd43fef2','ranking-b@example.test','{"username":"ranking_beta"}');
insert into public.venues(id,name,category,city,state,lat,lng) values
 ('90000000-0000-0000-0000-000000000001','Chattanooga Pizza One','restaurant','Chattanooga','TN',35,-85),
 ('90000000-0000-0000-0000-000000000002','Chattanooga Pizza Two','restaurant','Chattanooga','TN',35,-85),
 ('90000000-0000-0000-0000-000000000003','Atlanta Pizza Three','restaurant','Atlanta','GA',33,-84);
insert into public.venue_food_specialties select id,'pizza' from public.venues where id::text like '9000%';

do $$
declare a uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef1';
declare b uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef2';
declare v1 uuid := '90000000-0000-0000-0000-000000000001';
declare v2 uuid := '90000000-0000-0000-0000-000000000002';
declare v3 uuid := '90000000-0000-0000-0000-000000000003';
begin
  insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,photo_path,content) values
    (a,v1,'restaurant','pizza','2026-01-01',10,'test-a','Airy crust'),(a,v1,'restaurant','pizza','2026-01-02',4,'test-b','Overcooked crust'),
    (a,v2,'restaurant','pizza','2026-01-01',8,null,'No photo'),
    (b,v2,'restaurant','pizza','2026-01-01',8,'test-c','Fresh sauce'),(b,v3,'restaurant','pizza','2026-01-01',7,'test-d','Spicy sauce');
  insert into wadup_private.food_photo_claims(fingerprint,perceptual_hash,visit_id)
    select lpad(to_hex(row_number() over(order by id)),64,'0'),1::bit(64),id from public.rating_visits where photo_path is not null;
  if (select member from public.wadup_food_leaderboard('pizza') where rank_position=1) is distinct from b
    or (select member from public.wadup_food_leaderboard('pizza','TN','Chattanooga') where rank_position=1) is distinct from a
    or (select count(*) from public.wadup_food_leaderboard('pizza','GA')) <> 1 then
    raise exception 'Rating geography or restaurant coverage tiebreak is incorrect';
  end if;
  if (select score from public.wadup_food_top_places(a,'pizza','TN','Chattanooga') where venue_id=v1) <> 7
    or (select count(*) from public.wadup_food_top_places(a,'pizza','GA')) <> 0 then
    raise exception 'Personal Top 10 must use personal averages and venue geography';
  end if;
end;
$$;
rollback;
