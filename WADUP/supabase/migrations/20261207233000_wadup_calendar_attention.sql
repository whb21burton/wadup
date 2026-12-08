alter table wadup_private.calendar_event_history
  add column resolved_at timestamptz,
  add column resolution text check (resolution in ('retain_correction','accept_source')),
  add column resolved_by uuid;

create function public.wadup_calendar_attention(p_actor uuid,p_venue uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,false);
  return coalesce((
    select jsonb_agg(to_jsonb(conflict) order by conflict.id desc)
    from (
      select distinct on (h.event_id) h.id,h.event_id,
        e.title as current_title,e.description as current_description,
        h.proposed->>'title' as proposed_title,h.proposed->>'description' as proposed_description,
        e.start_time
      from wadup_private.calendar_event_history h
      join public.venue_events e on e.id=h.event_id and e.venue_id=h.venue_id
      where h.venue_id=p_venue and h.change_kind='import_conflict' and h.resolved_at is null
      order by h.event_id,h.id desc
      limit 50
    ) conflict
  ),'[]'::jsonb);
end;
$$;

create function public.wadup_calendar_resolve_conflict(p_actor uuid,p_venue uuid,p_conflict bigint,p_resolution text)
returns void language plpgsql security definer set search_path='' as $$
declare
  conflict wadup_private.calendar_event_history;
begin
  perform wadup_private.lock_calendar_membership(p_actor,p_venue,true);
  if p_resolution is null or p_resolution not in ('retain_correction','accept_source') then
    raise exception 'Invalid calendar decision' using errcode='22023';
  end if;
  select * into conflict from wadup_private.calendar_event_history h
    where h.id=p_conflict and h.venue_id=p_venue and h.change_kind='import_conflict';
  if not found then raise exception 'Import conflict no longer available' using errcode='P0002'; end if;
  perform from public.venue_events where id=conflict.event_id and venue_id=p_venue for update;
  if not found then raise exception 'Imported event not found' using errcode='P0002'; end if;
  if not exists (
    select from wadup_private.calendar_event_history h where h.id=p_conflict and h.resolved_at is null
  ) or exists (
    select from wadup_private.calendar_event_history h where h.event_id=conflict.event_id
      and h.venue_id=p_venue and h.id>p_conflict and h.change_kind='import_conflict' and h.resolved_at is null
  ) then raise exception 'A newer decision or update exists. Refresh before reviewing.' using errcode='40001'; end if;
  if p_resolution='accept_source' then
    perform public.wadup_calendar_correct_import(
      p_actor,p_venue,conflict.event_id,conflict.proposed->>'title',conflict.proposed->>'description'
    );
  end if;
  update wadup_private.calendar_event_history
     set resolved_at=clock_timestamp(),resolution=p_resolution,resolved_by=p_actor
   where venue_id=p_venue and event_id=conflict.event_id and change_kind='import_conflict' and resolved_at is null;
end;
$$;
revoke all on function public.wadup_calendar_attention(uuid,uuid) from public,anon,authenticated;
revoke all on function public.wadup_calendar_resolve_conflict(uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.wadup_calendar_attention(uuid,uuid) to service_role;
grant execute on function public.wadup_calendar_resolve_conflict(uuid,uuid,bigint,text) to service_role;

create or replace function wadup_private.retain_calendar_event_correction()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if current_setting('wadup.calendar_owner_correction',true)='on' then return new; end if;
  if old.source='scraped' and exists (
    select 1 from wadup_private.calendar_event_history where event_id=old.id and change_kind='owner_correction'
  ) and (old.title,old.description) is distinct from (new.title,new.description) then
    insert into wadup_private.calendar_event_history(event_id,venue_id,change_kind,previous,proposed)
      select old.id,old.venue_id,'import_conflict',to_jsonb(old),to_jsonb(new)
      where not exists (
        select from (
          select h.change_kind,h.proposed from wadup_private.calendar_event_history h
          where h.event_id=old.id order by h.id desc limit 1
        ) latest
        where latest.change_kind='import_conflict'
          and latest.proposed->>'title' is not distinct from new.title
          and latest.proposed->>'description' is not distinct from new.description
      );
    new.title := old.title;
    new.description := old.description;
  end if;
  return new;
end;
$$;
