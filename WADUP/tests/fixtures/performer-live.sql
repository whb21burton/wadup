begin;
do $test$
declare
  performer uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid();
  employee uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid(); venue_id uuid:='2512e906-f3c4-4ca2-a058-7765cc137b57';
  show_id uuid; second_id uuid; payload jsonb; result jsonb; sample jsonb; context jsonb; challenge jsonb; i integer;
  local_time timestamp:=clock_timestamp() at time zone 'America/New_York';
  today date:=local_time::date;
begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select x,x||'@example.test',now(),jsonb_build_object('username','p7_'||left(x::text,10))
    from unnest(array[performer,admin,manager,employee,guest]) x;
  insert into public.admin_roles(user_id,role) values(admin,'super_admin');
  insert into wadup_private.business_members(venue_id,member,role,status,last_changed_by,affiliated_since)
    values(venue_id,manager,'manager','active',admin,now()),(venue_id,employee,'employee','active',admin,now());
  perform public.wadup_performer_command(performer,'submit',null,jsonb_build_object('stage_name','Rollback-only '||performer,
    'kind','band','genre','','biography','','links','{}'::jsonb));
  perform public.wadup_performer_command(admin,'approve',performer,'{"revision":1,"note":"Independent fixture review"}');
  payload:=jsonb_build_object('venue_id',venue_id,'title','Rollback-only LIVE','description','','kind','live_music',
    'starts_on',today,'ends_on',today+7,'weekdays',jsonb_build_array(extract(dow from today)::int),
    'start_time',greatest(today::timestamp,local_time-interval '2 minutes')::time,
    'end_time',least(today+time '23:59:59',local_time+interval '5 minutes')::time);
  show_id:=(public.wadup_performer_command(performer,'save',null,payload)->>'id')::uuid;
  second_id:=(public.wadup_performer_command(performer,'save',null,payload||'{"title":"Second performance"}')->>'id')::uuid;
  context:=public.wadup_performer_live_command(performer,'context',show_id,today,'{}')||'{"zone":"America/New_York"}';
  if (public.wadup_performer_live_command(performer,'challenge',show_id,today+7,context)->>'status')::int is distinct from 409 then
    raise exception 'Accepted a future occurrence'; end if;
  begin
    perform public.wadup_performer_live_command(guest,'context',show_id,today,'{}');
    raise exception 'Accepted another account';
  exception when insufficient_privilege then null; end;
  challenge:=public.wadup_performer_live_command(performer,'challenge',show_id,today,context);
  sample:=context||challenge||jsonb_build_object('accuracy',8,'capturedAt',extract(epoch from clock_timestamp())*1000);
  result:=public.wadup_performer_live_command(performer,'start',show_id,today,sample||'{"lat":0,"lng":0}');
  if result->>'status' is distinct from '422' then raise exception 'Accepted remote sample: %',result; end if;
  if (public.wadup_performer_live_command(performer,'start',show_id,today,sample)->>'status')::int is distinct from 409 then
    raise exception 'Accepted consumed challenge'; end if;
  challenge:=public.wadup_performer_live_command(performer,'challenge',show_id,today,context);
  result:=public.wadup_performer_live_command(performer,'start',show_id,today,sample||challenge||
    jsonb_build_object('capturedAt',extract(epoch from clock_timestamp()-interval '3 minutes')*1000));
  if result->>'status' is distinct from '422' then raise exception 'Accepted stale sample: %',result; end if;
  challenge:=public.wadup_performer_live_command(performer,'challenge',show_id,today,context);
  sample:=sample||challenge||jsonb_build_object('capturedAt',extract(epoch from clock_timestamp())*1000);
  result:=public.wadup_performer_live_command(performer,'start',show_id,today,sample);
  if result<>'{}'::jsonb then raise exception 'Valid proximity rejected: %',result; end if;
  if not public.wadup_performer_live_feed() @> jsonb_build_array(jsonb_build_object('performance',show_id,'state','reported')) then
    raise exception 'Missing performer-reported status'; end if;
  if (public.wadup_performer_live_command(performer,'challenge',second_id,today,context)->>'status')::int is distinct from 409 then
    raise exception 'Accepted simultaneous check-ins'; end if;

  begin
    perform public.wadup_performer_live_command(employee,'confirm',show_id,today,'{}');
    raise exception 'Employee confirmed check-in';
  exception when insufficient_privilege then null; end;
  perform public.wadup_performer_live_command(manager,'confirm',show_id,today,'{}');
  if not public.wadup_performer_live_feed() @> jsonb_build_array(jsonb_build_object('performance',show_id,'state','confirmed')) then
    raise exception 'Missing venue-confirmed status'; end if;
  perform public.wadup_performer_live_command(performer,'end',show_id,today,'{}');
  if public.wadup_performer_live_feed() @> jsonb_build_array(jsonb_build_object('performance',show_id)) then
    raise exception 'Early end still live'; end if;

  challenge:=public.wadup_performer_live_command(performer,'challenge',second_id,today,context);
  result:=public.wadup_performer_live_command(performer,'start',second_id,today,sample||challenge||
    jsonb_build_object('capturedAt',extract(epoch from clock_timestamp())*1000));
  if result<>'{}'::jsonb then raise exception 'Second performance rejected: %',result; end if;
  update wadup_private.performer_live set activated_at=now()-interval '5 minutes',expires_at=now()-interval '1 minute'
    where performance=second_id and original_date=today;
  if public.wadup_performer_live_feed() @> jsonb_build_array(jsonb_build_object('performance',second_id)) then
    raise exception 'Expired check-in still live'; end if;
  if (public.wadup_performer_live_command(performer,'challenge',show_id,today,context)->>'status')::int is distinct from 429 then
    raise exception 'Rate limit did not apply'; end if;
  update wadup_private.performer_live_attempts set window_start=now()-interval '6 minutes' where member=performer;

  challenge:=public.wadup_performer_live_command(performer,'challenge',show_id,today,context);
  result:=public.wadup_performer_live_command(performer,'start',show_id,today,sample||challenge||
    jsonb_build_object('capturedAt',extract(epoch from clock_timestamp())*1000));
  if result<>'{}'::jsonb then raise exception 'Restart after cooldown rejected: %',result; end if;
  perform public.wadup_performer_live_command(manager,'terminate',show_id,today,'{"note":"Incorrect fixture check-in"}');
  if public.wadup_performer_live_feed() @> jsonb_build_array(jsonb_build_object('performance',show_id)) then
    raise exception 'Venue termination still live'; end if;
  begin
    perform public.wadup_performer_live_command(performer,'challenge',show_id,today,context);
    raise exception 'Venue termination could be bypassed';
  exception when insufficient_privilege then null; end;

  for i in 1..3 loop
    challenge:=public.wadup_performer_live_command(performer,'challenge',second_id,today,context);
    result:=public.wadup_performer_live_command(performer,'start',second_id,today,sample||challenge||
      jsonb_build_object('capturedAt',extract(epoch from clock_timestamp())*1000,'accuracy',200));
    if result->>'status' is distinct from '422' then raise exception 'Inaccurate sample accepted: %',result; end if;
  end loop;
  if not exists(select 1 from wadup_private.performer_live_attempts where member=performer and blocked_until>now()+interval '14 minutes') then
    raise exception 'Abuse cooldown did not apply'; end if;

  if has_function_privilege('authenticated','public.wadup_performer_live_command(uuid,text,uuid,date,jsonb)','execute')
    or has_table_privilege('anon','wadup_private.performer_live','select')
    or exists(select 1 from wadup_private.member_presence where member=performer) then
    raise exception 'Friend location privacy or service-role isolation failed'; end if;
end
$test$;
rollback;
