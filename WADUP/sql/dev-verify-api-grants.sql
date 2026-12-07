-- Read-only permission assertions for the initialized WADUP-DEV project.
do $$
begin
  if exists (
    select from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity
  ) then
    raise exception 'A public table is missing RLS';
  end if;

  if not has_table_privilege('anon','public.venues','SELECT')
    or not has_table_privilege('authenticated','public.rating_visits','SELECT')
    or not has_table_privilege('authenticated','public.saved_events','INSERT')
    or not has_column_privilege('anon','public.profiles','username','SELECT')
    or not has_column_privilege('authenticated','public.venue_views','venue_id','INSERT')
    or not has_function_privilege('service_role',
      'public.read_official_venue_performances(date,text,text)','EXECUTE') then
    raise exception 'An app read or write is missing its explicit grant';
  end if;

  if has_column_privilege('anon','public.profiles','email','SELECT')
    or has_column_privilege('authenticated','public.profiles','phone','SELECT')
    or has_column_privilege('authenticated','public.profiles','is_local','UPDATE')
    or has_table_privilege('anon','public.saved_events','SELECT')
    or has_table_privilege('anon','public.checkins','SELECT')
    or has_table_privilege('authenticated','public.user_checkin_stats','SELECT')
    or has_table_privilege('authenticated','public.rating_visits','UPDATE')
    or has_table_privilege('authenticated','public.venues','UPDATE')
    or has_table_privilege('anon','public.venue_flames','INSERT')
    or has_schema_privilege('authenticated','wadup_private','USAGE')
    or has_function_privilege('anon','public.wadup_friend_presence(uuid)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.read_official_venue_performances(date,text,text)','EXECUTE') then
    raise exception 'A client role has unnecessary access to private data or a server write';
  end if;
end;
$$;
