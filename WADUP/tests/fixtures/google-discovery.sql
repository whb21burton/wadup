-- Development-only synthetic fixtures. All rows are rolled back.
DO $$
DECLARE
  month_key text := to_char(now() at time zone 'America/Los_Angeles', 'YYYY-MM');
  snapshot_cutoff timestamptz := greatest(now() - interval '30 minutes', date_trunc('month',now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles');
  tile_one bigint;
  tile_two bigint;
  tile_three bigint;
  run_id bigint;
  result jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM public.google_usage_reports)
    OR EXISTS (SELECT 1 FROM public.restaurant_coverage_runs)
    OR EXISTS (SELECT 1 FROM public.restaurant_coverage_tiles) THEN
    RAISE EXCEPTION 'Fixture requires empty discovery and billing tables';
  END IF;
  INSERT INTO public.restaurant_coverage_tiles (lat,lng) VALUES (0.125,0.125) RETURNING id INTO tile_one;
  INSERT INTO public.restaurant_coverage_tiles (lat,lng) VALUES (0.25,0.25) RETURNING id INTO tile_two;
  INSERT INTO public.restaurant_coverage_tiles (lat,lng) VALUES (0.5,0.5) RETURNING id INTO tile_three;
  result := public.reserve_places_discovery(tile_one,50);
  IF result->>'status' IS DISTINCT FROM 'google_budget_snapshot_unavailable' THEN
    RAISE EXCEPTION 'Missing report did not fail closed: %',result;
  END IF;

  INSERT INTO public.google_usage_reports (batch_id,billing_month,covered_through,received_at,units)
  VALUES ('discovery-fixture',month_key,now()-interval '73 hours',now(),'{"99F9-A108-83A6":0,"BAC8-4E68-E261":0}');
  result := public.reserve_places_discovery(tile_one,50);
  IF result->>'status' IS DISTINCT FROM 'google_budget_snapshot_unavailable' THEN
    RAISE EXCEPTION 'Stale report did not fail closed: %',result;
  END IF;
  UPDATE public.google_usage_reports SET covered_through=snapshot_cutoff WHERE batch_id='discovery-fixture';
  IF NOT public.reserve_google_api_use('BAC8-4E68-E261') THEN
    RAISE EXCEPTION 'Fresh SKU billing report did not permit a synthetic reservation';
  END IF;
  result := public.read_google_usage_summary();
  IF result->'outstanding_skus'->>'BAC8-4E68-E261' IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'SKU report omitted the outstanding reservation: %',result;
  END IF;
  result := public.reserve_places_discovery(tile_one,50);
  IF result->>'status' IS DISTINCT FROM 'reserved' THEN RAISE EXCEPTION 'First claim: %',result; END IF;
  run_id := (result->>'id')::bigint;
  -- A concurrent caller cannot enter the accounting section until this transaction releases its lock.
  IF NOT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory' AND pid=pg_backend_pid()
    AND classid=412721 AND objid=1 AND granted AND mode='ExclusiveLock') THEN
    RAISE EXCEPTION 'Reservation did not acquire the transaction lock';
  END IF;
  result := public.reserve_places_discovery(tile_one,50);
  IF result->>'status' IS DISTINCT FROM 'tile_already_claimed' THEN RAISE EXCEPTION 'Duplicate claim: %',result; END IF;
  result := public.finish_places_discovery(run_id,ARRAY['wadup_synthetic_candidate','wadup_synthetic_candidate']);
  IF result->>'candidate_ids_added' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Candidate deduplication: %',result; END IF;

  result := public.reserve_places_discovery(tile_two,1);
  IF result->>'status' IS DISTINCT FROM 'daily_limit_reached' THEN RAISE EXCEPTION 'Daily limit: %',result; END IF;
  result := public.reserve_places_discovery(tile_two,50);
  IF result->>'status' IS DISTINCT FROM 'reserved' THEN RAISE EXCEPTION 'Second claim: %',result; END IF;
  run_id := (result->>'id')::bigint;
  IF (public.read_google_usage_summary()->>'outstanding')::bigint < 1 THEN
    RAISE EXCEPTION 'Interrupted or running request was not retained';
  END IF;
  result := public.finish_places_discovery(run_id,ARRAY[]::text[],'Synthetic interrupted request');
  IF result->>'status' IS DISTINCT FROM 'retry_deferred' OR
      (SELECT api_calls FROM public.restaurant_coverage_runs WHERE id=run_id) <> 1 THEN
    RAISE EXCEPTION 'Failed request must keep its reservation: %',result;
  END IF;
  -- Force both synthetic calls into the current slot, including across a quarter-hour boundary.
  UPDATE public.restaurant_coverage_runs SET started_at=clock_timestamp();
  result := public.reserve_places_discovery(tile_three,50);
  IF result->>'status' IS DISTINCT FROM 'slot_limit_reached' THEN RAISE EXCEPTION 'Slot limit: %',result; END IF;
  UPDATE public.google_usage_reports SET units='{"99F9-A108-83A6":4498}' WHERE batch_id='discovery-fixture';
  result := public.reserve_places_discovery(tile_three,50);
  IF result->>'status' IS DISTINCT FROM 'google_budget_target_reached' THEN RAISE EXCEPTION 'Monthly reserve accounting: %',result; END IF;
  UPDATE public.google_usage_reports SET units='{"99F9-A108-83A6":0}' WHERE batch_id='discovery-fixture';
  UPDATE public.restaurant_coverage_runs SET api_calls=4500 WHERE id=run_id;
  -- Move the billing coverage past completed fixture calls to isolate the worker's monthly ceiling.
  UPDATE public.google_usage_reports SET covered_through=clock_timestamp() WHERE batch_id='discovery-fixture';
  result := public.reserve_places_discovery(tile_three,50);
  IF result->>'status' IS DISTINCT FROM 'monthly_limit_reached' THEN RAISE EXCEPTION 'Monthly worker ceiling: %',result; END IF;
END
$$;
