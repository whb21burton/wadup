begin;

do $worker$
declare d uuid:=gen_random_uuid(); bad uuid:=gen_random_uuid(); response jsonb;
  t text:=repeat('a',43);
begin
  perform set_config('request.headers',jsonb_build_object('x-wadup-worker-token',t)::text,true);
  begin
    perform public.wadup_research_worker(d,'heartbeat');
    raise exception 'Unknown device authorized';
  exception when insufficient_privilege then null; end;
  insert into wadup_private.research_worker_devices(id,label,digest,permitted_mode,expires_at)
    values(d,'Fixture worker',sha256(convert_to(t,'UTF8')),'supervised',now()+interval '1 hour');
  response:=public.wadup_research_worker(d,'claim','{"size":10}');
  if response->>'stopped'<>'true' then raise exception 'Worker default off failed'; end if;
  if has_table_privilege('anon','wadup_private.research_worker_sources','select,insert,update,delete') or
    has_function_privilege('anon','public.wadup_research_worker_admin(uuid,text,jsonb)','execute')
    then raise exception 'Worker can access private tables or controls'; end if;
end $worker$;
select 'worker_gate_ok' result;

do $test$
declare d uuid:=gen_random_uuid(); second uuid:=gen_random_uuid(); t text:=repeat('c',43); packet jsonb; resume jsonb;
  job jsonb; req jsonb; source_url text; lease uuid; outcome jsonb;
begin
  perform set_config('request.headers',jsonb_build_object('x-wadup-worker-token',t)::text,true);
  insert into wadup_private.research_worker_devices(id,label,digest,permitted_mode,expires_at)
  values(d,'Fixture device',sha256(convert_to(t,'UTF8')),'supervised',now()+interval '1 hour'),
        (second,'Other device',sha256(convert_to(t,'UTF8')),'supervised',now()+interval '1 hour');
  update wadup_private.research_worker_control set mode='supervised',until_at=now()+interval '1 hour',daily_limit=12;
  packet:=public.wadup_research_worker(d,'claim','{"size":10}');
  if jsonb_array_length(packet->'jobs')<>10 then raise exception 'Claim did not allocate scoped packet'; end if;
  resume:=public.wadup_research_worker(d,'claim','{"size":10}');
  if resume<>packet then raise exception 'Restart did not recover the same lease'; end if;
  select value into job from jsonb_array_elements(packet->'jobs') where value->>'kind'='identity' limit 1;
  if job is null then raise exception 'Fixture needs an identity lease'; end if;
  lease:=(job->>'lease')::uuid;
  source_url:=job->'sources'->>0;
  req:=public.wadup_research_worker(second,'permit',jsonb_build_object('lease',lease,'url',source_url));
  if req->>'allowed'<>'false' or req->>'reason'<>'lease' then raise exception 'Cross-device lease was accepted'; end if;
  req:=public.wadup_research_worker(d,'permit',jsonb_build_object('lease',lease,'url','https://example.invalid/'));
  if req->>'reason'<>'policy' then raise exception 'Unreviewed URL was accepted'; end if;
  req:=public.wadup_research_worker(d,'permit',jsonb_build_object('lease',lease,'url',source_url));
  if req->>'allowed'<>'true' then raise exception 'Scoped request was denied: %',req; end if;
  perform public.wadup_research_worker(d,'request_result',jsonb_build_object('id',req->>'id','outcome','checked','bytes',42));
  req:=public.wadup_research_worker(d,'permit',jsonb_build_object('lease',lease,'url',source_url));
  if req->>'allowed'<>'false' then raise exception 'Cooldown permitted a duplicate request'; end if;
  outcome:=jsonb_build_object('results',jsonb_build_array(jsonb_build_object('id',job->>'id','lease',lease,'status','held','note','Fixture receipt','evidence','[]'::jsonb)));
  if public.wadup_research_worker(d,'finish',outcome)->>'updated'<>'1' or public.wadup_research_worker(d,'finish',outcome)->>'updated'<>'0'
  then raise exception 'Receipt was not idempotent'; end if;
  if jsonb_array_length(public.wadup_research_worker(second,'claim','{"size":10}')->'jobs')<>2 then raise exception 'Shared daily budget exceeded'; end if;
  update wadup_private.research_worker_control set mode='off',until_at=null;
  if public.wadup_research_worker(d,'finish',outcome)->>'stopped'<>'true' then raise exception 'Emergency stop failed'; end if;
  update wadup_private.research_worker_devices set revoked_at=now() where id=d;
  begin
    perform public.wadup_research_worker(d,'heartbeat');
    raise exception 'Revoked worker was allowed';
  exception when insufficient_privilege then null; end;
end $test$;
select 'worker_end_to_end_ok' result;

rollback;
