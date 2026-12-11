-- DEV rehearsal only. This file intentionally ends in rollback.
begin;
lock table wadup_private.business_claims,wadup_private.business_listing_history in share mode nowait;
lock table public.venues in share row exclusive mode nowait;
do $$
declare rec record; restored integer:=0;
begin
  for rec in select l.* from wadup_private.supervised_venue_publication_log l
    where l.fingerprint in ('de9b6b66eb360903132dc3e417bace5e','3d2ee600fdb264ca0aa76f2f94f8c9df','2c551fbd766d25d774ea371754336d13','c36e150dde15c60a7e9cc6cce1e38fac','effdde86aa237f6b79bf1543d067c74c','6d791e31a78f66344ae46dbbeecf3dcc','b921ae25d2c3e09f56ceb176f3d7a185','a07c7c54af1456d98b1af6a7f07e8551','1e5428f3aecd4b8deb3c6184fbf8f3f4') order by l.venue_id,l.field
  loop
    update public.venues v
    set address=case when rec.field='address' then rec.before_value else v.address end,
        phone=case when rec.field='phone' then rec.before_value else v.phone end,
        website=case when rec.field='website' then rec.before_value else v.website end
    where v.id=rec.venue_id and v.owner_id is null and not coalesce(v.is_claimed,false)
      and not exists(select from wadup_private.business_claims c where c.venue_id=v.id and c.status='verified')
      and not exists(select from wadup_private.business_listing_history h where h.venue_id=v.id)
      and case rec.field when 'address' then v.address when 'phone' then v.phone else v.website end is not distinct from rec.approved_value;
    if not found then raise exception 'Venue or owner changed: % field %',rec.venue_id,rec.field; end if;
    restored:=restored+1;
  end loop;
  if restored<>9 then raise exception 'Expected precisely nine rollback entries'; end if;
end $$;
select 9 as fields_restorable_from_audit;
rollback;
