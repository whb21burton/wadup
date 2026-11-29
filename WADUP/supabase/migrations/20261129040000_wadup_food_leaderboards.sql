begin;

create index rating_visits_food_area
  on public.rating_visits(specialty,user_id,venue_id) where specialty<>'';

create function wadup_private.venue_in_food_area(venue_city text,venue_state text,area_state text,area_city text)
returns boolean language sql immutable set search_path='' as $$
  select upper(btrim(venue_state)) in (
    'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME',
    'MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI',
    'SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'
  ) and (area_state is null or upper(btrim(venue_state))=upper(btrim(area_state)))
    and (area_city is null or lower(btrim(venue_city))=lower(btrim(area_city)));
$$;

create function public.wadup_food_leaderboard(food text,area_state text default null,area_city text default null)
returns table(rank_position bigint,member uuid,username text,display_name text,avatar_path text,
  rating_count integer,restaurant_count integer,earned boolean)
language sql stable security definer set search_path='' as $$
  with contributions as (
    select q.user_id,count(*)::integer as ratings,count(distinct q.venue_id)::integer as restaurants
    from wadup_private.pro_policy c
    cross join lateral wadup_private.qualifying_food_visits(c.minimum_comment_length) q
    join public.venues v on v.id=q.venue_id
    join public.profiles p on p.id=q.user_id
    where q.specialty=food and not coalesce(v.is_hidden,false) and not coalesce(p.is_suspended,false)
      and wadup_private.venue_in_food_area(v.city,v.state,area_state,area_city)
      and (area_city is null or area_state is not null)
    group by q.user_id
  )
  select row_number() over(order by c.ratings desc,c.restaurants desc,p.username,c.user_id),
    c.user_id,p.username,p.display_name,p.avatar_path,c.ratings,c.restaurants,e.earned_at is not null
  from contributions c join public.profiles p on p.id=c.user_id
  left join wadup_private.food_experts e on e.user_id=c.user_id and e.specialty=food
  order by c.ratings desc,c.restaurants desc,p.username,c.user_id limit 20;
$$;

create function public.wadup_food_top_places(member uuid,food text,area_state text default null,area_city text default null)
returns table(venue_id uuid,name text,city text,state text,lat double precision,lng double precision,
  score numeric,visits integer)
language sql stable security definer set search_path='' as $$
  select v.id,v.name,v.city,v.state,v.lat,v.lng,round(avg(r.score),2),count(*)::integer
  from public.rating_visits r join public.venues v on v.id=r.venue_id
  join public.profiles p on p.id=r.user_id
  join public.venue_food_specialties s on s.venue_id=v.id and s.specialty=r.specialty
  where r.user_id=member and r.specialty=food and r.kind='restaurant'
    and not coalesce(v.is_hidden,false) and not coalesce(p.is_suspended,false)
    and wadup_private.venue_in_food_area(v.city,v.state,area_state,area_city)
    and (area_city is null or area_state is not null)
  group by v.id
  order by avg(r.score) desc,count(*) desc,v.name,v.id limit 10;
$$;

revoke execute on function wadup_private.venue_in_food_area(text,text,text,text),
  public.wadup_food_leaderboard(text,text,text),public.wadup_food_top_places(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.wadup_food_leaderboard(text,text,text),
  public.wadup_food_top_places(uuid,text,text,text) to anon,authenticated;

commit;
