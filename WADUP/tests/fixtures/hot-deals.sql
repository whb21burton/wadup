begin;
DO $check$
DECLARE
 v uuid:=gen_random_uuid();
 o uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); e uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 id uuid; next_id uuid; r jsonb;
 offer jsonb:='{"title":"Fixture offer","terms":"Eat in only at this venue","evidence":"Verified menu from before this offer","regular_cents":1000,"offer_cents":500,"starts_on":"2026-12-09","ends_on":"2030-12-31","weekdays":[3],"start_time":"14:00","end_time":"20:00"}';
BEGIN
 INSERT INTO auth.users(id,email,raw_user_meta_data) SELECT x,x||'@example.test',jsonb_build_object('username','deal_'||left(x::text,8))
 FROM unnest(array[o,m,e,a,b]) x;
 INSERT INTO public.venues(id,name,category,categories,city,state,lat,lng)
 VALUES(v,'Hot Deal rollback fixture','restaurant','{restaurant}','Chattanooga','TN',35.05,-85.31);
 INSERT INTO wadup_private.business_members(venue_id,member,role,status,last_changed_by,affiliated_since)
 VALUES(v,o,'owner','active',o,now()),(v,m,'manager','active',o,now()),(v,e,'employee','active',o,now());
 INSERT INTO public.admin_roles(user_id,role) VALUES(o,'super_admin'),(a,'super_admin');
 BEGIN
  PERFORM public.wadup_hot_deal_command(e,'submit',v,null,null,offer,null);
  RAISE EXCEPTION 'Employee could submit';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 r:=public.wadup_hot_deal_command(o,'submit',v,null,null,offer,null);
 id:=(r->>'id')::uuid;
 IF exists(SELECT 1 FROM public.wadup_hot_deals_read(v)) THEN RAISE EXCEPTION 'Pending offer leaked'; END IF;
 BEGIN
  PERFORM public.wadup_hot_deal_command(o,'approve',v,id,1,'{}','Reviewer conflict fixture');
  RAISE EXCEPTION 'Owner approved own offer';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.wadup_hot_deal_command(a,'approve',v,id,1,'{}','Verified the regular price');
 IF NOT exists(SELECT 1 FROM public.wadup_hot_deals_read(v) WHERE offer_cents=500) THEN
  RAISE EXCEPTION 'Approved exactly-half offer unavailable';
 END IF;
 PERFORM public.wadup_hot_deal_command(b,'report',v,id,null,'{}','Customer reported stale offer');
 PERFORM public.wadup_hot_deal_command(m,'revise',v,id,2,offer||'{"offer_cents":510}',null);
 IF exists(SELECT 1 FROM public.wadup_hot_deals_read(v)) THEN RAISE EXCEPTION 'Revised offer bypassed moderation'; END IF;
 PERFORM public.wadup_hot_deal_command(a,'approve',v,id,3,'{}','Exceptional deal with verified circumstances');
 IF NOT exists(SELECT 1 FROM public.wadup_hot_deals_read(v) WHERE offer_cents=510) THEN RAISE EXCEPTION 'Exception unavailable'; END IF;
 PERFORM public.wadup_hot_deal_command(o,'reconfirm',v,id,4,'{}',null);
 PERFORM public.wadup_hot_deal_command(o,'withdraw',v,id,5,'{}',null);
 IF exists(SELECT 1 FROM public.wadup_hot_deals_read(v)) THEN RAISE EXCEPTION 'Withdrawn offer leaked'; END IF;
 UPDATE wadup_private.business_members SET status='revoked' WHERE venue_id=v AND member=m;
 BEGIN
  PERFORM public.wadup_hot_deal_command(m,'submit',v,null,null,offer,null);
  RAISE EXCEPTION 'Revoked manager submitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$check$;
rollback;
