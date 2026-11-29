begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('684abe2d-a021-4824-81aa-75b4e5019c24','expert-fixture@example.test','{"username":"expert_fixture"}');
insert into public.venues(id,name,category,lat,lng)
select lpad(to_hex(i),32,'0')::uuid, 'Expert fixture venue '||i,'restaurant',35,-85
from generate_series(1,50) i;
insert into public.venue_food_specialties(venue_id,specialty)
select id,'pizza' from public.venues where name like 'Expert fixture venue %';

do $$
declare member uuid := '684abe2d-a021-4824-81aa-75b4e5019c24';
declare target uuid;
declare i integer;
begin
  perform public.wadup_set_home(member,1,'Fixture Primary',35,-85,'America/New_York');
  for i in 1..100 loop
    target := lpad(to_hex(i+100),32,'0')::uuid;
    insert into public.rating_visits(id,user_id,venue_id,kind,specialty,rating_day,score,content,photo_path)
    values(target,member,lpad(to_hex((i+1)/2),32,'0')::uuid,'restaurant','pizza',date '2026-01-01'+i,8,'Place-specific notes',
      member::text||'/'||target::text||'.webp');
    insert into wadup_private.food_photo_claims(fingerprint,perceptual_hash,visit_id)
    values(lpad(to_hex(i),64,'0'),i::bit(64),target);
    if i=99 then
      perform wadup_private.refresh_food_expert(member,'pizza');
      if (select earned from public.wadup_food_progress(member) p where p.specialty='pizza') then
        raise exception '99 ratings earned Pro early';
      end if;
    end if;
  end loop;
  perform wadup_private.refresh_food_expert(member,'pizza');
  if not exists(select from public.wadup_food_progress(member) p where p.specialty='pizza'
    and rating_count=100 and restaurant_count=50 and earned) then raise exception 'Pro qualification failed'; end if;
  if wadup_private.rating_vote_weight(member,'pizza',35,-85)<>5
    or wadup_private.rating_vote_weight(member,'pizza',43,-71)<>5
    or wadup_private.rating_vote_weight(member,'burgers',35,-85)<>3
    or wadup_private.rating_vote_weight(member,'',43,-71)<>1 then
    raise exception 'Pro vote weight stacked or crossed rating types';
  end if;
  update wadup_private.pro_policy set minimum_comment_length=80;
  if not (select earned from public.wadup_food_progress(member) p where p.specialty='pizza') then
    raise exception 'A policy change erased already earned Pro status';
  end if;
  begin
    perform public.wadup_attach_food_photo(member,target,lpad('100',64,'0'),lpad('1',64,'0'),
      member::text||'/'||target::text||'.webp');
    raise exception 'A visually matching photo was accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.wadup_invalidate_food_photo(target);
  if (select earned from public.wadup_food_progress(member) p where p.specialty='pizza') then
    raise exception 'Invalidated qualifying photo failed to revoke insufficient Pro status';
  end if;
end;
$$;
rollback;
