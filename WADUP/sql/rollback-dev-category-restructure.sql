-- Reversible DEV inventory rollback. Keep ratings and curation decisions.
-- Move dev.wadup.app to its previous deployment before executing this transaction.
begin;
do $$ begin
  if exists (
    select from wadup_private.category_restructure_snapshot s join public.venues v on v.id=s.venue_id
    where not s.excluded and (v.categories is distinct from s.expected_categories
      or v.subcategories is distinct from s.expected_subcategories or v.category is distinct from s.expected_categories[1]
      or v.subcategory is distinct from s.expected_subcategories[1])
  ) or exists (
    select from wadup_private.category_restructure_snapshot s
    left join wadup_private.regional_venue_policies p on p.venue_id=s.venue_id
    where s.excluded and (p.override is distinct from 'exclude' or not coalesce(p.applied,false) or p.chain_id is not null)
  ) then raise exception 'Later category or visibility edits require individual review'; end if;
end $$;
update public.venues v set category=s.original_category,categories=s.original_categories,
  subcategory=s.original_subcategory,subcategories=s.original_subcategories
from wadup_private.category_restructure_snapshot s where s.venue_id=v.id and not s.excluded;
update wadup_private.regional_venue_policies p set override='allow'
from wadup_private.category_restructure_snapshot s where s.venue_id=p.venue_id and s.excluded;
select wadup_private.reconcile_regional_visibility(venue_id)
from wadup_private.category_restructure_snapshot where excluded;
delete from wadup_private.regional_venue_policies p using wadup_private.category_restructure_snapshot s
where p.venue_id=s.venue_id and s.excluded and p.override='allow' and not p.applied;
commit;
