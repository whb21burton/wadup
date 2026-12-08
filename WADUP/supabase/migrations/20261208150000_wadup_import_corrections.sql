-- Keep the original import key (venue_id, start_time) on venue_events.
create table public.venue_event_corrections (
  event_id uuid primary key references public.venue_events(id) on delete cascade,
  patch jsonb not null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.venue_event_corrections enable row level security;
revoke all on public.venue_event_corrections from public, anon, authenticated;
grant select on public.venue_event_corrections to anon, authenticated, service_role;
create policy venue_event_corrections_read on public.venue_event_corrections for select
  to anon, authenticated using (exists (select 1 from public.venue_events e where e.id = event_id));

-- Preserve earlier title/description corrections if this migration runs on a database with them.
insert into public.venue_event_corrections(event_id,patch,updated_at)
select id,jsonb_build_object('title',title,'description',description),owner_corrected_at
from public.venue_events where source='scraped' and owner_corrected_at is not null;

select set_config('wadup.calendar_owner_correction','on',true);
update public.venue_events e
set title=original.previous->>'title', description=original.previous->>'description', owner_corrected_at=null
from (
  select distinct on (event_id) event_id,previous
  from wadup_private.calendar_event_history where change_kind='owner_correction'
  order by event_id,id
) original
where e.id=original.event_id and e.owner_corrected_at is not null;
select set_config('wadup.calendar_owner_correction','off',true);

create view public.wadup_effective_venue_events with (security_invoker=true) as
select e.id,e.venue_id,p.title,p.description,p.event_type,p.start_time,p.end_time,
       e.is_free,p.ticket_url,e.created_at,e.source,e.performer,c.updated_at as owner_corrected_at,
       coalesce((c.patch->>'canceled')::boolean,false) as canceled
from public.venue_events e
left join public.venue_event_corrections c on c.event_id=e.id
cross join lateral jsonb_populate_record(e,c.patch) p;
revoke all on public.wadup_effective_venue_events from public, anon, authenticated;
grant select on public.wadup_effective_venue_events to anon, authenticated, service_role;

create function public.wadup_calendar_save_import(
  p_actor uuid,p_venue uuid,p_event uuid,p_patch jsonb,p_expected timestamptz
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  source_row public.venue_events;
  old_row public.wadup_effective_venue_events;
  proposed public.venue_events;
  result public.wadup_effective_venue_events;
  current_patch jsonb;
  merged_patch jsonb;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,true);
  select * into source_row from public.venue_events
    where id=p_event and venue_id=p_venue and source='scraped' for update;
  if not found then raise exception 'Imported event not found' using errcode='P0002'; end if;
  select * into old_row from public.wadup_effective_venue_events where id=p_event;
  if old_row.owner_corrected_at is distinct from p_expected then
    raise exception 'The correction changed. Reload this event.' using errcode='40001';
  end if;
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch='{}'::jsonb
    or (p_patch - array['title','description','event_type','start_time','end_time','ticket_url','canceled']) <> '{}'::jsonb
    or (p_patch ? 'canceled' and jsonb_typeof(p_patch->'canceled') <> 'boolean') then
    raise exception 'Invalid event correction' using errcode='22023';
  end if;
  select patch into current_patch from public.venue_event_corrections where event_id=p_event;
  merged_patch := coalesce(current_patch,'{}'::jsonb) || p_patch;
  proposed := jsonb_populate_record(source_row,merged_patch);
  if p_patch ? 'start_time' and not (p_patch ? 'end_time') and old_row.end_time is not null then
    proposed.end_time := proposed.start_time + (old_row.end_time - old_row.start_time);
    merged_patch := merged_patch || jsonb_build_object('end_time',proposed.end_time);
  end if;
  if coalesce(char_length(btrim(proposed.title)),0) not between 1 and 160
    or char_length(coalesce(proposed.description,''))>3000
    or (p_patch ? 'event_type' and coalesce(proposed.event_type,'') not in ('live_music','trivia','dj','comedy','karaoke','other'))
    or proposed.start_time is null
    or ((p_patch ? 'start_time' or p_patch ? 'end_time') and proposed.end_time <= proposed.start_time)
    or (p_patch ? 'ticket_url' and proposed.ticket_url is not null and
        (length(proposed.ticket_url)>2048 or proposed.ticket_url !~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]+$')) then
    raise exception 'Invalid event correction' using errcode='22023';
  end if;
  insert into public.venue_event_corrections(event_id,patch,updated_at)
  values (p_event,merged_patch,clock_timestamp())
  on conflict(event_id) do update set patch=excluded.patch,updated_at=excluded.updated_at;
  select * into result from public.wadup_effective_venue_events where id=p_event;
  insert into wadup_private.calendar_event_history(event_id,venue_id,actor,change_kind,previous,proposed)
    values (p_event,p_venue,p_actor,'owner_correction',to_jsonb(old_row),to_jsonb(result));
  update wadup_private.calendar_event_history
    set resolved_at=clock_timestamp(),resolution='retain_correction',resolved_by=p_actor
    where event_id=p_event and change_kind='import_conflict' and resolved_at is null;
  return to_jsonb(result);
end;
$$;
revoke all on function public.wadup_calendar_save_import(uuid,uuid,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.wadup_calendar_save_import(uuid,uuid,uuid,jsonb,timestamptz) to service_role;
revoke execute on function public.wadup_calendar_correct_import(uuid,uuid,uuid,text,text) from service_role;

create or replace function wadup_private.retain_calendar_event_correction()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  correction jsonb;
  before_import jsonb := to_jsonb(old);
  after_import jsonb := to_jsonb(new);
begin
  if old.source<>'scraped' or new.source is distinct from old.source then return new; end if;
  select patch into correction from public.venue_event_corrections where event_id=old.id;
  if exists (
    select 1 from jsonb_each(coalesce(correction,'{}'::jsonb)) as field(key,value)
    where before_import->key is distinct from after_import->key and after_import->key is distinct from value
  ) then
    insert into wadup_private.calendar_event_history(event_id,venue_id,change_kind,previous,proposed)
      values (old.id,old.venue_id,'import_conflict',before_import || correction,after_import);
  end if;
  return new;
end;
$$;

create or replace function public.wadup_calendar_resolve_conflict(p_actor uuid,p_venue uuid,p_conflict bigint,p_resolution text)
returns void language plpgsql security definer set search_path='' as $$
declare conflict wadup_private.calendar_event_history;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,true);
  if coalesce(p_resolution,'') not in ('retain_correction','accept_source') then
    raise exception 'Invalid calendar decision' using errcode='22023';
  end if;
  select * into conflict from wadup_private.calendar_event_history
    where id=p_conflict and venue_id=p_venue and change_kind='import_conflict';
  if not found then raise exception 'Import conflict no longer available' using errcode='P0002'; end if;
  perform from public.venue_events where id=conflict.event_id and venue_id=p_venue for update;
  if not found then raise exception 'Imported event not found' using errcode='P0002'; end if;
  if not exists (
    select 1 from wadup_private.calendar_event_history where id=p_conflict and resolved_at is null
  ) or exists (
    select 1 from wadup_private.calendar_event_history where event_id=conflict.event_id
      and id>p_conflict and change_kind='import_conflict' and resolved_at is null
  ) then raise exception 'A newer decision or update exists. Refresh before reviewing.' using errcode='40001'; end if;
  if p_resolution='accept_source' then
    delete from public.venue_event_corrections where event_id=conflict.event_id;
  end if;
  update wadup_private.calendar_event_history
    set resolved_at=clock_timestamp(),resolution=p_resolution,resolved_by=p_actor
    where venue_id=p_venue and event_id=conflict.event_id and change_kind='import_conflict' and resolved_at is null;
end;
$$;
