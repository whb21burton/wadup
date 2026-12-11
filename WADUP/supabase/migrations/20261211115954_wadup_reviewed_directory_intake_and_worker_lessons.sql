-- Admit exact reviewed directory matches as private work only.
create function wadup_private.admit_reviewed_directory_intake()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  parent wadup_private.regional_packets%rowtype;
  reviewed record;
  child_id bigint;
begin
  if new.role<>'venue_discovery' or new.state<>'held'
    or new.result->>'reason' is distinct from 'verify_directory_leads'
    or new.result->>'sourceChecked' is distinct from 'true'
    or jsonb_typeof(new.result->'intake') is distinct from 'array' then
    return new;
  end if;

  select * into parent from wadup_private.regional_packets where id=new.packet_id;
  if not found or parent.territory_id<>'chattanooga' or parent.area_id<>'dunlap'
    or parent.source_url<>'https://www.dunlapmercantile.com/restaurants'
    or parent.inputs->'venue_discovery'->>'sourceScope' is distinct from 'dunlap-visitor-guide' then
    return new;
  end if;

  for reviewed in
    select approved.* from (values
      ('https://www.dunlapmercantile.com/restaurants/sequatchie-valley-brewing-company','Sequatchie Valley Brewing Company','nightlife','Brewery','sequatchie-brewery'),
      ('https://www.dunlapmercantile.com/restaurants/cookie-jar-cafe','Cookie Jar Cafe','restaurant',null,'cookie-jar-cafe')
    ) approved(lead,name,category,subcategory,scope_id)
    join wadup_private.regional_source_scopes s on s.id=approved.scope_id
      and s.territory=parent.territory_id and s.area=parent.area_id and s.role='website_research'
    where exists(select 1 from jsonb_array_elements(new.result->'intake') entry
      where rtrim(entry->>'sourceUrl','/')=approved.lead
        and entry->'inputs'->'website_research'->>'sourceScope'=approved.scope_id)
  loop
    -- The existing worker serializes receipt handling under the control-row lock.
    -- Keep matches from a prior directory batch or reviewed single-venue packet.
    if exists(select 1 from wadup_private.regional_packets p
      where p.territory_id=parent.territory_id and p.area_id=parent.area_id
        and (rtrim(p.source_url,'/')=reviewed.lead
          or rtrim(p.inputs->'venue_discovery'->>'reviewedTarget','/')=reviewed.lead
          or p.inputs->'website_research'->>'sourceScope'=reviewed.scope_id)) then
      continue;
    end if;

    child_id:=null;
    insert into wadup_private.regional_packets(territory_id,area_id,subject,source_url,inputs,created_by)
    values(parent.territory_id,parent.area_id,reviewed.name,reviewed.lead,
      jsonb_build_object(
        'categorization',jsonb_strip_nulls(jsonb_build_object('category',reviewed.category,'subcategory',reviewed.subcategory)),
        'website_research',jsonb_build_object('sourceScope',reviewed.scope_id),
        'provenance',jsonb_build_object('discoveryPacket',parent.id,'directory',parent.source_url)
      ),parent.created_by)
    on conflict do nothing returning id into child_id;
    if child_id is not null then
      insert into wadup_private.regional_packet_steps(packet_id,role) values(child_id,'categorization');
    end if;
  end loop;
  return new;
end $$;

revoke all on function wadup_private.admit_reviewed_directory_intake() from public,anon,authenticated,service_role;

create trigger admit_reviewed_directory_intake
  after update of state,result on wadup_private.regional_packet_steps
  for each row execute function wadup_private.admit_reviewed_directory_intake();

-- Send only approved lesson strategy identifiers with a leased, scoped website job.
do $$
declare
  definition text:=pg_get_functiondef('public.wadup_regional_source_worker(uuid,text,jsonb)'::regprocedure);
  previous text:='return jsonb_build_object(''allowed'',true,''source'',to_jsonb(scope)-''next_due'');';
  replacement text:=$replacement$
    return jsonb_build_object('allowed',true,'source',(to_jsonb(scope)-'next_due') || jsonb_build_object(
      'lessons',case when scope.role='website_research' then (
        select coalesce(jsonb_agg(jsonb_build_object('strategy',strategy) order by strategy),'[]'::jsonb)
        from (select distinct strategy from wadup_private.website_training_feedback
          where kind='lesson' and strategy in ('exact_branch','follow_location_menu','check_faq','check_linked_documents','check_embeds')) reviewed
      ) else '[]'::jsonb end));
$replacement$;
begin
  if strpos(definition,previous)=0 then raise exception 'Unexpected regional source scope definition'; end if;
  execute replace(definition,previous,replacement);
end $$;
