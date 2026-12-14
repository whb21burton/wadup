-- DEV only. The API calls this projection with the authenticated WADUP actor ID.
create table wadup_private.discovery_map_review_batches (
  manifest_sha256 text primary key references wadup_private.discovery_intake_batches(manifest_sha256),
  expires_at timestamptz not null
);
alter table wadup_private.discovery_map_review_batches enable row level security;
revoke all on wadup_private.discovery_map_review_batches from public, anon, authenticated, service_role;

create function public.wadup_discovery_map_review(p_actor uuid)
returns table (
  id uuid, name text, address text, city text, state text, category text, subcategory text,
  lat double precision, lng double precision, custom_emoji text, location_accuracy text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admin_roles a
    join public.profiles p on p.id = a.user_id
    join auth.users u on u.id = a.user_id
    where a.user_id = p_actor and a.role = 'super_admin'
      and not coalesce(p.is_suspended, false) and u.email_confirmed_at is not null
  ) then
    raise exception 'Super admin access required' using errcode = '42501';
  end if;

  return query
    select r.venue_id, r.payload->>'name', r.payload->>'address', r.payload->>'city', r.payload->>'state',
      r.payload->>'category', r.payload->>'subcategory', (r.payload->>'lat')::double precision,
      (r.payload->>'lng')::double precision, coalesce(o.approved_value,r.payload->>'custom_emoji'),
      r.payload->>'locationAccuracy'
    from wadup_private.discovery_intake_rows r
    join wadup_private.discovery_map_review_batches a on a.manifest_sha256 = r.manifest_sha256
    left join wadup_private.discovery_intake_display_overrides o on o.venue_id = r.venue_id
      and o.field = 'custom_emoji' and o.original_value = r.payload->>'custom_emoji'
    where r.withdrawn_at is null and a.expires_at > statement_timestamp()
      and not exists (select 1 from public.venues v where v.id = r.venue_id)
      and not exists (select 1 from public.venues_pending v where v.id = r.venue_id)
    order by r.venue_id;
end;
$$;
revoke all on function public.wadup_discovery_map_review(uuid) from public, anon, authenticated, service_role;
grant execute on function public.wadup_discovery_map_review(uuid) to service_role;
