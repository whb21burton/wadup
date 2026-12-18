-- Only brunch can have a published cutoff with no explicit start.
alter table public.venue_schedule_items
  drop constraint venue_schedule_items_kind_check,
  drop constraint schedule_times,
  add constraint venue_schedule_items_kind_check check (kind in
    ('trivia','game_night','karaoke','live_music','special_event','happy_hour','food_special','other','brunch')),
  add constraint schedule_times check (end_time is null or start_time is not null or kind='brunch');
