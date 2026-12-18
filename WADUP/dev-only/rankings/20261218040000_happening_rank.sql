-- DEV ranking pilot. Do not apply this migration to production.
create table public.wu_rank_catalog(
 id integer primary key,name text not null,category text not null,series text not null,
 base numeric not null check(base between 0 and 100), score numeric not null check(score between 0 and 100),
 basis text not null, as_of date not null);
create index wu_catalog_name on public.wu_rank_catalog(lower(name));
create table public.wu_rank_fixtures(
 id integer primary key,name text not null,day date not null,city text not null,venue text not null,
 category text not null,score numeric not null check(score between 0 and 100),
 basis text not null,source_url text not null,details jsonb not null default '{}');
create index wu_fixture_day on public.wu_rank_fixtures(day,score desc);
create table public.happening_rank_overrides(
 id uuid primary key default gen_random_uuid(),target_type text not null check(target_type in ('artist','event')),
 catalog_id integer references public.wu_rank_catalog(id),name text not null,day date,venue text,
 adjustment integer not null check(adjustment between -20 and 20),priority boolean not null default false,
 reason text not null,expires_at timestamptz not null,created_at timestamptz not null default now(),
 created_by uuid not null,revoked_at timestamptz,
 check((target_type='artist' and catalog_id is not null and day is null and venue is null and not priority) or
 (target_type='event' and catalog_id is null and day is not null and venue is not null)));
create index wu_edit_expiry on public.happening_rank_overrides(expires_at) where revoked_at is null;
create table public.wu_rank_review(
 id bigint generated always as identity primary key,week date not null,name text not null,
 day date not null,venue text not null,score numeric not null check(score between 0 and 100),reason text not null,
 source_url text not null,unique(week,name,day,venue));
-- Append-only observations. No clicks, user votes or restaurant reviews.
create table public.wu_rank_signals(
 id bigint generated always as identity primary key,catalog_id integer not null references public.wu_rank_catalog(id),
 kind text not null check(kind in ('us_chart','global_chart','album','breakout','tour','poll')),
 observed date not null, valid_until date not null, value integer not null check(value between 1 and 10000),
 source_url text not null check(source_url like 'https://%'), notes text not null,
 unique(catalog_id,kind,observed),check(valid_until>=observed and valid_until<=observed+252));
create index wu_signal_window on public.wu_rank_signals(valid_until, catalog_id);
create table public.wu_rank_runs(
 task text primary key,refreshed_at timestamptz not null,items integer not null);
do $$
declare t text;
begin
 foreach t in array array['wu_rank_catalog','wu_rank_fixtures','happening_rank_overrides','wu_rank_review','wu_rank_signals','wu_rank_runs'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to service_role',t);
 end loop;
end $$;
grant insert,update on public.happening_rank_overrides to service_role;
create or replace function public.wu_save_override(p_target_type text,p_catalog_id int,p_name text,p_day date,p_venue text,p_adjustment int,p_priority boolean,p_reason text,p_expires_at timestamptz,p_created_by uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid; n text:=btrim(p_name); v text:=nullif(btrim(p_venue),'');
begin
 if not exists(select 1 from public.admin_roles where user_id=p_created_by and role='super_admin') then raise exception 'Super admin required';end if;
 if p_expires_at<=now() or p_expires_at>now()+interval '90 days' or length(btrim(p_reason)) not between 5 and 280 then raise exception 'Invalid expiry or reason'; end if;
 if p_target_type='artist' then
  select name into strict n from public.wu_rank_catalog where id=p_catalog_id and category='Music';
 elsif p_target_type='event' and (v is null or length(v)>240 or length(n) not between 1 and 240 or p_day is null) then raise exception 'Missing event identity';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_target_type||lower(n)||coalesce(lower(v),'')||coalesce(p_day::text,''),0));
 update public.happening_rank_overrides set revoked_at=now() where revoked_at is null and target_type=p_target_type
 and ((p_target_type='artist' and catalog_id=p_catalog_id) or (p_target_type='event' and lower(name)=lower(n) and lower(venue)=lower(v) and day=p_day));
 insert into public.happening_rank_overrides(target_type,catalog_id,name,day,venue,adjustment,priority,reason,expires_at,created_by,revoked_at)
 values(p_target_type,p_catalog_id,n,p_day,v,p_adjustment,p_priority,btrim(p_reason),p_expires_at,p_created_by,
 case when p_adjustment=0 and not p_priority then now() end) returning id into result;
 return result;
end $$;
revoke all on function public.wu_save_override from public,anon,authenticated;
grant execute on function public.wu_save_override to service_role;
-- Refresh chart scores daily. Stale charts fade to baseline over four weeks.
create or replace function public.wu_refresh_ranks() returns void language plpgsql security invoker set search_path='' as $$
declare d date:=(now() at time zone 'America/New_York')::date; n int;
begin
 with recent as (
 select distinct on (catalog_id,kind) catalog_id,kind,value,observed from public.wu_rank_signals
 where observed<=d and valid_until>=d order by catalog_id,kind,observed desc),
 s as (select catalog_id,max(case kind when 'us_chart' then 91-4.2*log(2,value::numeric)
 when 'global_chart' then 88-4.2*log(2,value::numeric) when 'tour' then 96-2.3*log(2,value::numeric) end) chart,
 max(case when kind='breakout' and value<=3 then 98.7+0.2*(3-value) end) hit,
 max(case when kind='album' then 3*power(2::numeric,-(d-observed)/42.0) end) fresh from recent group by catalog_id),
 ranks as (select c.id,round(greatest(s.hit,least(97.5,greatest(c.base*.94,s.chart,
 c.seed_score-greatest(0,d-c.seed_day-7)*greatest(0,c.seed_score-c.base*.94)/28)+coalesce(s.fresh,0))),2) v
 from public.wu_rank_catalog c left join s on s.catalog_id=c.id where c.category='Music')
 update public.wu_rank_catalog c set score=r.v,as_of=d from ranks r where c.id=r.id and (c.score<>r.v or c.as_of<>d);
 get diagnostics n=row_count;
 insert into public.wu_rank_runs values('daily',now(),n) on conflict(task) do update set refreshed_at=now(),items=excluded.items;
end $$;
revoke all on function public.wu_refresh_ranks from public,anon,authenticated;
alter table public.wu_rank_catalog add column seed_score numeric,add column seed_day date;
create or replace function public.wu_prepare_review() returns void language plpgsql security invoker set search_path='' as $$
declare d date:=(now() at time zone 'America/New_York')::date;n int;
begin
 insert into public.wu_rank_review(week,name,day,venue,score,reason,source_url)
 select date_trunc('week',d::timestamp)::date,name,day,venue,score,basis,source_url from public.wu_rank_fixtures
 where day between d and d+7 order by score desc,id limit 30 on conflict do nothing;
 get diagnostics n=row_count;
 insert into public.wu_rank_runs values('weekly',now(),n) on conflict(task) do update set refreshed_at=now(),items=excluded.items;
end $$;
revoke all on function public.wu_prepare_review from public,anon,authenticated;
-- Scalar JSON avoids PostgREST's row ceiling, expose only to the protected server.
create function public.wu_catalog_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_agg(jsonb_build_array(id,name,category,series,score) order by id)
 from public.wu_rank_catalog where id<100000;
$$;
revoke all on function public.wu_catalog_snapshot from public,anon,authenticated;
grant execute on function public.wu_catalog_snapshot to service_role;
