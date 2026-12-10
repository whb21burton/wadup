begin;
do $test$
declare actor uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid(); chosen_id uuid; hot_id uuid; pack jsonb; lease_id uuid; url text;
  again jsonb; result jsonb; task_count integer; previous_public integer;
begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
  select x,x||'@example.test',now(),jsonb_build_object('username','queue_'||left(x::text,8)) from unnest(array[actor,guest]) x;
  insert into public.admin_roles(user_id,role) values(actor,'super_admin');
  select count(*) into previous_public from public.venues;
  select count(*) into task_count from wadup_private.venue_research_jobs;
  if task_count<1000 or wadup_private.seed_venue_research_jobs()<>0 then raise exception 'Seed is not idempotent'; end if;
  if has_function_privilege('anon','public.wadup_venue_research_queue(uuid,text,jsonb)','execute') or
    has_function_privilege('authenticated','public.wadup_venue_research_queue(uuid,text,jsonb)','execute')
    then raise exception 'Queue RPC grants too broad'; end if;
  begin
    perform public.wadup_venue_research_queue(guest,'status');
    raise exception 'Ordinary user accessed private queue';
  exception when insufficient_privilege then null; end;
  begin
    perform public.wadup_venue_research_queue(actor,'claim','{"size":2}');
    raise exception 'Paused queue issued lease';
  exception when invalid_parameter_value then null; end;
  perform public.wadup_venue_research_queue(actor,'resume');
  perform public.wadup_venue_research_queue(actor,'limit','{"daily_limit":1}');
  select j.id into chosen_id from wadup_private.venue_research_jobs j join public.venues v on v.id=j.venue_id
    where j.kind='identity' and v.website like 'https://%' and j.status='pending'
      and j.priority=(select max(priority) from wadup_private.venue_research_jobs where kind='identity' and status='pending') order by j.id limit 1;
  update wadup_private.venue_research_jobs set due_at=now()-interval '100 days' where id=chosen_id;
  pack:=public.wadup_venue_research_queue(actor,'claim','{"size":3,"kind":"identity"}');
  if jsonb_array_length(pack->'jobs')<>1 or pack->'jobs'->0->>'id' is distinct from chosen_id::text then raise exception 'Priority or cap failed'; end if;
  lease_id:=(pack->'jobs'->0->>'lease')::uuid;
  url:=pack->'jobs'->0->'sources'->>0;
  if url is null then raise exception 'Missing source scope'; end if;
  again:=public.wadup_venue_research_queue(actor,'claim','{"size":3}');
  if jsonb_array_length(again->'jobs')<>0 then raise exception 'Daily quota overrun'; end if;
  begin
    perform public.wadup_venue_research_queue(actor,'finish',jsonb_build_object('project','abershsbvasnmexgaeje','mode','manual','results',
      jsonb_build_array(jsonb_build_object('id',chosen_id,'lease',lease_id,'status','completed','note','Untrusted source',
        'evidence',jsonb_build_array(jsonb_build_object('url','https://example.invalid/','field','identity','checkedAt',now(),'license','test'))))));
    raise exception 'Out of scope source accepted';
  exception when invalid_parameter_value then null; end;
  result:=jsonb_build_object('project','abershsbvasnmexgaeje','mode','manual','results',
      jsonb_build_array(jsonb_build_object('id',chosen_id,'lease',lease_id,'status','failed','note','Temporary failure','evidence','[]'::jsonb)));
  if (public.wadup_venue_research_queue(actor,'finish',result)->>'updated')::int<>1 or
     (public.wadup_venue_research_queue(actor,'finish',result)->>'updated')::int<>0
    then raise exception 'Receipt completion is not idempotent'; end if;
  if not exists(select 1 from wadup_private.venue_research_jobs where id=chosen_id and status='failed' and due_at>now()) then raise exception 'Failure did not cool down'; end if;
  perform public.wadup_venue_research_queue(actor,'retry',jsonb_build_object('id',chosen_id));
  if not exists(select 1 from wadup_private.venue_research_jobs where id=chosen_id and status='pending' and attempts=0) then raise exception 'Retry did not reset job'; end if;
  perform public.wadup_venue_research_queue(actor,'limit','{"daily_limit":2}');
  pack:=public.wadup_venue_research_queue(actor,'claim','{"size":1,"kind":"hot_deal"}');
  hot_id:=(pack->'jobs'->0->>'id')::uuid;
  lease_id:=(pack->'jobs'->0->>'lease')::uuid;
  result:=jsonb_build_object('project','abershsbvasnmexgaeje','mode','manual','results',
      jsonb_build_array(jsonb_build_object('id',hot_id,'lease',lease_id,'status','held','note','Independent review required','evidence','[]'::jsonb)));
  if (public.wadup_venue_research_queue(actor,'finish',result)->>'updated')::int<>1 then raise exception 'Hot Deal did not remain held'; end if;
  if (select count(*) from public.venues)<>previous_public then raise exception 'Venue inventory changed'; end if;
  perform public.wadup_venue_research_queue(actor,'pause');
  if not((public.wadup_venue_research_queue(actor,'status')->'controls'->>'paused')::boolean) then raise exception 'Pause failed'; end if;
end $test$;
select 'passed' as research_queue_fixture;
do $reconcile$
declare task uuid; venue uuid; freshness uuid;
begin
  select j.id,j.venue_id into task,venue from wadup_private.venue_research_jobs j
    join public.venues v on v.id=j.venue_id where j.kind='cover' and j.status='pending' order by j.id limit 1;
  update public.venues set cover_photo_url='https://example.test/rollback-image' where id=venue;
  perform wadup_private.seed_venue_research_jobs();
  if not exists(select 1 from wadup_private.venue_research_jobs where id=task and status='completed' and note='Coverage already present in WADUP') then raise exception 'Filled venue fields still generated work'; end if;
  update public.venues set cover_photo_url=null where id=venue;
  perform wadup_private.seed_venue_research_jobs();
  if not exists(select 1 from wadup_private.venue_research_jobs where id=task and status='pending') then raise exception 'A new coverage gap was not reopened'; end if;
end $reconcile$;
select 'reconciliation_passed' as result;
rollback;
