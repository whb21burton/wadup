begin;

-- Qualification is evaluated at midnight in the second home's timezone.
-- The Nth most recent qualifying date is the first one whose loss drops
-- this member below the configured threshold.
create function wadup_private.second_home_weight_expires(member uuid, as_of timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select (nth.local_day + p.window_days)::timestamp at time zone h.time_zone
  from wadup_private.member_homes h cross join wadup_private.home_policy p
  cross join lateral (
    select d.local_day
    from wadup_private.second_home_days d
    where d.user_id = h.user_id and d.slot = h.slot
      and d.local_day between (as_of at time zone h.time_zone)::date - p.window_days + 1
                          and (as_of at time zone h.time_zone)::date
    order by d.local_day desc
    offset (p.required_days - 1) rows fetch next 1 row only
  ) nth
  where h.user_id = member and h.slot = 2;
$$;

create table wadup_private.second_home_rating_refreshes (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  due_at timestamptz not null
);
create index second_home_rating_refreshes_due on wadup_private.second_home_rating_refreshes(due_at,member_id);
alter table wadup_private.second_home_rating_refreshes enable row level security;
revoke all on wadup_private.second_home_rating_refreshes from public,anon,authenticated;

create or replace function public.wadup_refresh_member_ratings(member uuid,food text default null) returns void
language plpgsql security definer set search_path='' as $$
declare target uuid;
declare deadline timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('wadup-second-home-expiry-worker',0));
  perform pg_advisory_xact_lock(hashtextextended('wadup-home:' || member::text, 0));
  for target in
    select distinct r.venue_id from public.rating_visits r
    where r.user_id=member and (food is null or r.specialty=food) order by r.venue_id
  loop
    perform 1 from public.venues v where v.id=target for update;
    perform wadup_private.refresh_visit_ratings(target);
  end loop;
  -- A specialty-only refresh must leave a due full refresh in place.
  if food is null then
    deadline := wadup_private.second_home_weight_expires(member,statement_timestamp());
    if deadline is null then
      delete from wadup_private.second_home_rating_refreshes q where q.member_id=member;
    else
      insert into wadup_private.second_home_rating_refreshes(member_id,due_at)
        values(member,deadline) on conflict(member_id) do update set due_at=excluded.due_at;
    end if;
  end if;
end;
$$;

create function wadup_private.refresh_expired_second_home_ratings()
returns integer language plpgsql set search_path='' as $$
declare member uuid;
declare processed integer := 0;
begin
  -- A single worker avoids taking venue row locks in different orders
  -- across overlapping timer runs. Busy members are retried next time.
  if not pg_try_advisory_xact_lock(hashtextextended('wadup-second-home-expiry-worker',0)) then
    return 0;
  end if;
  for member in
    select q.member_id from wadup_private.second_home_rating_refreshes q
    where q.due_at<=statement_timestamp() order by q.due_at,q.member_id limit 25
  loop
    if pg_try_advisory_xact_lock(hashtextextended('wadup-home:' || member::text,0)) and exists (
      select from wadup_private.second_home_rating_refreshes q
      where q.member_id=member and q.due_at<=statement_timestamp()
    ) then
      perform public.wadup_refresh_member_ratings(member,null);
      processed := processed + 1;
    end if;
  end loop;
  return processed;
end;
$$;
revoke execute on function wadup_private.second_home_weight_expires(uuid,timestamptz),
  wadup_private.refresh_expired_second_home_ratings() from public,anon,authenticated;

-- Bootstrap previously configured second homes once. An expired cache is
-- refreshed even when the member has no next qualification deadline.
insert into wadup_private.second_home_rating_refreshes(member_id,due_at)
select h.user_id,statement_timestamp() from wadup_private.member_homes h where h.slot=2;

update wadup_private.pro_policy set minimum_comment_length=greatest(minimum_comment_length,1);
alter table wadup_private.pro_policy alter column minimum_comment_length set default 1;
alter table wadup_private.pro_policy add check(minimum_comment_length>0);

create or replace function wadup_private.qualifying_food_visits(minimum_comment integer)
returns table(user_id uuid,venue_id uuid,specialty text,score numeric)
language sql stable set search_path='' as $$
  select r.user_id,r.venue_id,r.specialty,r.score
  from public.rating_visits r join wadup_private.food_photo_claims p on p.visit_id=r.id
  join public.venue_food_specialties s on s.venue_id=r.venue_id and s.specialty=r.specialty
  where r.kind='restaurant' and not r.imported and r.score between 1 and 10
    and p.invalidated_at is null and r.photo_path is not null
    and r.content ~ '[^[:space:]]'
    and char_length(btrim(r.content))>=greatest(minimum_comment,1);
$$;

-- Corrections can edit a qualifying written comment. Removing it would
-- silently invalidate the evidence on which an earned certificate rests.
create function wadup_private.preserve_qualifying_food_comment()
returns trigger language plpgsql set search_path='' as $$
declare comment_floor integer;
begin
  select greatest(coalesce(e.minimum_comment_length,p.minimum_comment_length),1) into comment_floor
  from wadup_private.pro_policy p left join wadup_private.food_experts e
    on e.user_id=old.user_id and e.specialty=old.specialty;
  if old.photo_path is not null and old.content ~ '[^[:space:]]' and char_length(btrim(old.content))>=comment_floor
    and (new.content is null or new.content !~ '[^[:space:]]' or char_length(btrim(new.content))<comment_floor) then
    raise exception 'Keep a written comment on this qualifying food rating.' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke execute on function wadup_private.preserve_qualifying_food_comment() from public,anon,authenticated;
create trigger preserve_qualifying_food_comment before update of content on public.rating_visits
  for each row when(old.specialty<>'' and old.content is distinct from new.content)
  execute function wadup_private.preserve_qualifying_food_comment();

-- Recheck any certificates awarded before written comments became required.
do $$
declare certificate record;
begin
  for certificate in select user_id,specialty from wadup_private.food_experts loop
    perform wadup_private.refresh_food_expert(certificate.user_id,certificate.specialty,true);
    perform public.wadup_refresh_member_ratings(certificate.user_id,certificate.specialty);
  end loop;
end;
$$;

commit;
