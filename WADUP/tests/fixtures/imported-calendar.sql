-- Synthetic WADUP calendar acceptance. Every fixture is rolled back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  venue uuid := gen_random_uuid();
  matinee uuid;
  evening uuid;
  corrected_at timestamptz;
  i int;
begin
  insert into auth.users(id,email,raw_user_meta_data)
  select actor, actor||'@example.test',jsonb_build_object('username','cal_'||left(actor::text,8))
  from unnest(array[owner_id,manager]) as actors(actor);
  insert into public.venues(id,name,category,categories,city,state,lat,lng)
  values(venue,'P6.5 rollback showtimes','restaurant','{restaurant}','Chattanooga','TN',35.05,-85.31);
  insert into wadup_private.business_members(venue_id,member,role,status,last_changed_by,affiliated_since)
  values(venue,owner_id,'owner','active',owner_id,now()),(venue,manager,'manager','active',owner_id,now());
  insert into public.venue_events(venue_id,title,event_type,start_time,end_time,ticket_url,source)
  values(venue,'Double bill','live_music','2030-06-01 14:00','2030-06-01 15:00','https://www.ticketmaster.com/event/matinee','scraped')
  returning id into matinee;
  insert into public.venue_events(venue_id,title,event_type,start_time,ticket_url,source)
  values(venue,'Double bill','live_music','2030-06-01 19:00','https://www.ticketmaster.com/event/evening','scraped')
  returning id into evening;
  begin
    perform public.wadup_calendar_save_import(manager,venue,matinee,'{"canceled":true}',null);
    raise exception 'Manager corrected an owner-only import';
  exception when insufficient_privilege then null;
  end;
  perform public.wadup_calendar_save_import(owner_id,venue,matinee,
    '{"title":"Corrected show","description":"Updated details","event_type":"comedy","start_time":"2030-06-02T14:30","ticket_url":"https://www.ticketmaster.com/event/new-matinee"}',null);
  perform public.wadup_calendar_save_import(owner_id,venue,evening,'{"canceled":true}',null);
  for i in 1..3 loop
    insert into public.venue_events(venue_id,title,event_type,start_time,end_time,ticket_url,source)
    values
      (venue,'Double bill (provider update)','live_music','2030-06-01 14:00','2030-06-01 15:00','https://www.ticketmaster.com/event/matinee','scraped'),
      (venue,'Double bill','live_music','2030-06-01 19:00',null,'https://www.ticketmaster.com/event/evening','scraped')
    on conflict(venue_id,start_time) do update
      set title=excluded.title,event_type=excluded.event_type,ticket_url=excluded.ticket_url;
  end loop;
  if (select count(*) from public.venue_events where venue_id=venue) <> 2
    or not exists (select 1 from public.venue_events where id=matinee and start_time='2030-06-01 14:00'
      and title='Double bill (provider update)' and ticket_url like '%/matinee')
    or not exists (select 1 from public.wadup_effective_venue_events where id=matinee and not canceled
      and title='Corrected show' and event_type='comedy' and start_time='2030-06-02 14:30'
      and end_time='2030-06-02 15:30' and ticket_url like '%/new-matinee')
    or not exists (select 1 from public.wadup_effective_venue_events where id=evening and canceled and ticket_url like '%/evening')
    or (select count(*) from wadup_private.calendar_event_history where event_id=matinee and change_kind='import_conflict') <> 1
    then raise exception 'Repeated import rewrote an effective showtime, duplicated a source row, or lost a ticket'; end if;

  begin
    perform public.wadup_calendar_save_import(owner_id,venue,matinee,'{"title":"Stale"}',null);
    raise exception 'Stale correction succeeded';
  exception when serialization_failure then null;
  end;
  select owner_corrected_at into corrected_at from public.wadup_effective_venue_events where id=evening;
  perform public.wadup_calendar_save_import(owner_id,venue,evening,'{"canceled":false}',corrected_at);
  if not exists (select 1 from public.wadup_effective_venue_events where id=evening and not canceled and ticket_url like '%/evening')
    then raise exception 'Restoring the evening show lost its separate link'; end if;
  if has_table_privilege('authenticated','public.venue_event_corrections','INSERT,UPDATE,DELETE')
    or has_function_privilege('authenticated','public.wadup_calendar_save_import(uuid,uuid,uuid,jsonb,timestamptz)','EXECUTE')
    then raise exception 'Direct correction write grants exposed'; end if;
end $$;
rollback;
