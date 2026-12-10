-- Public map inventory reads inherit venues RLS and table grants.
create index wadup_venues_visible_box_gist on public.venues using gist
  (pg_catalog.box(pg_catalog.point(lng,lat),pg_catalog.point(lng,lat)))
  where is_hidden=false and lat between -90 and 90 and lng between -180 and 180;

create function public.wadup_venues_in_bounds(
  west double precision, south double precision, east double precision, north double precision, after_id uuid default null
) returns setof public.venues
language sql stable security invoker set search_path='' as $$
  select v.* from public.venues v
  where west between -180 and 180 and east between -180 and 180
    and south between -90 and 90 and north between -90 and 90 and south<=north
    and v.is_hidden=false and v.lat between -90 and 90 and v.lng between -180 and 180
    and (after_id is null or v.id>after_id)
    and (
      (west<=east and pg_catalog.box(pg_catalog.point(v.lng,v.lat),pg_catalog.point(v.lng,v.lat))
        OPERATOR(pg_catalog.&&) pg_catalog.box(pg_catalog.point(west,south),pg_catalog.point(east,north)))
      or
      (west>east and (
        pg_catalog.box(pg_catalog.point(v.lng,v.lat),pg_catalog.point(v.lng,v.lat))
          OPERATOR(pg_catalog.&&) pg_catalog.box(pg_catalog.point(west,south),pg_catalog.point(180,north))
        or pg_catalog.box(pg_catalog.point(v.lng,v.lat),pg_catalog.point(v.lng,v.lat))
          OPERATOR(pg_catalog.&&) pg_catalog.box(pg_catalog.point(-180,south),pg_catalog.point(east,north))
      ))
    )
  order by v.id
  limit 400;
$$;

-- Search remains independent of the last map viewport. The plain-text
-- parameter avoids REST filter-grammar characters altering the search.
create function public.wadup_search_map_venues(lookup text)
returns table(id uuid,name text,city text,category text,categories text[], lat double precision,lng double precision)
language sql stable security invoker set search_path='' as $$
  select v.id,v.name,v.city,v.category,v.categories,v.lat::double precision,v.lng::double precision
  from public.venues v
  cross join (select pg_catalog.lower(pg_catalog.btrim(lookup)) as q) search
  where pg_catalog.char_length(search.q) between 1 and 100
    and v.is_hidden=false and v.lat between -90 and 90 and v.lng between -180 and 180
    and (
      pg_catalog.strpos(pg_catalog.lower(v.name),search.q)>0
      or pg_catalog.strpos(pg_catalog.lower(v.city),search.q)>0
      or pg_catalog.strpos(pg_catalog.lower(v.subcategory),search.q)>0
      or exists(
        select 1 from pg_catalog.unnest(coalesce(nullif(v.categories,'{}'),array[v.category])) as c(kind)
        where pg_catalog.strpos(case c.kind
          when 'nightlife' then 'bars & nightlife' when 'restaurant' then 'restaurants'
          when 'events' then 'events' when 'sports' then 'sports' when 'outdoors' then 'outdoors'
          when 'activities' then 'activities' when 'must-see' then 'must-see' else ''
        end,search.q)>0
      )
    )
  order by (pg_catalog.strpos(pg_catalog.lower(v.name),search.q)>0) desc,
    v.google_rating desc nulls last,v.name,v.id
  limit 8;
$$;
revoke all on function public.wadup_venues_in_bounds(double precision,double precision,double precision,double precision,uuid) from public;
revoke all on function public.wadup_search_map_venues(text) from public;
grant execute on function public.wadup_venues_in_bounds(double precision,double precision,double precision,double precision,uuid) to anon,authenticated;
grant execute on function public.wadup_search_map_venues(text) to anon,authenticated;
