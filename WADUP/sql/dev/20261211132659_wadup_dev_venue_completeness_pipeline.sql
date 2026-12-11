-- DEV research pipeline metadata. No public data or publication settings change.
alter table wadup_private.venue_research_leads
  add column validation_state text not null default 'researched' check(validation_state in ('researched','validated','held'));
update wadup_private.venue_research_leads set validation_state='validated'
  where lead_key like 'profile-completeness:routine:%';
update wadup_private.venue_research_leads set validation_state='held' where lead_key in (
  'profile-completeness:desserts-2026-12-30','profile-completeness:wednesday-music',
  'profile-completeness:operator:hours-conflict','profile-completeness:operator:moved',
  'profile-completeness:operator:repair','profile-completeness:operator:sunday-hours',
  'profile-completeness:operator:school-year-hours','profile-completeness:operator:brand-identity',
  'profile-completeness:operator:rural-address'
);

create or replace function public.wadup_venue_completeness(p_actor uuid,p_after uuid)
returns table (
  id uuid, name text, city text, state text, category text, categories text[], lat double precision,
  lng double precision, has_cover boolean, gallery_count integer, has_description boolean,
  has_address boolean, has_website boolean, has_phone boolean, has_hours boolean,
  menu_count bigint, recurring_count bigint, latest_event timestamp, research jsonb
)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists (
    select 1 from public.admin_roles a join public.profiles p on p.id=a.user_id
    where a.user_id=p_actor and a.role='super_admin' and not coalesce(p.is_suspended,false)
  ) then
    raise exception 'Super admin access required' using errcode='42501';
  end if;

  return query
    select v.id,v.name,v.city,v.state,v.category,v.categories,v.lat,v.lng,
      coalesce(nullif(btrim(v.cover_photo_url),''),nullif(btrim(v.cover_photo_mobile_url),'')) is not null,
      case when jsonb_typeof(l.content->'gallery')='array' then jsonb_array_length(l.content->'gallery') else 0 end,
      nullif(btrim(v.description),'') is not null,
      nullif(btrim(v.address),'') is not null,
      nullif(btrim(v.website),'') is not null,
      nullif(btrim(v.phone),'') is not null,
      (coalesce(nullif(v.hours,'null'::jsonb),'{}'::jsonb) not in ('{}'::jsonb,'[]'::jsonb,'""'::jsonb)
       or exists(select 1 from jsonb_array_elements_text(
          case when jsonb_typeof(l.content->'hours')='array' then l.content->'hours' else '[]'::jsonb end
       ) hours(value) where nullif(btrim(hours.value),'') is not null)),
      (select count(*) from wadup_private.menu_dishes d where d.venue_id=v.id and d.archived_at is null),
      (select count(*) from public.venue_schedule_items s where s.venue_id=v.id and s.is_active and s.recurrence='weekly'
        and (s.ends_on is null or s.ends_on >= current_date-1)),
      (select max(coalesce(e.end_time,e.start_time)) from public.wadup_effective_venue_events e
        where e.venue_id=v.id and not e.canceled and coalesce(e.end_time,e.start_time)>=current_date-1),
      case when last_check.checked_on is not null or progress.leads>0 or published.fields>0 then
        jsonb_build_object('checked_on',last_check.checked_on,'recheck_on',last_check.recheck_on,
          'coverage_level',last_check.coverage_level,'evidence_flags',last_check.evidence_flags,'disposition',last_check.disposition,
          'last_evidence_on',progress.last_evidence_on,'lead_count',progress.leads,'validated_count',progress.validated,
          'published_count',published.fields,'held_count',progress.held)
      end
    from (
      select * from public.venues x where (p_after is null or x.id>p_after)
        and not coalesce(x.is_hidden,false) and not coalesce(x.is_private,false)
      order by x.id limit 400
    ) v
    left join wadup_private.business_listings l on l.venue_id=v.id
    left join lateral (
      select c.checked_on,c.recheck_on,c.coverage_level,c.evidence_flags,c.disposition
      from wadup_private.venue_research_checks c where c.venue_id=v.id order by c.checked_on desc limit 1
    ) last_check on true
    cross join lateral (
      select count(*) as fields
      from wadup_private.supervised_venue_publication_log p where p.venue_id=v.id
      and p.approved_value=case p.field when 'website' then v.website when 'address' then v.address else v.phone end
    ) published
    cross join lateral (
      select count(*) leads,max(e.checked_on) last_evidence_on,
        count(*) filter(where e.validation_state='held') held,
        count(*) filter(where e.validation_state='validated' and not exists(
          select from wadup_private.supervised_venue_publication_log p where p.venue_id=e.venue_id and p.lead_key=e.lead_key
          and p.approved_value=e.evidence and p.approved_value=case p.field when 'website' then v.website when 'address' then v.address else v.phone end
        )) validated
      from wadup_private.venue_research_leads e where e.venue_id=v.id
    ) progress
    order by v.id;
end;
$$;
