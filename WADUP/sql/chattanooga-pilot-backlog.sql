-- Read-only WADUP-DEV existing-profile backlog. Private admin use.
with inventory as (
  select id,name,city,category,
    nullif(btrim(website),'') is null as website_missing,
    nullif(btrim(address),'') is null as address_missing,
    nullif(btrim(description),'') is null as description_missing,
    hours is null or hours::text in ('{}','[]','null','""') as hours_missing
  from public.venues
  where not coalesce(is_hidden,false) and not coalesce(is_private,false)
    and not coalesce(regional_excluded,false)
), live_calendar as (
  select venue_id,
    bool_or(recurrence<>'once' and kind not in ('happy_hour','special')) as recurring,
    bool_or(kind='happy_hour') as happy_hour,
    bool_or(event_date >= (now() at time zone 'America/New_York')::date) as upcoming_dated
  from public.venue_schedule_items
  where is_active and (ends_on is null or ends_on >= (now() at time zone 'America/New_York')::date)
  group by venue_id
), evidence as (
  select venue_id,count(*) filter(where asset is null and dataset is null) as reviewed_paths
  from wadup_private.research_worker_sources group by venue_id
), queue as (
  select v.*,e.reviewed_paths,
    not coalesce(c.recurring,false) as recurring_missing,
    not coalesce(c.happy_hour,false) as happy_hour_missing,
    not coalesce(c.upcoming_dated,false) as upcoming_dated_missing
  from inventory v left join live_calendar c on c.venue_id=v.id left join evidence e on e.venue_id=v.id
)
select *,case
  when address_missing or website_missing then 'verify_identity'
  when hours_missing then 'verify_operating_hours'
  when description_missing then 'verify_description'
  else 'review_calendar_freshness'
end as next_check
from queue
order by (coalesce(reviewed_paths,0)>0) desc,(address_missing or website_missing) desc,
  hours_missing desc,description_missing desc,city,name,id;
