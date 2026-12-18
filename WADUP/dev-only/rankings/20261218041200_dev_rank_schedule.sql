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
 from public.wu_rank_catalog c left join s on s.catalog_id=c.id where c.series='Artist')
 update public.wu_rank_catalog c set score=r.v,as_of=d from ranks r where c.id=r.id and (c.score<>r.v or c.as_of<>d);
 get diagnostics n=row_count;
 insert into public.wu_rank_runs values('daily',now(),n) on conflict(task) do update set refreshed_at=now(),items=excluded.items;
end $$;
revoke all on function public.wu_refresh_ranks from public,anon,authenticated;
create or replace function public.wu_catalog_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_agg(jsonb_build_array(id,name,category,series,score) order by id)
 from public.wu_rank_catalog ;
$$;
revoke all on function public.wu_catalog_snapshot from public,anon,authenticated;
grant execute on function public.wu_catalog_snapshot to service_role;
-- This script runs on WADUP-DEV only, after the initial catalog load.
insert into public.wu_rank_signals(catalog_id,kind,observed,valid_until,value,source_url,notes) values
 (142,'album','2026-10-02','2027-06-11',1,'https://music.apple.com/us/album/habibti-fomo/6818209777','HABIBTI (FOMO)'),
 (149,'album','2026-09-24','2027-06-03',1,'https://music.apple.com/us/artist/taylor-swift/159260351','The Life of a Showgirl: The Encore')
 on conflict do nothing;
update public.wu_rank_catalog set seed_day=as_of,seed_score=score-case id when 142 then 0.86 when 149 then 0.75 else 0 end where seed_day is null;
select public.wu_refresh_ranks();
select public.wu_prepare_review();
-- Runs only against native tables and never calls a paid API.
select cron.schedule('wadup-dev-daily-happening-scores','15 11 * * *','select public.wu_refresh_ranks()');
select cron.schedule('wadup-dev-wednesday-review','15 1 * * 4','select public.wu_prepare_review()');
