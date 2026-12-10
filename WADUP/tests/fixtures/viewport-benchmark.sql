begin;
set local statement_timeout='30s';
create temp table venue_benchmark (
 id uuid primary key, lat double precision not null, lng double precision not null, is_hidden boolean not null, payload text
);
create index venue_benchmark_gist on venue_benchmark using gist
 (box(point(lng,lat),point(lng,lat)))
 where is_hidden=false and lat between -90 and 90 and lng between -180 and 180;
create temp table map_results (
 total int, eligible int, page_count int, index_bytes bigint, walk_ms numeric, first_page_p50_ms numeric, first_page_p95_ms numeric, plan text
);
do $bench$
declare n int; expected int; count_seen int; cursor_id uuid; page_end uuid; page_rows int; pages int;
 elapsed numeric; starts timestamptz; sample jsonb; t numeric[]; i int; plan_text text;
begin
 foreach n in array array[1000,10000,100000] loop
  truncate venue_benchmark;
  insert into venue_benchmark
   select md5(g::text)::uuid,25+mod(g*7919::bigint,10000)*0.0025,
    -125+mod(g*9151::bigint,100000)*0.0006, mod(g,21)=0,repeat('x',160)
   from generate_series(1,n) g;
  analyze venue_benchmark;
  select count(*) into expected from venue_benchmark
   where not is_hidden and lat between 32 and 40 and lng between -90 and -80;
  cursor_id:=null; count_seen:=0; pages:=0;
  starts:=clock_timestamp();
  loop
    select count(*),(array_agg(id order by id desc))[1] into page_rows,page_end from (
      select id,payload from venue_benchmark
       where is_hidden=false and lat between -90 and 90 and lng between -180 and 180
        and box(point(lng,lat),point(lng,lat)) && box(point(-90,32),point(-80,40))
        and (cursor_id is null or id>cursor_id)
       order by id limit 400
     ) page;
    pages:=pages+1;
    exit when page_rows=0;
    if cursor_id is not null and page_end<=cursor_id then raise exception 'Cursor failed to advance'; end if;
    count_seen:=count_seen+page_rows; cursor_id:=page_end;
  end loop;
  elapsed:=extract(epoch from clock_timestamp()-starts)*1000;
  if expected<>count_seen then raise exception 'Omitted venues: % vs %',expected,count_seen; end if;
  t:='{}';
  for i in 1..15 loop
   execute 'explain (analyze, format json) select id,payload from venue_benchmark where is_hidden=false and lat between -90 and 90 and lng between -180 and 180 and box(point(lng,lat),point(lng,lat)) && box(point(-90,32),point(-80,40)) order by id limit 400' into sample;
   t:=array_append(t,(sample->0->>'Execution Time')::numeric);
  end loop;
  select string_agg(distinct node->>'Node Type',', ' order by node->>'Node Type') into plan_text
   from jsonb_path_query(sample->0->'Plan','$.** ? (exists (@."Node Type"))') node;
  insert into map_results
   select n,expected,pages,pg_relation_size('venue_benchmark_gist'),round(elapsed,2),
     round(percentile_cont(.5) within group(order by v)::numeric,3),
     round(percentile_cont(.95) within group(order by v)::numeric,3),plan_text
   from unnest(t) v;
 end loop;
end $bench$;
select * from map_results order by total;
rollback;
