-- Approval-only DEV draft. Kept outside migrations. Do not apply to production.
begin;

create table wadup_private.supervised_venue_publication_control (
  singleton boolean primary key check(singleton),
  enabled_until timestamptz
);
insert into wadup_private.supervised_venue_publication_control values(true,null);

create table wadup_private.supervised_venue_publication_log (
  venue_id uuid not null references public.venues(id),
  field text not null check(field in ('website','address','phone')),
  lead_key text not null,
  before_value text,
  approved_value text not null,
  source_url text not null,
  fingerprint text not null,
  published_at timestamptz not null default clock_timestamp(),
  primary key(venue_id,field,fingerprint)
);
alter table wadup_private.supervised_venue_publication_control enable row level security;
alter table wadup_private.supervised_venue_publication_log enable row level security;
revoke all on wadup_private.supervised_venue_publication_control, wadup_private.supervised_venue_publication_log
  from public, anon, authenticated, service_role;

create function wadup_private.supervised_venue_publication(p_items jsonb, p_apply boolean default false)
returns table(venue_id uuid,field text,source_url text,candidate text,fingerprint text,outcome text)
language plpgsql security invoker set search_path='' as $$
declare
  row_request record;
  venue public.venues%rowtype;
  lead wadup_private.venue_research_leads%rowtype;
  scope wadup_private.regional_source_scopes%rowtype;
  guard_until timestamptz;
  previous text;
  approved_since date:=(clock_timestamp() at time zone 'America/New_York')::date-14;
begin
  if p_apply is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 25 then
    raise exception 'Expected a batch of 1–25 routine venue facts' using errcode='22023';
  end if;
  if p_apply then
    select c.enabled_until into guard_until from wadup_private.supervised_venue_publication_control c where c.singleton for update;
    if guard_until is null or guard_until<=clock_timestamp() or guard_until>clock_timestamp()+interval '1 hour' then
      raise exception 'Supervised publication is disabled' using errcode='42501';
    end if;
    -- Fail fast if a source, claim, listing, or venue is being edited concurrently.
    lock table wadup_private.venue_research_leads, wadup_private.regional_source_scopes,
      wadup_private.business_claims, wadup_private.business_listing_history in share mode nowait;
    lock table public.venues in share row exclusive mode nowait;
  end if;

  if exists(select from jsonb_to_recordset(p_items) as x(id uuid, k text, expected text)
      group by x.id,x.k having count(*)>1) then
    raise exception 'Repeated venue field in requested batch' using errcode='22023';
  end if;

  for row_request in select x.* from jsonb_to_recordset(p_items) as x(id uuid,k text,expected text) order by x.id,x.k
  loop
    venue_id:=row_request.id;
    field:=row_request.k;
    source_url:=null; candidate:=null; fingerprint:=null; outcome:=null;
    if field is null or field not in ('website','address','phone') then
      outcome:='requires_separate_review';
    else
      select v.* into venue from public.venues v where v.id=venue_id;
      if not found or coalesce(venue.is_hidden,false) or coalesce(venue.is_private,false) or coalesce(venue.regional_excluded,false) then
        outcome:='venue_ineligible';
      elsif venue.owner_id is not null or coalesce(venue.is_claimed,false)
        or exists(select from wadup_private.business_claims c where c.venue_id=venue.id and c.status='verified')
        or exists(select from wadup_private.business_listing_history h where h.venue_id=venue.id) then
        outcome:='protected_listing';
      else
        select l.* into lead from wadup_private.venue_research_leads l
        where l.venue_id=venue.id and l.lead_key='profile-completeness:routine:'||field;
        if not found or lead.checked_on<approved_since or lead.checked_on>(clock_timestamp() at time zone 'America/New_York')::date then
          outcome:='missing_or_stale_evidence';
        else
          candidate:=lead.evidence;
          source_url:=lead.source_url;
          fingerprint:=md5(jsonb_build_array(venue.id,field,lead.source_url,lead.checked_on,lead.evidence)::text);
          select s.* into scope from wadup_private.regional_source_scopes s where s.profile_venue_id=venue.id
            and s.url=lead.source_url and s.territory='chattanooga' and not s.branch_shared
            and s.locality=venue.city and nullif(s.branch_address,'') is not null;
          previous:=case field when 'website' then venue.website when 'address' then venue.address else venue.phone end;

          if not found then outcome:='source_or_branch_mismatch';
          elsif (field='website' and candidate<>scope.url)
            or (field='phone' and candidate !~ '^[+]1[2-9][0-9]{2}[2-9][0-9]{6}$')
            or (field='address' and (length(candidate)>180 or candidate !~ '^[0-9]{1,7} '
              or not starts_with(lower(candidate)||' ',lower(scope.branch_address)||' '))) then
            outcome:='unsupported_value';
          elsif (row_request.expected is not null and row_request.expected<>fingerprint)
             or (p_apply and row_request.expected is null) then outcome:='evidence_changed_or_unapproved';
          elsif nullif(btrim(previous),'') is not null then outcome:='existing_value';
          elsif exists(select from public.venues other where other.id<>venue.id and (
              (field='website' and lower(rtrim(other.website,'/'))=lower(rtrim(candidate,'/')))
              or (field='phone' and right(regexp_replace(other.phone,'[^0-9]','','g'),10)=right(candidate,10))
              or (field='address' and other.city=venue.city and lower(btrim(other.address))=lower(btrim(candidate)))
            )) then outcome:='possible_duplicate_venue';
          else
            outcome:='ready';
          end if;
        end if;
      end if;
    end if;

    if p_apply then
      if outcome<>'ready' then
        raise exception 'Publication batch held (% for % field %)',outcome,venue_id,field using errcode='23514';
      end if;
      update public.venues final
      set website=case when field='website' then candidate else final.website end,
          address=case when field='address' then candidate else final.address end,
          phone=case when field='phone' then candidate else final.phone end
      where final.id=venue.id;
      insert into wadup_private.supervised_venue_publication_log(venue_id,field,lead_key,before_value,approved_value,source_url,fingerprint)
      values(venue.id,field,lead.lead_key,previous,candidate,source_url,fingerprint);
      outcome:='published';
    end if;
    return next;
  end loop;
end $$;

revoke all on function wadup_private.supervised_venue_publication(jsonb,boolean) from public, anon, authenticated, service_role;

commit;
