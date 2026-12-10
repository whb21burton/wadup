begin;
do $test$
declare performer uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid();
  venue uuid:='2512e906-f3c4-4ca2-a058-7765cc137b57'; show_id uuid; payload jsonb; result jsonb;
  first_day date:=current_date+1;
begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select x,x||'@example.test',now(),jsonb_build_object('username','p7_'||left(x::text,10)) from unnest(array[performer,admin,manager,guest]) x;
  insert into public.admin_roles(user_id,role) values(admin,'super_admin');
  insert into wadup_private.business_members(venue_id,member,role,status,last_changed_by,affiliated_since)
    values(venue,manager,'manager','active',admin,now());
  payload:=jsonb_build_object('venue_id',venue,'title','Rollback-only performance','description','test fixture','kind','live_music',
    'starts_on',first_day,'ends_on',first_day+7,'weekdays',jsonb_build_array(extract(dow from first_day)::int),
    'start_time','19:00','end_time','21:00','ticket_url','https://example.test/tickets','price_cents',800);
  perform public.wadup_performer_command(performer,'submit',null,jsonb_build_object('stage_name','Rollback-only '||performer,
    'kind','band','genre','Acoustic','biography','Rollback-only fixture','links','{}'::jsonb));
  if public.wadup_performer_public(performer,null,current_date,current_date+7)->'profile'<>'null'::jsonb then raise exception 'Pending profile was exposed'; end if;
  begin
    perform public.wadup_performer_command(performer,'save',null,payload);
    raise exception 'An unapproved performer published a show';
  exception when insufficient_privilege then null; end;
  begin
    perform public.wadup_performer_command(guest,'approve',performer,'{"revision":1,"note":"Independent verification"}');
    raise exception 'Ordinary user approved a performer';
  exception when insufficient_privilege then null; end;
  perform public.wadup_performer_command(admin,'approve',performer,'{"revision":1,"note":"Independent verification"}');
  result:=public.wadup_performer_command(performer,'save',null,payload);
  show_id:=(result->>'id')::uuid;
  if public.wadup_performer_public(performer,null,current_date,current_date+14)->'series'->0->>'id' is distinct from show_id::text or
    public.wadup_performer_public(null,venue,current_date,current_date+14)->'series'->0->>'id' is distinct from show_id::text then
    raise exception 'Venue and profile did not expose the same performance row';
  end if;
  perform public.wadup_performer_command(performer,'occurrence',show_id,jsonb_build_object('revision',1,'date',first_day,'mode','reschedule',
    'new_date',first_day+1,'start_time','20:00','end_time','21:00'));
  begin
    perform public.wadup_performer_command(guest,'remove',show_id,'{"revision":2,"note":"This person has no venue role"}');
    raise exception 'Unauthorized account removed listing';
  exception when insufficient_privilege then null; end;
  perform public.wadup_performer_command(manager,'remove',show_id,'{"revision":2,"note":"Venue manager flagged the listing"}');
  if jsonb_array_length(public.wadup_performer_public(performer,venue,current_date,current_date+14)->'series')<>0 then raise exception 'Removed listing still public'; end if;
  begin
    perform public.wadup_performer_command(performer,'save',null,payload||'{"title":"Attempt to republish"}');
    raise exception 'Removal was bypassed';
  exception when insufficient_privilege then null; end;
  perform public.wadup_performer_command(performer,'dispute',show_id,'{"revision":3,"note":"Booking agreement for verification"}');
  perform public.wadup_performer_command(admin,'restore',show_id,'{"revision":4,"note":"Verified the venue booking evidence"}');
  if public.wadup_performer_public(performer,venue,current_date,current_date+14)->'series'->0->>'id' is distinct from show_id::text then raise exception 'Restore changed the canonical ID'; end if;
  perform public.wadup_performer_command(guest,'report',performer,'{"note":"Review the public stage identity"}');
  perform public.wadup_performer_command(admin,'dismiss_report',performer,jsonb_build_object('reporter',guest,'note','Reviewed the public stage identity'));
  if has_function_privilege('authenticated','public.wadup_performer_command(uuid,text,uuid,jsonb)','execute') then raise exception 'Ordinary database role can call privileged command'; end if;
end
$test$;

rollback;
