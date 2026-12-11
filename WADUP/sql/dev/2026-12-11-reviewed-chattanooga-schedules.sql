begin;
-- Approved named batch. Execute only in WADUP-DEV inside an explicit transaction.
create table if not exists wadup_private.supervised_schedule_publication_log (
  batch text not null, venue_id uuid not null references public.venues(id), kind text not null check(kind in ('hours','series','event')),
  item_key text not null, row_id uuid not null, source_url text not null, evidence_on date not null, before_value jsonb, after_value jsonb not null,
  published_at timestamptz not null default clock_timestamp(), rolled_back_at timestamptz,
  primary key(batch,venue_id,kind,item_key)
);
alter table wadup_private.supervised_schedule_publication_log enable row level security;
revoke all on wadup_private.supervised_schedule_publication_log from public,anon,authenticated,service_role;
lock table public.venues, public.venue_schedule_items, public.venue_events, wadup_private.research_series
  in share row exclusive mode nowait;
lock table wadup_private.business_claims, wadup_private.business_listings, wadup_private.business_listing_history,
  wadup_private.venue_research_leads, wadup_private.regional_source_scopes, public.venue_event_corrections,
  public.venue_event_schedule, public.venue_schedule in share mode nowait;

do $$
declare
  published_batch constant text := '2026-12-11-reviewed-chattanooga-schedules';
  verified_on constant date := date '2026-12-11';
  r record;
  repeat_row public.venue_schedule_items;
  show_row public.venue_events;
  written_id uuid;
  resulting jsonb;
  start_day date := (clock_timestamp() at time zone 'America/New_York')::date;
begin
  if start_day not between verified_on and verified_on+2 or exists(
    select from wadup_private.supervised_schedule_publication_log where batch=published_batch
  ) then raise exception 'Expired or already executed schedule batch'; end if;
  for r in select * from (values
  ('e6744785-52e5-48eb-b5e1-7011df7d1f42'::uuid,'Zaya 1943 Korean Steakhouse','Chattanooga','hours','opening-hours','https://www.zayakorean.com/','profile-completeness:operator:split-hours','{"research_version":1,"time_zone":"America/New_York","weekly":["11:30 AM – 2:30 PM, 5:00 PM – 10:00 PM",null,"5:00 PM – 10:00 PM","5:00 PM – 10:00 PM","5:00 PM – 10:00 PM","11:30 AM – 2:30 PM, 5:00 PM – 10:00 PM","11:30 AM – 2:30 PM, 5:00 PM – 10:00 PM"],"exceptions":{}}'::jsonb),
  ('663d2cca-39e8-4c3f-bede-ff9930e0db90'::uuid,'Café Roma','Cleveland','hours','opening-hours','https://caferomatn.com/',null,'{"research_version":1,"time_zone":"America/New_York","weekly":["Closed","11:00 AM – 2:00 PM, 5:00 PM – 9:00 PM","11:00 AM – 2:00 PM, 5:00 PM – 9:00 PM","11:00 AM – 2:00 PM, 5:00 PM – 9:00 PM","11:00 AM – 2:00 PM, 5:00 PM – 9:00 PM","11:00 AM – 2:00 PM, 5:00 PM – 9:00 PM","5:00 PM – 9:00 PM"],"exceptions":{}}'::jsonb),
  ('fef498ce-95cd-4f3b-b484-9f008cdeea9f'::uuid,'Countryside Café','Ooltewah','hours','opening-hours','https://www.countrysidecafe.net/','profile-completeness:hours','{"research_version":1,"time_zone":"America/New_York","weekly":["10:30 AM – 2:30 PM","Closed","10:30 AM – 9:00 PM","10:30 AM – 9:00 PM","10:30 AM – 9:00 PM","10:30 AM – 9:00 PM","10:30 AM – 9:00 PM"],"exceptions":{"2026-12-24":"7:00 AM – 11:00 AM","2026-12-25":"Closed","2026-12-26":"Closed","2026-12-27":"Closed","2026-12-28":"Closed","2026-12-31":"10:30 AM – 6:00 PM"}}'::jsonb),
  ('a9ab6046-0ba1-4627-8238-b9768dfdebe4'::uuid,'El Metate - Soddy-Daisy','Soddy-Daisy','hours','opening-hours','https://www.elmetatemexicanrestaurants.com/soddy-daisy/','profile-completeness:operator:hours','{"research_version":1,"time_zone":"America/New_York","weekly":["11:00 AM – 10:00 PM","11:00 AM – 10:00 PM","11:00 AM – 10:00 PM","11:00 AM – 10:00 PM","11:00 AM – 10:00 PM","11:00 AM – 10:00 PM","11:00 AM – 10:00 PM"],"exceptions":{}}'::jsonb),
  ('87ec4d5d-4411-45e9-ba1a-034bdde49550'::uuid,'Mean Jeen’s','Chattanooga','series','weekday-happy-hour','https://www.meanjeens.com/','profile-completeness:operator:ordinary-happy-hours','{"title":"Weekday happy hour","kind":"happy_hour","weekdays":[1,2,3,4,5],"month_ordinals":[],"start_time":"16:00","end_time":"19:00","description":"Advertised prices: $2 Coors, $4 wells and $6 for select cocktails."}'::jsonb),
  ('87ec4d5d-4411-45e9-ba1a-034bdde49550'::uuid,'Mean Jeen’s','Chattanooga','series','weekend-happy-hour','https://www.meanjeens.com/','profile-completeness:operator:ordinary-happy-hours','{"title":"Weekend happy hour","kind":"happy_hour","weekdays":[0,6],"month_ordinals":[],"start_time":"12:00","end_time":"19:00","description":"Advertised prices: $2 Coors, $4 wells and $6 for select cocktails."}'::jsonb),
  ('87ec4d5d-4411-45e9-ba1a-034bdde49550'::uuid,'Mean Jeen’s','Chattanooga','series','stroke-of-jeenius','https://www.meanjeens.com/','profile-completeness:operator:monthly-trivia-and-bingo','{"title":"Stroke of Jeenius","kind":"trivia","weekdays":[2],"month_ordinals":[1],"start_time":"19:30","end_time":null,"description":"Trivia hosted by Scuba Steve."}'::jsonb),
  ('87ec4d5d-4411-45e9-ba1a-034bdde49550'::uuid,'Mean Jeen’s','Chattanooga','series','monthly-bingo','https://www.meanjeens.com/','profile-completeness:operator:monthly-trivia-and-bingo','{"title":"Bingo","kind":"game_night","weekdays":[2],"month_ordinals":[-1],"start_time":"20:00","end_time":null,"description":""}'::jsonb),
  ('0602885c-2dee-4ff7-afbc-d9a9012e4ce4'::uuid,'The Woodshop','Chattanooga','series','tuesday-bluesday','https://kickassconcerts.ticketspice.com/tuesday-bluesday','profile-completeness:operator:tuesday-bluesday','{"title":"Tuesday Bluesday","kind":"live_music","weekdays":[2],"month_ordinals":[],"start_time":"18:00","end_time":"20:30","description":"Doors at 5:00 PM."}'::jsonb),
  ('0602885c-2dee-4ff7-afbc-d9a9012e4ce4'::uuid,'The Woodshop','Chattanooga','series','forever-bluegrass','https://kickassconcerts.ticketspice.com/foreverbluegrass','profile-completeness:operator:forever-bluegrass','{"title":"Forever Bluegrass Fridays","kind":"live_music","weekdays":[5],"month_ordinals":[],"start_time":"20:00","end_time":"22:00","description":"An earlier concert may have its own ticket."}'::jsonb),
  ('df80232b-87cc-419a-88d5-1f565d2930af'::uuid,'Sing It or Wing It','Chattanooga','series','weekday-karaoke','https://singitorwingitchattanooga.com/','profile-completeness:operator:weekday-karaoke','{"title":"Weekday karaoke","kind":"karaoke","weekdays":[2,3,4,5],"month_ordinals":[],"start_time":"14:00","end_time":null,"description":""}'::jsonb),
  ('4352828a-d448-4e40-9827-94942784e5ff'::uuid,'Songbirds','Chattanooga','event','bronwyn26','https://venue.songbirds.org/event/bronwyn26/','profile-completeness:bronwyn-2026-12-12','{"title":"Bronwyn w/ Camden Smith","event_type":"live_music","start_time":"2026-12-12T19:00:00","ticket_url":"https://eventim.us/bronwyn26"}'::jsonb),
  ('4352828a-d448-4e40-9827-94942784e5ff'::uuid,'Songbirds','Chattanooga','event','triptych26','https://venue.songbirds.org/event/triptych26/','profile-completeness:triptych-2026-12-18','{"title":"Triptych EP Release Party","event_type":"live_music","start_time":"2026-12-18T19:00:00","ticket_url":"https://eventim.us/triptych26"}'::jsonb),
  ('4352828a-d448-4e40-9827-94942784e5ff'::uuid,'Songbirds','Chattanooga','event','bellalam26','https://venue.songbirds.org/event/bellalam26/','profile-completeness:bella-lam-2026-12-19','{"title":"Bella Lam & The Boys: A Hometown Christmas","event_type":"live_music","start_time":"2026-12-19T19:00:00","ticket_url":"https://eventim.us/bellalam26"}'::jsonb)
  ) as approved(venue_id,venue_name,city,kind,item_key,url,lead_key,payload)
  loop
    if r.kind='event' and (r.payload->>'start_time')::timestamp <= clock_timestamp() at time zone 'America/New_York' then
      continue;
    end if;
    if not exists(select from public.venues v where v.id=r.venue_id and v.name=r.venue_name and v.city=r.city
        and not coalesce(v.is_hidden,false) and not coalesce(v.is_private,false) and not coalesce(v.regional_excluded,false)
        and v.owner_id is null and not coalesce(v.is_claimed,false))
      or exists(select from wadup_private.business_claims where venue_id=r.venue_id and status='verified')
      or exists(select from wadup_private.business_listings where venue_id=r.venue_id)
      or exists(select from wadup_private.business_listing_history where venue_id=r.venue_id)
    then raise exception 'Protected or changed location: %', r.venue_name; end if;
    if (r.lead_key is not null and not exists(
      select from wadup_private.venue_research_leads l where l.venue_id=r.venue_id and l.lead_key=r.lead_key
        and l.source_url=r.url and l.checked_on=verified_on and l.validation_state in ('researched','validated')
    )) or (r.lead_key is null and not exists(
      select from wadup_private.regional_source_scopes s where s.profile_venue_id=r.venue_id and s.url=r.url
    )) then raise exception 'Missing, changed or held source for %', r.item_key; end if;

    if r.kind='hours' then
      if exists(select from public.venue_schedule where venue_id=r.venue_id) then
        raise exception 'Legacy hours present for %', r.venue_name;
      end if;
      if r.venue_name='Countryside Café' and (select count(*) from wadup_private.venue_research_leads
        where venue_id=r.venue_id and source_url=r.url and checked_on=verified_on and validation_state<>'held'
        and lead_key in ('profile-completeness:christmas-eve-2026','profile-completeness:holiday-close-2026','profile-completeness:nye-2026'))<>3
      then raise exception 'Missing dated exceptions'; end if;
      update public.venues set hours=r.payload where id=r.venue_id and hours is null returning id,hours into written_id,resulting;
      if not found then raise exception 'Existing hours for %', r.venue_name; end if;
    elsif r.kind='series' then
      repeat_row:=jsonb_populate_record(null::public.venue_schedule_items,r.payload);
      if exists(select from wadup_private.research_series s where s.venue_id=r.venue_id
        and (s.series_key=r.item_key or (s.original_kind=repeat_row.kind and (s.owner_changed_at is not null or s.withdrawn_at is not null))))
        or exists(select from public.venue_schedule_items s where s.venue_id=r.venue_id and
          (lower(btrim(s.title))=lower(btrim(repeat_row.title)) or
           (s.kind=repeat_row.kind and s.weekdays && repeat_row.weekdays and s.start_time is not distinct from repeat_row.start_time)))
        or exists(select from public.venue_event_schedule s where s.venue_id=r.venue_id and s.event_type=repeat_row.kind
          and s.day_of_week=any(repeat_row.weekdays) and s.start_time=repeat_row.start_time)
        or exists(select from public.venue_events e where e.venue_id=r.venue_id and lower(btrim(e.title))=lower(btrim(repeat_row.title)))
      then raise exception 'Existing identity, activity or owner correction for %',r.item_key; end if;
      insert into public.venue_schedule_items as s (venue_id,title,kind,weekdays,month_ordinals,start_time,end_time,
        description,source_url,starts_on,verified_at)
      values(r.venue_id,repeat_row.title,repeat_row.kind,repeat_row.weekdays,repeat_row.month_ordinals,
        repeat_row.start_time,repeat_row.end_time,repeat_row.description,r.url,start_day,clock_timestamp())
      returning s.id,to_jsonb(s) into written_id,resulting;
      insert into wadup_private.research_series(venue_id,series_key,schedule_id,original_kind,original_source_url)
      values(r.venue_id,r.item_key,written_id,repeat_row.kind,r.url);
    else
      show_row:=jsonb_populate_record(null::public.venue_events,r.payload);
      if exists(select from public.venue_events e left join public.venue_event_corrections c on c.event_id=e.id
        where e.venue_id=r.venue_id and (e.start_time=show_row.start_time or e.ticket_url=show_row.ticket_url
          or c.patch->>'start_time' in (show_row.start_time::text,to_char(show_row.start_time,'YYYY-MM-DD"T"HH24:MI:SS'))
          or c.patch->>'ticket_url'=show_row.ticket_url or (lower(e.title)=lower(show_row.title) and (c.event_id is not null or e.owner_corrected_at is not null))))
      then raise exception 'Existing showtime or correction for %',r.item_key; end if;
      insert into public.venue_events as e(venue_id,title,event_type,start_time,ticket_url,source)
      values(r.venue_id,show_row.title,show_row.event_type,show_row.start_time,show_row.ticket_url,'scraped')
      returning e.id,to_jsonb(e) into written_id,resulting;
    end if;
    insert into wadup_private.supervised_schedule_publication_log
      (batch,venue_id,kind,item_key,row_id,source_url,evidence_on,before_value,after_value)
    values(published_batch,r.venue_id,r.kind,r.item_key,written_id,r.url,verified_on,null,resulting);
  end loop;
end $$;

commit;
