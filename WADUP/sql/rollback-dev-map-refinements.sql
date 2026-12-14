-- DEV rollback. Restore the previous DEV deployment before running.
-- Keep restored IDs and rating history. Hide the restored venues on rollback.
begin;
do $$ begin
  if exists(select from wadup_private.map_refinement_snapshot s join public.venues v on v.id=s.venue_id
    where v.category is distinct from s.expected_category or v.categories is distinct from s.expected_categories
      or v.subcategory is distinct from s.expected_subcategory or v.subcategories is distinct from s.expected_subcategories
      or v.custom_emoji is distinct from s.expected_emoji) then
    raise exception 'Later venue edits require individual rollback review';
  end if;
  if (select count(*) from wadup_private.must_see_decisions where
       venue_id in ('8151a677-3806-4ca1-8952-6ec15b4b0502','e4527f9d-dfcf-49e1-8c38-8d212f91bd73')
       and approved and reason like 'Owner approved the % permanent Must-See restoration.')<>2
    or not exists(select from wadup_private.must_see_decisions
       where venue_id='3ffe74d9-5a70-4b58-992c-35816417f6d4' and not approved
         and reason='Owner requested removal from Must-See while preserving the museum and its profile.') then
    raise exception 'Later Must-See decisions require individual rollback review';
  end if;
end $$;

update public.venues v set category=s.old_category,categories=s.old_categories,subcategory=s.old_subcategory,
  subcategories=s.old_subcategories,custom_emoji=s.old_emoji
from wadup_private.map_refinement_snapshot s where s.venue_id=v.id;

do $$ declare admin uuid;
begin
  select user_id into strict admin from public.admin_roles where role='super_admin';
  perform public.wadup_decide_must_see(admin,'8151a677-3806-4ca1-8952-6ec15b4b0502',false,'Reverted the December 13 category refinement.');
  perform public.wadup_decide_must_see(admin,'e4527f9d-dfcf-49e1-8c38-8d212f91bd73',false,'Reverted the December 13 category refinement.');
  perform public.wadup_decide_must_see(admin,'3ffe74d9-5a70-4b58-992c-35816417f6d4',true,'Restored previous Must-See membership during rollback.');
end $$;
update public.venues set is_hidden=true where id in (
  '8151a677-3806-4ca1-8952-6ec15b4b0502','e4527f9d-dfcf-49e1-8c38-8d212f91bd73');
commit;
