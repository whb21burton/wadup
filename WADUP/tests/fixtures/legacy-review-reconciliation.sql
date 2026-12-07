-- Disposable PostgreSQL rehearsal only. Preserve both legacy reviews and native visits.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
  ('92900000-0000-4000-8000-000000000001','rollback-review-a@example.test','{"username":"rollback_review_a"}'),
  ('92900000-0000-4000-8000-000000000002','rollback-review-b@example.test','{"username":"rollback_review_b"}'),
  ('92900000-0000-4000-8000-000000000004','rollback-review-c@example.test','{"username":"rollback_review_c"}');
insert into public.venues(id,name,category,categories,lat,lng)
values ('92900000-0000-4000-8000-000000000003','Rollback venue','restaurant','{restaurant}',35,-85);
insert into public.reviews(user_id,venue_id,overall_rating,content,created_at)
values ('92900000-0000-4000-8000-000000000001','92900000-0000-4000-8000-000000000003',7,'Before rollback','2026-12-01 17:00Z');
insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content,imported)
values
  ('92900000-0000-4000-8000-000000000001','92900000-0000-4000-8000-000000000003','restaurant','','2026-12-01',7,'Before rollback',true),
  ('92900000-0000-4000-8000-000000000001','92900000-0000-4000-8000-000000000003','restaurant','','2026-12-02',10,'Native visit',false),
  ('92900000-0000-4000-8000-000000000002','92900000-0000-4000-8000-000000000003','restaurant','','2026-12-03',9,'Native same-day visit',false);

create temp table before_rollback_reviews as
select user_id,venue_id,overall_rating,content,created_at from public.reviews;

update public.reviews set overall_rating=8,content='Edited during rollback'
where user_id='92900000-0000-4000-8000-000000000001';
insert into public.reviews(user_id,venue_id,overall_rating,content,created_at)
values
  ('92900000-0000-4000-8000-000000000002','92900000-0000-4000-8000-000000000003',6,'New legacy review with conflict','2026-12-03 17:00Z'),
  ('92900000-0000-4000-8000-000000000004','92900000-0000-4000-8000-000000000003',9,'New legacy review imported','2026-12-03 18:00Z');

create temp view rollback_review_delta as
select r.user_id,r.venue_id,'restaurant'::text as kind,''::text as specialty,
  (r.created_at at time zone 'America/New_York')::date as rating_day,
  r.overall_rating as score,r.content,r.created_at
from public.reviews r join public.venues v on v.id=r.venue_id
left join before_rollback_reviews b on (b.user_id,b.venue_id)=(r.user_id,r.venue_id)
where v.id='92900000-0000-4000-8000-000000000003'
  and (r.overall_rating,r.content,r.created_at) is distinct from (b.overall_rating,b.content,b.created_at);

do $$
declare
  applied integer;
begin
  if (select count(*) from rollback_review_delta)<>3 then
    raise exception 'Snapshot diff missed a new review or an edit with an old creation timestamp';
  end if;
  for attempt in 1..2 loop
    insert into public.rating_visits(user_id,venue_id,kind,specialty,rating_day,score,content,created_at,imported)
    select user_id,venue_id,kind,specialty,rating_day,score,content,created_at,true
    from rollback_review_delta
    on conflict(user_id,venue_id,kind,specialty,rating_day) do update
      set score=excluded.score,content=excluded.content
      where public.rating_visits.imported and public.rating_visits.photo_path is null
        and public.rating_visits.direct_food_score is null
        and (public.rating_visits.score,public.rating_visits.content) is distinct from (excluded.score,excluded.content);
    get diagnostics applied = row_count;
    if applied <> (case when attempt=1 then 2 else 0 end) then
      raise exception 'Reconciliation did not isolate the imported edit and new review or changed data on retry';
    end if;
  end loop;
  if (select count(*) from public.reviews where venue_id='92900000-0000-4000-8000-000000000003')<>3
    or (select count(*) from public.rating_visits where venue_id='92900000-0000-4000-8000-000000000003')<>4
    or not exists(select 1 from public.rating_visits where imported and content='Edited during rollback' and score=8)
    or not exists(select 1 from public.rating_visits where not imported and content='Native same-day visit' and score=9)
    or not exists(select 1 from public.rating_visits where imported and content='New legacy review imported' and score=9)
    or not exists(select 1 from public.reviews where content='New legacy review with conflict' and overall_rating=6)
  then raise exception 'Legacy review history or a native rating changed unexpectedly'; end if;
  perform wadup_private.refresh_visit_ratings('92900000-0000-4000-8000-000000000003');
  if (select weighted_rating from public.venues where id='92900000-0000-4000-8000-000000000003')<>9 then
    raise exception 'Unexpected aggregate after reconciliation';
  end if;
end $$;
rollback;
