begin;

-- Existing accounts keep their profile type. New owners use the same signup
-- as customers and can never auto-create a listing from Auth metadata.
create function wadup_private.reject_unverified_venue_signup() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.raw_user_meta_data->>'account_type'='venue_owner' then
    raise exception 'Use a WADUP account and submit a location claim.' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.reject_unverified_venue_signup() from public,anon,authenticated;
create trigger wadup_require_venue_claim before insert on auth.users
for each row execute function wadup_private.reject_unverified_venue_signup();
create policy wadup_no_direct_business_listing on public.venues
as restrictive for insert to anon,authenticated with check (false);

create table wadup_private.business_claims (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  applicant uuid not null references public.profiles(id) on delete cascade,
  applicant_name text not null check (char_length(btrim(applicant_name)) between 2 and 120),
  relationship text not null check (relationship in ('owner','general_manager','marketing','representative')),
  contact_email text not null check (char_length(contact_email) between 3 and 254),
  contact_phone text check (char_length(contact_phone) between 5 and 40),
  verification_method text not null check (verification_method in ('email','phone','documents','manual')),
  email_account_confirmed boolean not null default false,
  evidence text not null check (char_length(btrim(evidence)) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending','verified','rejected','revoked','suspended')),
  review_note text check (char_length(review_note) between 5 and 1000),
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index business_claim_pending on wadup_private.business_claims(venue_id,applicant) where status='pending';
create unique index business_claim_verified on wadup_private.business_claims(venue_id) where status='verified';
create index business_claim_applicant on wadup_private.business_claims(applicant,created_at desc);
create index business_claim_queue on wadup_private.business_claims(status,created_at desc,id);

create table wadup_private.business_members (
  venue_id uuid not null references public.venues(id) on delete cascade,
  member uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','manager','employee')),
  status text not null check (status in ('invited','active','revoked','suspended')),
  last_changed_by uuid not null,
  changed_at timestamptz not null default now(),
  affiliated_since timestamptz,
  primary key (venue_id,member),
  check (status<>'active' or affiliated_since is not null)
);
create index business_members_account on wadup_private.business_members(member,status);

create table wadup_private.business_access_audit (
  id bigint generated always as identity primary key,
  venue_id uuid not null,
  actor uuid not null,
  subject uuid not null,
  claim_id uuid,
  action text not null check (action in ('claim','approve','reject','revoke','suspend','invite','accept','remove','supersede')),
  role text,
  note text,
  occurred_at timestamptz not null default now()
);
create index business_access_history on wadup_private.business_access_audit(venue_id,occurred_at desc,id desc);

alter table wadup_private.business_claims enable row level security;
alter table wadup_private.business_members enable row level security;
alter table wadup_private.business_access_audit enable row level security;
revoke all on wadup_private.business_claims,wadup_private.business_members,wadup_private.business_access_audit
  from public,anon,authenticated,service_role;

create function wadup_private.business_rating_conflict(target uuid,account uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from wadup_private.business_members m
    where m.venue_id=target and m.member=account and m.affiliated_since is not null);
$$;
revoke all on function wadup_private.business_rating_conflict(uuid,uuid) from public,anon,authenticated;

create function wadup_private.reject_affiliated_rating() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- Claims and accepted invitations serialize against rating submissions on this venue.
  perform 1 from public.venues v where v.id=new.venue_id for update;
  if wadup_private.business_rating_conflict(new.venue_id,new.user_id) then
    raise exception 'Business affiliates cannot rate this location.' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.reject_affiliated_rating() from public,anon,authenticated;
create trigger business_rating_conflict before insert or update of score,venue_id,user_id on public.rating_visits
for each row execute function wadup_private.reject_affiliated_rating();

-- Server-only entry point. The API resolves actor from a verified user's token.
-- Admin actions also verify the authoritative role here inside the transaction.
create function public.wadup_business_command(actor uuid,operation text,target uuid default null,details jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  claim wadup_private.business_claims;
  venue uuid := target;
  person uuid := actor;
  employee_role text;
  next_status text;
  review_text text := btrim(details->>'note');
  result jsonb;
begin
  if not exists(select from public.profiles p where p.id=actor and not coalesce(p.is_suspended,false)) then
    raise exception 'This account cannot manage businesses.' using errcode='42501';
  end if;

  if operation in ('queue','approve','reject','revoke','suspend') and not exists(
    select from public.admin_roles a where a.user_id=actor and a.role='super_admin'
  ) then raise exception 'Super-admin access required.' using errcode='42501'; end if;

  if operation='queue' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]') into result from (
      select c.*,v.name as venue_name,v.city,v.state from wadup_private.business_claims c
      join public.venues v on v.id=c.venue_id
      where c.status=coalesce(details->>'status','pending')
        and (details->>'before' is null or (c.created_at,c.id)<((details->>'before')::timestamptz,(details->>'before_id')::uuid))
      order by c.created_at desc,c.id desc limit 50
    ) q;
    return result;
  end if;

  if operation='mine' then
    return jsonb_build_object(
      'claims',coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc) from (
        select c.id,c.status,c.created_at,c.venue_id,v.name from wadup_private.business_claims c
        join public.venues v on v.id=c.venue_id where c.applicant=actor order by c.created_at desc limit 100
      ) c),'[]'),
      'locations',coalesce((select jsonb_agg(to_jsonb(m) order by m.name,m.venue_id) from (
        select m.venue_id,m.role,m.status,v.name,v.city,v.state from wadup_private.business_members m
        join public.venues v on v.id=m.venue_id where m.member=actor and m.status in ('active','invited')
          and not coalesce(v.is_hidden,false)
      ) m),'[]'));
  end if;

  if operation in ('approve','reject','revoke','suspend') then
    select * into claim from wadup_private.business_claims c where c.id=target;
    if not found then raise exception 'Claim not found.' using errcode='P0002'; end if;
    venue := claim.venue_id;
    person := claim.applicant;
  end if;

  perform 1 from public.venues v where v.id=venue and
    (operation in ('revoke','suspend','reject') or not coalesce(v.is_hidden,false)) for update;
  if not found then raise exception 'Location not found.' using errcode='P0002'; end if;

  if operation in ('approve','reject','revoke','suspend') then
    select * into claim from wadup_private.business_claims c where c.id=target for update;
    if not found then raise exception 'Claim not found.' using errcode='P0002'; end if;
    if review_text is null or char_length(review_text) not between 5 and 1000 then
      raise exception 'Enter a review decision and its reason.' using errcode='22023';
    end if;
    if claim.applicant=actor then raise exception 'An administrator cannot review their own claim.' using errcode='42501'; end if;
    if operation in ('approve','reject') and claim.status<>'pending'
      or operation='suspend' and claim.status<>'verified'
      or operation='revoke' and claim.status not in ('verified','suspended') then
      raise exception 'This claim has already changed.' using errcode='22023';
    end if;
    next_status := case operation when 'approve' then 'verified' when 'reject' then 'rejected'
      when 'suspend' then 'suspended' else 'revoked' end;
    if operation='approve' then
      if not exists(select from public.profiles p where p.id=person and not coalesce(p.is_suspended,false))
        or exists(select from public.venues v where v.id=venue and v.owner_id is not null)
        or exists(select from wadup_private.business_claims c where c.venue_id=venue and c.status in ('verified','suspended')) then
        raise exception 'This applicant or claim is no longer eligible.' using errcode='22023';
      end if;
      insert into wadup_private.business_members(venue_id,member,role,status,last_changed_by,affiliated_since)
      values(venue,person,'owner','active',actor,now())
      on conflict (venue_id,member) do update set role='owner',status='active',last_changed_by=actor,changed_at=now(),
        affiliated_since=coalesce(business_members.affiliated_since,excluded.affiliated_since);
      with closed as (
        update wadup_private.business_claims c set status='rejected',reviewed_by=actor,reviewed_at=now(),
          review_note='A different claim was verified for this location.'
        where c.venue_id=venue and c.id<>target and c.status='pending' returning c.id,c.applicant
      )
      insert into wadup_private.business_access_audit(venue_id,actor,subject,claim_id,action)
        select venue,actor,closed.applicant,closed.id,'supersede' from closed;
      perform wadup_private.refresh_visit_ratings(venue);
    elsif operation in ('revoke','suspend') then
      update wadup_private.business_members m set status=next_status,last_changed_by=actor,changed_at=now()
      where m.venue_id=venue and m.status in ('active','invited','suspended');
    end if;
    update wadup_private.business_claims set status=next_status,review_note=review_text,
      reviewed_by=actor,reviewed_at=now() where id=target;
    insert into wadup_private.business_access_audit(venue_id,actor,subject,claim_id,action,note)
      values(venue,actor,person,target,operation,review_text);
    return jsonb_build_object('status',next_status);
  end if;

  if operation='claim' then
    if exists(select from wadup_private.business_claims c where c.venue_id=venue and c.status in ('verified','suspended'))
      or exists(select from public.venues v where v.id=venue and v.owner_id is not null) then
      raise exception 'This location already has a managed claim. Contact WADUP for an ownership transfer.' using errcode='22023';
    end if;
    insert into wadup_private.business_claims(venue_id,applicant,applicant_name,relationship,contact_email,
      contact_phone,verification_method,email_account_confirmed,evidence)
    values(venue,actor,btrim(details->>'name'),details->>'relationship',lower(btrim(details->>'email')),
      nullif(btrim(details->>'phone'),''),details->>'method',coalesce((details->>'confirmed_email')::boolean,false),
      btrim(details->>'evidence')) returning * into claim;
    insert into wadup_private.business_access_audit(venue_id,actor,subject,claim_id,action)
      values(venue,actor,actor,claim.id,operation);
    return jsonb_build_object('id',claim.id,'status',claim.status);
  end if;

  if operation in ('team','invite','remove') and not exists(
    select from wadup_private.business_members m
    where m.venue_id=venue and m.member=actor and m.role='owner' and m.status='active'
  ) then raise exception 'Location owner access required.' using errcode='42501'; end if;

  if operation='team' then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.username,m.member),'[]') into result from (
      select m.member,m.role,m.status,p.username from wadup_private.business_members m
      join public.profiles p on p.id=m.member where m.venue_id=venue and m.status in ('invited','active')
    ) m;
    return result;
  end if;

  if operation='invite' then
    employee_role := details->>'role';
    select p.id into person from public.profiles p where p.username=details->>'username'
      and not coalesce(p.is_suspended,false) and p.id<>actor;
    if person is null or employee_role is null or employee_role not in ('manager','employee') then
      raise exception 'Enter an eligible account and team role.' using errcode='22023';
    end if;
    insert into wadup_private.business_members(venue_id,member,role,status,last_changed_by)
    values(venue,person,employee_role,'invited',actor)
    on conflict (venue_id,member) do update set role=excluded.role,status='invited',last_changed_by=actor,changed_at=now()
      where business_members.status in ('revoked','invited') and business_members.role<>'owner';
    if not found then raise exception 'This account already has location access.' using errcode='22023'; end if;
  elsif operation='accept' then
    update wadup_private.business_members m set status='active',last_changed_by=actor,changed_at=now(),
      affiliated_since=coalesce(m.affiliated_since,now())
    where m.venue_id=venue and m.member=actor and m.status='invited' returning m.role into employee_role;
    if not found then raise exception 'Location invitation not found.' using errcode='P0002'; end if;
    perform wadup_private.refresh_visit_ratings(venue);
  elsif operation='remove' then
    person := (details->>'member')::uuid;
    update wadup_private.business_members m set status='revoked',last_changed_by=actor,changed_at=now()
    where m.venue_id=venue and m.member=person and m.role<>'owner' and m.status in ('active','invited')
    returning m.role into employee_role;
    if not found then raise exception 'Team member not found.' using errcode='P0002'; end if;
  else
    raise exception 'Unknown business operation.' using errcode='22023';
  end if;
  insert into wadup_private.business_access_audit(venue_id,actor,subject,action,role)
    values(venue,actor,person,operation,employee_role);
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.wadup_business_command(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_business_command(uuid,text,uuid,jsonb) to service_role;

-- Preserve review and visit history while excluding conflicts from aggregates and Pro progress.
create or replace function wadup_private.refresh_visit_ratings(target uuid) returns jsonb
language sql volatile set search_path = '' as $$
  with personal as (
    select r.user_id,r.kind,r.specialty,avg(r.score) as score
    from public.rating_visits r where r.venue_id=target and not wadup_private.business_rating_conflict(r.venue_id,r.user_id) and
      (r.specialty='' or exists(select from public.venue_food_specialties s where s.venue_id=target and s.specialty=r.specialty))
    group by r.user_id,r.kind,r.specialty
  ), weighted as (
    select p.*,wadup_private.rating_vote_weight(p.user_id,p.specialty,v.lat,v.lng) as weight
    from personal p cross join public.venues v where v.id=target
  ), community as (
    select kind,specialty,round(sum(score*weight)/sum(weight),1) as score,count(*)::integer as raters
    from weighted group by kind,specialty
  ), summary as (
    select max(score) filter(where kind='restaurant' and specialty='') as restaurant_score,
      max(raters) filter(where kind='restaurant' and specialty='') as restaurant_count,
      max(score) filter(where kind='bar' and specialty='') as bar_score,
      max(raters) filter(where kind='bar' and specialty='') as bar_count,
      coalesce(jsonb_object_agg(f.label,c.score) filter(where f.id is not null),'{}'::jsonb) as food_scores,
      coalesce(jsonb_object_agg(f.label,c.raters) filter(where f.id is not null),'{}'::jsonb) as food_counts
    from community c left join public.food_specialties f on f.id=c.specialty
  ), changed as (
    update public.venues v set
      restaurant_weighted_rating = s.restaurant_score,restaurant_rater_count = coalesce(s.restaurant_count,0),
      bar_weighted_rating = s.bar_score,bar_rater_count = coalesce(s.bar_count,0),
      weighted_rating = coalesce(s.restaurant_score,s.bar_score,0),
      weighted_rating_count = coalesce(s.restaurant_count,s.bar_count,0),
      subcategory_weighted_ratings = s.food_scores,food_rater_counts = s.food_counts
    from summary s where v.id=target
    returning v.weighted_rating,v.weighted_rating_count,v.restaurant_weighted_rating,v.restaurant_rater_count,
      v.bar_weighted_rating,v.bar_rater_count,v.subcategory_weighted_ratings,v.food_rater_counts
  )
  select to_jsonb(changed) from changed;
$$;

create or replace function wadup_private.qualifying_food_visits(minimum_comment integer)
returns table(user_id uuid,venue_id uuid,specialty text,score numeric)
language sql stable set search_path='' as $$
  select r.user_id,r.venue_id,r.specialty,r.score
  from public.rating_visits r join wadup_private.food_photo_claims p on p.visit_id=r.id
  join public.venue_food_specialties s on s.venue_id=r.venue_id and s.specialty=r.specialty
  where r.kind='restaurant' and not wadup_private.business_rating_conflict(r.venue_id,r.user_id) and not r.imported and r.score between 1 and 10
    and p.invalidated_at is null and r.photo_path is not null
    and r.content ~ '[^[:space:]]'
    and char_length(btrim(r.content))>=greatest(minimum_comment,1);
$$;

commit;
