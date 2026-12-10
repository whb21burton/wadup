create function public.wadup_performer_series_page(p_from date,p_to date,p_after uuid)
returns table (
  id uuid, member uuid, venue_id uuid, title text, description text, kind text,
  starts_on date, ends_on date, weekdays integer[], start_time time, end_time time,
  ticket_url text, price_cents integer, occurrence_overrides jsonb, stage_name text,
  username text, avatar_path text, venue_name text, lat double precision, lng double precision
)
language sql stable security definer set search_path='' as $$
  select s.id,s.member,s.venue_id,s.title,s.description,s.kind,s.starts_on,s.ends_on,s.weekdays,s.start_time,
    s.end_time,s.ticket_url,s.price_cents,s.occurrence_overrides,p.stage_name,u.username,u.avatar_path,v.name,v.lat,v.lng
  from wadup_private.performances s
  join wadup_private.performer_profiles p on p.member=s.member
  join public.profiles u on u.id=s.member
  join public.venues v on v.id=s.venue_id
  where (p_after is null or s.id>p_after)
    and s.status='published' and p.status='approved' and not coalesce(u.is_suspended,false)
    and not coalesce(v.is_private,false) and not coalesce(v.is_hidden,false)
    and p_to-p_from between 0 and 62
    and ((s.starts_on<=p_to and s.ends_on>=p_from) or exists (
      select 1 from jsonb_each(s.occurrence_overrides) o
      where o.value->>'date' between p_from::text and p_to::text
        and (o.value->>'status') is distinct from 'canceled'
    ))
  order by s.id limit 400
$$;

revoke all on function public.wadup_performer_series_page(date,date,uuid) from public,anon,authenticated;
grant execute on function public.wadup_performer_series_page(date,date,uuid) to service_role;

create function public.wadup_venue_completeness(p_actor uuid,p_after uuid)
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
      (select jsonb_build_object('checked_on',c.checked_on,'recheck_on',c.recheck_on,
         'coverage_level',c.coverage_level,'evidence_flags',c.evidence_flags,'disposition',c.disposition)
       from wadup_private.venue_research_checks c where c.venue_id=v.id order by c.checked_on desc limit 1)
    from (
      select * from public.venues x where (p_after is null or x.id>p_after)
        and not coalesce(x.is_hidden,false) and not coalesce(x.is_private,false)
      order by x.id limit 400
    ) v
    left join wadup_private.business_listings l on l.venue_id=v.id
    order by v.id;
end;
$$;

revoke all on function public.wadup_venue_completeness(uuid,uuid) from public,anon,authenticated;
grant execute on function public.wadup_venue_completeness(uuid,uuid) to service_role;
