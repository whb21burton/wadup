begin;
do $verify$
declare member_id uuid:=gen_random_uuid(); guest_id uuid:=gen_random_uuid(); admin_id uuid; v uuid; page_cursor uuid; page_count integer; total integer:=0; fixture_count integer:=0;
begin
  select user_id into strict admin_id from public.admin_roles where role='super_admin' and exists(select 1 from public.profiles p where p.id=user_id and not coalesce(p.is_suspended,false)) limit 1;
  select id into v from public.venues where not coalesce(is_hidden,false) and not coalesce(is_private,false) order by id limit 1;
  if (select count(*) from public.wadup_venue_completeness(admin_id,null))<>400 then raise exception 'Unexpected first admin page'; end if;
  if has_function_privilege('anon','public.wadup_venue_completeness(uuid,uuid)','EXECUTE') or has_function_privilege('authenticated','public.wadup_venue_completeness(uuid,uuid)','EXECUTE') or has_function_privilege('anon','public.wadup_performer_series_page(date,date,uuid)','EXECUTE') or has_function_privilege('authenticated','public.wadup_performer_series_page(date,date,uuid)','EXECUTE') then raise exception 'Unexpected RPC grant'; end if;
  begin
    perform public.wadup_venue_completeness(guest_id,null);
    raise exception 'Ordinary user read private dashboard';
  exception when insufficient_privilege then null; end;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    values(member_id,member_id||'@example.test',now(),jsonb_build_object('username','dense_'||left(member_id::text,8)));
  insert into wadup_private.performer_profiles(member,stage_name,kind,status) values(member_id,'Rollback only '||member_id,'musician','approved');
  insert into wadup_private.performances(member,venue_id,title,kind,starts_on,ends_on,start_time,end_time)
    select member_id,v,'Rollback only '||i,'live_music',current_date+1,current_date+1,'19:00','20:00' from generate_series(1,1201)i;
  insert into wadup_private.performances(member,venue_id,title,kind,starts_on,ends_on,start_time,end_time,status)
    values(member_id,v,'Rollback removed','live_music',current_date+1,current_date+1,'19:00','20:00','removed');
  loop
    select count(*),max(page.id::text)::uuid,count(*) filter(where page.member=member_id)
    into page_count,page_cursor,fixture_count
    from public.wadup_performer_series_page(current_date,current_date+7,page_cursor) page;
    total:=total+fixture_count;
    exit when page_count=0;
  end loop;
  if total<>1201 then raise exception 'Expected 1201 approved fixtures, got %',total; end if;
end
$verify$;
select 'dashboard 400-row page and permissions, performer 1,201-row walk and removed exclusion' as verified;
rollback;
