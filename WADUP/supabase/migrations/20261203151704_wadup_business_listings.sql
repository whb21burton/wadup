begin;

-- Keep verified information independent of imported venue metadata.
create table wadup_private.business_listings (
  venue_id uuid primary key references public.venues(id) on delete restrict,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  revision integer not null default 1,
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);

create table wadup_private.business_listing_history (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete restrict,
  actor uuid not null,
  action text not null check (action in ('publish','restore','approve_identity','reject_identity','restore_identity')),
  previous jsonb not null,
  current jsonb not null,
  created_at timestamptz not null default now()
);
create index business_listing_history_location on wadup_private.business_listing_history(venue_id,created_at desc,id);

create function wadup_private.apply_business_identity(target uuid, entry jsonb)
returns void language sql set search_path='' as $$
  update public.venues set name=entry->>'name',address=entry->>'address',lat=(entry->>'lat')::double precision,
    lng=(entry->>'lng')::double precision,category=entry->'categories'->>0,
    categories=array(select jsonb_array_elements_text(entry->'categories')),
    subcategory=case when entry ? 'subcategories' then entry->>'subcategory'
      when category=entry->'categories'->>0 then subcategory else null end,
    subcategories=case when jsonb_typeof(entry->'subcategories')='array'
      then array(select jsonb_array_elements_text(entry->'subcategories'))
      when entry ? 'subcategories' then null
      when categories=array(select jsonb_array_elements_text(entry->'categories')) then subcategories else null end
    where id=target
$$;
revoke all on function wadup_private.apply_business_identity(uuid,jsonb) from public,anon,authenticated,service_role;

create table wadup_private.business_identity_requests (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete restrict,
  requested_by uuid not null,
  changes jsonb not null,
  baseline jsonb not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  reason text
);
create unique index business_identity_pending on wadup_private.business_identity_requests(venue_id) where status='pending';

create table wadup_private.business_review_responses (
  venue_id uuid not null references public.venues(id) on delete cascade,
  review_kind text not null check (review_kind in ('legacy','visit')),
  review_id uuid not null,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (venue_id,review_kind,review_id)
);

create table wadup_private.business_content_reports (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  target_kind text not null check (target_kind in ('legacy','visit','photo')),
  target_id uuid not null,
  reason text not null check (char_length(trim(reason)) between 5 and 500),
  reported_by uuid not null,
  created_at timestamptz not null default now(),
  unique (venue_id,target_kind,target_id,reported_by)
);

alter table wadup_private.business_listings enable row level security;
alter table wadup_private.business_listing_history enable row level security;
alter table wadup_private.business_identity_requests enable row level security;
alter table wadup_private.business_review_responses enable row level security;
alter table wadup_private.business_content_reports enable row level security;
revoke all on wadup_private.business_listings, wadup_private.business_listing_history,
  wadup_private.business_identity_requests, wadup_private.business_review_responses,
  wadup_private.business_content_reports from public, anon, authenticated, service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('business-listing-media','business-listing-media',true,2000000,array['image/webp'])
on conflict(id) do nothing;

create function public.wadup_business_listing(actor uuid, operation text, target uuid, details jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  venue public.venues;
  member_role text;
  admin_access boolean;
  listing wadup_private.business_listings;
  request wadup_private.business_identity_requests;
  listing_change jsonb;
  identity jsonb;
  prior_identity jsonb;
  entry jsonb;
  review uuid;
  content_kind text;
begin
  if operation='protected_import_locations' then
    return coalesce((select jsonb_agg(to_jsonb(v)) from (
      select x.id,x.google_place_id from public.venues x
      where (x.id in (select value::uuid from jsonb_array_elements_text(coalesce(details->'ids','[]'::jsonb)))
        or x.google_place_id in (select value from jsonb_array_elements_text(coalesce(details->'places','[]'::jsonb))))
        and (exists(select 1 from wadup_private.business_claims c where c.venue_id=x.id and c.status='verified')
          or exists(select 1 from wadup_private.business_listing_history h where h.venue_id=x.id))
    ) v),'[]'::jsonb);
  end if;
  select * into venue from public.venues v where v.id=target and not coalesce(v.is_hidden,false);
  if not found then
    raise exception 'Location unavailable.' using errcode='P0002';
  end if;

  if operation='public' then
    if coalesce((to_jsonb(venue)->>'is_private')::boolean,false) then return null; end if;
    return jsonb_build_object(
      'lat',venue.lat,'lng',venue.lng,
      'content',(select l.content from wadup_private.business_listings l where l.venue_id=target),
      'responses',coalesce((select jsonb_agg(to_jsonb(r)) from (
        select x.review_kind,x.review_id,x.content,x.updated_at
        from wadup_private.business_review_responses x where x.venue_id=target and
          ((x.review_kind='legacy' and exists(select 1 from public.reviews v where v.venue_id=target and v.id=x.review_id)) or
           (x.review_kind='visit' and exists(select 1 from public.rating_visits v where v.venue_id=target and v.id=x.review_id and not v.imported)))
        order by x.updated_at desc,x.review_id limit 250
      ) r),'[]'::jsonb)
    );
  end if;

  if operation<>'manage' then
    select * into venue from public.venues v where v.id=target and not coalesce(v.is_hidden,false) for update;
    if not found then raise exception 'Location unavailable.' using errcode='P0002'; end if;
  end if;

  select m.role into member_role from wadup_private.business_members m
    join public.profiles p on p.id=m.member and not coalesce(p.is_suspended,false)
    where m.venue_id=target and m.member=actor and m.status='active' for share of m;
  select exists(select 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    where a.user_id=actor and a.role='super_admin' and not coalesce(p.is_suspended,false)) into admin_access;
  select * into listing from wadup_private.business_listings l where l.venue_id=target;
  identity := jsonb_build_object('name',venue.name,'address',venue.address,'lat',venue.lat,'lng',venue.lng,'categories',
    coalesce(venue.categories,array[venue.category]));
  prior_identity:=identity||jsonb_build_object('subcategory',venue.subcategory,'subcategories',venue.subcategories);

  if operation='manage' then
    if member_role is null and not admin_access then
      raise exception 'Active location access is required.' using errcode='42501';
    end if;
    return jsonb_build_object('name',venue.name,'member_role',member_role,'admin_access',admin_access,
      'content',coalesce(listing.content,'{}'::jsonb),'revision',coalesce(listing.revision,0),'identity',identity,
      'updated_at',listing.updated_at,
      'reviews',coalesce((select jsonb_agg(to_jsonb(r)) from (
        select x.*,s.content as response from (
          select id,'legacy'::text as kind,content,created_at from public.reviews where venue_id=target and nullif(trim(content),'') is not null
          union all
          select id,'visit',content,created_at from public.rating_visits where venue_id=target and not imported and nullif(trim(content),'') is not null
        ) x left join wadup_private.business_review_responses s on s.venue_id=target and s.review_kind=x.kind and s.review_id=x.id
        order by x.created_at desc,x.id limit 50
      ) r),'[]'::jsonb),
      'photos',coalesce((select jsonb_agg(to_jsonb(r)) from (
        select id,caption,created_at from public.venue_photos
        where venue_id=target order by created_at desc,id limit 50
      ) r),'[]'::jsonb),
      'requests',coalesce((select jsonb_agg(to_jsonb(r)) from (
        select x.id,x.changes,x.status,x.created_at,x.reason from wadup_private.business_identity_requests x
        where x.venue_id=target order by x.created_at desc,x.id limit 30
      ) r),'[]'::jsonb),
      'history',case when admin_access then coalesce((select jsonb_agg(to_jsonb(r)) from (
        select x.id,x.actor,x.action,x.previous,x.current,x.created_at from wadup_private.business_listing_history x
        where x.venue_id=target order by x.created_at desc,x.id limit 30
      ) r),'[]'::jsonb) else '[]'::jsonb end,
      'reports',case when admin_access then coalesce((select jsonb_agg(to_jsonb(r)) from (
        select x.id,x.target_kind,x.target_id,x.reason,x.created_at from wadup_private.business_content_reports x
        where x.venue_id=target order by x.created_at desc,x.id limit 30
      ) r),'[]'::jsonb) else '[]'::jsonb end);
  end if;

  if operation in ('restore','approve_identity','reject_identity','restore_identity') then
    if not admin_access then raise exception 'Super-admin access is required.' using errcode='42501'; end if;
  elsif coalesce(member_role,'') not in ('owner','manager') then
    raise exception 'A location owner or manager is required.' using errcode='42501';
  end if;

  if operation in ('publish','restore','attach_media','remove_media') then
    if operation='restore' then
      select h.previous into listing_change from wadup_private.business_listing_history h
        where h.id=(details->>'change_id')::uuid and h.venue_id=target and h.action in ('publish','restore');
      if not found then raise exception 'Listing revision unavailable.' using errcode='P0002'; end if;
    elsif operation='publish' then
      listing_change:=coalesce(listing.content,'{}'::jsonb)||(details->'content');
    else
      listing_change:=coalesce(listing.content,'{}'::jsonb);
      if details->>'slot'='gallery' then
        if operation='attach_media' then
          if jsonb_array_length(coalesce(listing_change->'gallery','[]'::jsonb))>=12 then
            raise exception 'A listing can have up to 12 official gallery photos.' using errcode='22023';
          end if;
          listing_change:=jsonb_set(listing_change,'{gallery}',coalesce(listing_change->'gallery','[]'::jsonb)||jsonb_build_array(details->>'path'));
        else
          listing_change:=jsonb_set(listing_change,'{gallery}',coalesce(listing_change->'gallery','[]'::jsonb)-(details->>'path'));
        end if;
      elsif operation='attach_media' then
        listing_change:=jsonb_set(listing_change,array[details->>'slot'],to_jsonb(details->>'path'));
      else
        listing_change:=listing_change-(details->>'slot');
      end if;
    end if;
    if (details->>'revision')::int is distinct from coalesce(listing.revision,0) then
      raise exception 'The listing was updated. Reload before saving.' using errcode='40001';
    end if;
    if listing_change is distinct from listing.content then
      insert into wadup_private.business_listings as l(venue_id,content,updated_by)
        values(target,listing_change,actor) on conflict(venue_id) do update set
        content=excluded.content,revision=l.revision+1,updated_by=actor,updated_at=now();
      insert into wadup_private.business_listing_history(venue_id,actor,action,previous,current)
        values(target,actor,case when operation='restore' then 'restore' else 'publish' end,
          coalesce(listing.content,'{}'::jsonb),listing_change);
    end if;
  elsif operation='request_identity' then
    listing_change:=details->'changes';
    if listing_change=identity then raise exception 'No identity changes to submit.' using errcode='22023'; end if;
    insert into wadup_private.business_identity_requests(venue_id,requested_by,changes,baseline)
      values(target,actor,listing_change,prior_identity);
  elsif operation in ('approve_identity','reject_identity') then
    select * into request from wadup_private.business_identity_requests x
      where x.id=(details->>'request_id')::uuid and x.venue_id=target and x.status='pending' for update;
    if not found then raise exception 'Pending request unavailable.' using errcode='P0002'; end if;
    if request.requested_by=actor then raise exception 'An independent administrator must decide.' using errcode='42501'; end if;
    if operation='approve_identity' then
      if prior_identity is distinct from request.baseline then
        raise exception 'Venue details changed after submission. Request an updated review.' using errcode='40001';
      end if;
      if not exists(select 1 from wadup_private.business_members m where m.venue_id=target and
        m.member=request.requested_by and m.status='active' and m.role in ('owner','manager')) then
        raise exception 'The requester no longer manages this location.' using errcode='42501';
      end if;
      entry:=request.changes;
      perform wadup_private.apply_business_identity(target,entry);
      select v.* into venue from public.venues v where v.id=target;
      entry:=entry||jsonb_build_object('subcategory',venue.subcategory,'subcategories',venue.subcategories);
    end if;
    update wadup_private.business_identity_requests set status=case when operation='approve_identity' then 'approved' else 'rejected' end,
      decided_by=actor,decided_at=now(),reason=details->>'reason' where id=request.id;
    insert into wadup_private.business_listing_history(venue_id,actor,action,previous,current)
      values(target,actor,operation,prior_identity,coalesce(entry,prior_identity));
  elsif operation='restore_identity' then
    select h.previous,h.current into listing_change,entry from wadup_private.business_listing_history h
      where h.id=(details->>'change_id')::uuid and h.venue_id=target and h.action='approve_identity';
    if not found then raise exception 'Approved identity revision unavailable.' using errcode='P0002'; end if;
    if entry is distinct from prior_identity then
      raise exception 'The venue identity has changed since this revision.' using errcode='40001';
    end if;
    perform wadup_private.apply_business_identity(target,listing_change);
    insert into wadup_private.business_listing_history(venue_id,actor,action,previous,current)
      values(target,actor,operation,entry,listing_change);
  elsif operation in ('respond','report') then
    review:=(details->>'target_id')::uuid;
    content_kind:=details->>'target_kind';
    if not ((content_kind='legacy' and exists(select 1 from public.reviews r where r.id=review and r.venue_id=target))
      or (content_kind='visit' and exists(select 1 from public.rating_visits r where r.id=review and r.venue_id=target and not r.imported))
      or (operation='report' and content_kind='photo' and exists(select 1 from public.venue_photos r where r.id=review and r.venue_id=target))) then
      raise exception 'Customer content unavailable at this location.' using errcode='P0002';
    end if;
    if operation='respond' then
      insert into wadup_private.business_review_responses as r(venue_id,review_kind,review_id,content,updated_by)
        values(target,content_kind,review,details->>'content',actor) on conflict(venue_id,review_kind,review_id) do update
        set content=excluded.content,updated_by=actor,updated_at=now();
    else
      insert into wadup_private.business_content_reports(venue_id,target_kind,target_id,reason,reported_by)
        values(target,content_kind,review,details->>'reason',actor) on conflict do nothing;
    end if;
  else
    raise exception 'Unsupported listing operation.' using errcode='22023';
  end if;
  return jsonb_build_object('saved',true);
end
$$;

revoke all on function public.wadup_business_listing(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wadup_business_listing(uuid,text,uuid,jsonb) to service_role;

commit;
