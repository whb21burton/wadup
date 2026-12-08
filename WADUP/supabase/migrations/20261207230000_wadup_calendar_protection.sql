alter table public.venue_events add column owner_corrected_at timestamptz;
alter table public.venue_schedule_items add column calendar_origin text check (calendar_origin='owner_created');

create table wadup_private.calendar_event_history (
  id bigint generated always as identity primary key,
  event_id uuid not null,
  venue_id uuid not null,
  actor uuid,
  change_kind text not null check (change_kind in ('owner_correction','import_conflict')),
  previous jsonb not null,
  proposed jsonb not null,
  recorded_at timestamptz not null default now()
);
create index calendar_event_history_lookup
  on wadup_private.calendar_event_history(event_id,change_kind,id desc);
revoke all on wadup_private.calendar_event_history from public,anon,authenticated;

create function wadup_private.lock_calendar_membership(p_actor uuid,p_venue uuid,p_owner_only boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from wadup_private.business_members m
    join public.profiles p on p.id=m.member
    where m.venue_id=p_venue and m.member=p_actor and m.status='active'
      and (m.role='owner' or (m.role='manager' and not p_owner_only))
      and not coalesce(p.is_suspended,false)
    for share of m,p;
  if not found then raise exception 'Active calendar access required' using errcode='42501'; end if;
end;
$$;
revoke all on function wadup_private.lock_calendar_membership(uuid,uuid,boolean) from public,anon,authenticated;

create function public.wadup_calendar_write(p_actor uuid,p_venue uuid,p_item uuid,p_action text,
  p_patch jsonb,p_expected timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  previous public.venue_schedule_items;
  proposed public.venue_schedule_items;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,false);
  if p_action='insert' then
    proposed := jsonb_populate_record(null::public.venue_schedule_items,p_patch);
    insert into public.venue_schedule_items (venue_id,title,kind,recurrence,weekdays,starts_on,ends_on,event_date,
      start_time,end_time,description,source_url,verified_at,is_active,updated_at,calendar_origin)
    values (p_venue,proposed.title,proposed.kind,proposed.recurrence,proposed.weekdays,proposed.starts_on,proposed.ends_on,
      proposed.event_date,proposed.start_time,proposed.end_time,proposed.description,proposed.source_url,proposed.verified_at,
      proposed.is_active,clock_timestamp(),'owner_created')
    returning * into proposed;
    return to_jsonb(proposed);
  end if;
  select * into previous from public.venue_schedule_items where venue_id=p_venue and id=p_item for update;
  if not found then raise exception 'Schedule item not found' using errcode='P0002'; end if;
  if p_action='delete' then
    delete from public.venue_schedule_items where venue_id=p_venue and id=p_item;
    return '{}'::jsonb;
  end if;
  if p_action='occurrence' and previous.updated_at is distinct from p_expected then
    raise exception 'The schedule changed. Reload before editing this occurrence.' using errcode='40001';
  end if;
  if p_action not in ('occurrence','save','end_series') then
    raise exception 'Invalid schedule action' using errcode='22023';
  end if;
  proposed := jsonb_populate_record(previous,p_patch);
  update public.venue_schedule_items set
    title=case when p_action='save' then proposed.title else previous.title end,
    kind=case when p_action='save' then proposed.kind else previous.kind end,
    recurrence=case when p_action='save' then proposed.recurrence else previous.recurrence end,
    weekdays=case when p_action='save' then proposed.weekdays else previous.weekdays end,
    starts_on=case when p_action='save' then proposed.starts_on else previous.starts_on end,
    ends_on=case when p_action in ('save','end_series') then proposed.ends_on else previous.ends_on end,
    event_date=case when p_action='save' then proposed.event_date else previous.event_date end,
    start_time=case when p_action='save' then proposed.start_time else previous.start_time end,
    end_time=case when p_action='save' then proposed.end_time else previous.end_time end,
    description=case when p_action='save' then proposed.description else previous.description end,
    source_url=case when p_action='save' then proposed.source_url else previous.source_url end,
    verified_at=case when p_action='save' then proposed.verified_at else previous.verified_at end,
    is_active=case when p_action='save' then proposed.is_active else previous.is_active end,
    occurrence_overrides=case when p_action='occurrence' then proposed.occurrence_overrides else previous.occurrence_overrides end,
    updated_at=clock_timestamp()
    where venue_id=p_venue and id=p_item returning * into proposed;
  return to_jsonb(proposed);
end;
$$;
revoke all on function public.wadup_calendar_write(uuid,uuid,uuid,text,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.wadup_calendar_write(uuid,uuid,uuid,text,jsonb,timestamptz) to service_role;

create function wadup_private.retain_calendar_event_correction()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if current_setting('wadup.calendar_owner_correction',true)='on' then return new; end if;
  if old.source='scraped' and exists (
    select 1 from wadup_private.calendar_event_history where event_id=old.id and change_kind='owner_correction'
  ) and (old.title,old.description) is distinct from (new.title,new.description) then
    insert into wadup_private.calendar_event_history(event_id,venue_id,change_kind,previous,proposed)
      select old.id,old.venue_id,'import_conflict',to_jsonb(old),to_jsonb(new)
      where not exists(select 1 from wadup_private.calendar_event_history
        where event_id=old.id and change_kind='import_conflict'
        and proposed->>'title' is not distinct from new.title
        and proposed->>'description' is not distinct from new.description);
    new.title := old.title;
    new.description := old.description;
  end if;
  return new;
end;
$$;
revoke all on function wadup_private.retain_calendar_event_correction() from public,anon,authenticated;
create trigger wadup_calendar_event_correction before update on public.venue_events
for each row execute function wadup_private.retain_calendar_event_correction();

create function public.wadup_calendar_correct_import(p_actor uuid,p_venue uuid,p_event uuid,p_title text,p_description text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare old_row public.venue_events; new_row public.venue_events;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,true);
  if p_title is null or char_length(btrim(p_title)) not between 1 and 160 or char_length(coalesce(p_description,''))>3000
    then raise exception 'Invalid event correction' using errcode='22023'; end if;
  select * into old_row from public.venue_events where id=p_event and venue_id=p_venue and source='scraped' for update;
  if not found then raise exception 'Imported event not found' using errcode='P0002'; end if;
  perform set_config('wadup.calendar_owner_correction','on',true);
  update public.venue_events set title=btrim(p_title),description=coalesce(p_description,''),owner_corrected_at=clock_timestamp()
    where id=p_event returning * into new_row;
  perform set_config('wadup.calendar_owner_correction','off',true);
  insert into wadup_private.calendar_event_history(event_id,venue_id,actor,change_kind,previous,proposed)
    values (p_event,p_venue,p_actor,'owner_correction',to_jsonb(old_row),to_jsonb(new_row));
  return to_jsonb(new_row);
end;
$$;
revoke all on function public.wadup_calendar_correct_import(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.wadup_calendar_correct_import(uuid,uuid,uuid,text,text) to service_role;
