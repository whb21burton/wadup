-- Apply on WADUP-DEV after the schema bootstrap and social migrations.
-- Supabase's automatic Data API grants stay disabled.
begin;

grant usage on schema public to anon, authenticated, service_role;

revoke all on public.admin_roles, public.checkins, public.deleted_venues,
  public.review_likes, public.review_reports, public.reviews, public.saved_venues,
  public.scraped_events_pending, public.tm_events_cache, public.venue_event_schedule,
  public.venue_events, public.venue_flames, public.venue_identity_edits, public.venue_photos,
  public.venue_schedule, public.venue_schedule_items, public.venue_views, public.venues,
  public.venues_pending from public, anon, authenticated, service_role;

grant select, insert, update, delete on public.admin_roles, public.checkins, public.deleted_venues,
  public.review_likes, public.review_reports, public.reviews, public.saved_venues,
  public.scraped_events_pending, public.tm_events_cache, public.venue_event_schedule,
  public.venue_events, public.venue_flames, public.venue_identity_edits, public.venue_photos,
  public.venue_schedule, public.venue_schedule_items, public.venue_views, public.venues,
  public.venues_pending to service_role;

grant select on public.reviews, public.tm_events_cache, public.venue_event_schedule,
  public.venue_events, public.venue_flames, public.venue_photos, public.venue_schedule,
  public.venues to anon, authenticated;

grant select on public.admin_roles, public.checkins, public.scraped_events_pending to authenticated;
grant select, insert, delete on public.review_likes, public.saved_venues to authenticated;
grant select, insert on public.review_reports to authenticated;
grant insert, delete on public.venue_photos to authenticated;

-- The existing client records venue views without returning raw view rows.
-- Allow anonymous views and prevent either role from claiming another user.
alter policy venue_views_insert_public on public.venue_views
  with check (user_id is null or user_id = (select auth.uid()));
grant insert (venue_id,user_id) on public.venue_views to anon, authenticated;

revoke all on public.checkins_activity, public.saved_venues_activity, public.venue_views_activity,
  public.user_checkin_stats, public.user_saved_stats from public, anon, authenticated, service_role;
grant select on public.checkins_activity, public.saved_venues_activity, public.venue_views_activity
  to anon, authenticated, service_role;
grant select on public.user_checkin_stats, public.user_saved_stats to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('venue-covers','venue-covers',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

commit;
