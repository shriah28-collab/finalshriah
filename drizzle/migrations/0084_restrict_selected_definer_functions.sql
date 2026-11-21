CREATE OR REPLACE FUNCTION public.archive_salesman_day(_user_id uuid, _date date)
 RETURNS salesman_daily_routes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_from TIMESTAMPTZ := (_date::timestamptz);
  v_to   TIMESTAMPTZ := (_date + 1)::timestamptz;
  v_existing public.salesman_daily_routes;
  v_result   public.salesman_daily_routes;
  v_pings JSONB;
  v_arr JSONB;
  v_len INT;
  v_first JSONB;
  v_last  JSONB;
  v_dist NUMERIC := 0;
  v_moving BIGINT := 0;
  v_idle BIGINT := 0;
  v_max NUMERIC := 0;
  v_speed_sum NUMERIC := 0;
  v_speed_n INT := 0;
  v_stops INT := 0;
  v_visits INT := 0;
  v_visit_ms BIGINT := 0;
  i INT;
  a JSONB; b JSONB;
  lat1 NUMERIC; lng1 NUMERIC; lat2 NUMERIC; lng2 NUMERIC;
  dlat NUMERIC; dlng NUMERIC; s NUMERIC; d NUMERIC;
  dt_ms BIGINT;
  in_stop BOOLEAN := false;
  stop_start TIMESTAMPTZ;
  in_zone BOOLEAN;
  visit_start TIMESTAMPTZ; visit_end TIMESTAMPTZ;
  cust RECORD;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> _user_id
     AND NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager')) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF _user_id IS NULL OR _date IS NULL THEN
    RAISE EXCEPTION 'user_id and date are required';
  END IF;

  SELECT * INTO v_existing FROM public.salesman_daily_routes
    WHERE user_id = _user_id AND route_date = _date FOR UPDATE;

  IF v_existing.id IS NOT NULL AND v_existing.is_locked THEN
    RETURN v_existing;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'lat', lat, 'lng', lng,
      't', to_char(captured_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'sp', speed, 'ac', accuracy, 'bt', battery
    ) ORDER BY captured_at
  ), '[]'::jsonb)
  INTO v_pings
  FROM public.salesman_locations
  WHERE user_id = _user_id
    AND captured_at >= v_from AND captured_at < v_to;

  v_arr := v_pings;
  v_len := jsonb_array_length(v_arr);

  IF v_len = 0 THEN
    INSERT INTO public.salesman_daily_routes AS r
      (user_id, route_date, is_locked, locked_at)
    VALUES (_user_id, _date, (_date < CURRENT_DATE), CASE WHEN _date < CURRENT_DATE THEN now() ELSE NULL END)
    ON CONFLICT (user_id, route_date) DO UPDATE
      SET updated_at = now(),
          is_locked = (r.route_date < CURRENT_DATE),
          locked_at = CASE WHEN r.route_date < CURRENT_DATE AND r.locked_at IS NULL THEN now() ELSE r.locked_at END
    RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  v_first := v_arr->0;
  v_last  := v_arr->(v_len - 1);

  FOR i IN 1..(v_len - 1) LOOP
    a := v_arr->(i - 1);
    b := v_arr->i;
    lat1 := (a->>'lat')::numeric; lng1 := (a->>'lng')::numeric;
    lat2 := (b->>'lat')::numeric; lng2 := (b->>'lng')::numeric;
    dlat := radians(lat2 - lat1);
    dlng := radians(lng2 - lng1);
    s := sin(dlat/2)^2 + cos(radians(lat1))*cos(radians(lat2))*sin(dlng/2)^2;
    d := 2 * 6371000 * asin(sqrt(s));
    v_dist := v_dist + d;
    dt_ms := EXTRACT(EPOCH FROM ((b->>'t')::timestamptz - (a->>'t')::timestamptz))*1000;
    IF dt_ms > 0 AND dt_ms < 5*60*1000 THEN
      IF d > 5 THEN
        v_moving := v_moving + dt_ms;
        IF dt_ms > 0 THEN
          v_speed_sum := v_speed_sum + (d/dt_ms)*1000;
          v_speed_n := v_speed_n + 1;
        END IF;
        IF in_stop THEN
          v_stops := v_stops + 1;
          in_stop := false;
        END IF;
      ELSE
        v_idle := v_idle + dt_ms;
        IF NOT in_stop THEN
          in_stop := true;
          stop_start := (a->>'t')::timestamptz;
        END IF;
      END IF;
      IF (b->>'sp') IS NOT NULL THEN
        v_max := GREATEST(v_max, (b->>'sp')::numeric);
      END IF;
    END IF;
  END LOOP;
  IF in_stop THEN v_stops := v_stops + 1; END IF;

  FOR cust IN
    SELECT gps_lat, gps_lng
      FROM public.salesman_customer_assignments
     WHERE salesman_id = _user_id
       AND gps_lat IS NOT NULL AND gps_lng IS NOT NULL
  LOOP
    in_zone := false;
    visit_start := NULL;
    visit_end := NULL;
    FOR i IN 0..(v_len - 1) LOOP
      a := v_arr->i;
      lat1 := (a->>'lat')::numeric; lng1 := (a->>'lng')::numeric;
      dlat := radians(cust.gps_lat - lat1);
      dlng := radians(cust.gps_lng - lng1);
      s := sin(dlat/2)^2 + cos(radians(lat1))*cos(radians(cust.gps_lat))*sin(dlng/2)^2;
      d := 2 * 6371000 * asin(sqrt(s));
      IF d <= 100 THEN
        IF NOT in_zone THEN in_zone := true; visit_start := (a->>'t')::timestamptz; END IF;
        visit_end := (a->>'t')::timestamptz;
      ELSIF in_zone THEN
        IF EXTRACT(EPOCH FROM (visit_end - visit_start))*1000 >= 3*60*1000 THEN
          v_visits := v_visits + 1;
          v_visit_ms := v_visit_ms + (EXTRACT(EPOCH FROM (visit_end - visit_start))*1000)::bigint;
        END IF;
        in_zone := false;
      END IF;
    END LOOP;
    IF in_zone AND visit_start IS NOT NULL THEN
      IF EXTRACT(EPOCH FROM (visit_end - visit_start))*1000 >= 3*60*1000 THEN
        v_visits := v_visits + 1;
        v_visit_ms := v_visit_ms + (EXTRACT(EPOCH FROM (visit_end - visit_start))*1000)::bigint;
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.salesman_daily_routes AS r (
    user_id, route_date, start_time, end_time,
    first_lat, first_lng, last_lat, last_lng,
    total_distance_m, moving_time_ms, idle_time_ms,
    max_speed_kmh, avg_speed_kmh,
    total_visits, total_visit_duration_ms, total_stops,
    total_pings, route_points, is_locked, locked_at
  ) VALUES (
    _user_id, _date,
    (v_first->>'t')::timestamptz, (v_last->>'t')::timestamptz,
    (v_first->>'lat')::numeric, (v_first->>'lng')::numeric,
    (v_last->>'lat')::numeric,  (v_last->>'lng')::numeric,
    v_dist, v_moving, v_idle,
    v_max * 3.6,
    CASE WHEN v_speed_n > 0 THEN (v_speed_sum / v_speed_n) * 3.6 ELSE 0 END,
    v_visits, v_visit_ms, v_stops,
    v_len, v_arr,
    (_date < CURRENT_DATE),
    CASE WHEN _date < CURRENT_DATE THEN now() ELSE NULL END
  )
  ON CONFLICT (user_id, route_date) DO UPDATE SET
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    first_lat = EXCLUDED.first_lat, first_lng = EXCLUDED.first_lng,
    last_lat = EXCLUDED.last_lat,   last_lng = EXCLUDED.last_lng,
    total_distance_m = EXCLUDED.total_distance_m,
    moving_time_ms = EXCLUDED.moving_time_ms,
    idle_time_ms = EXCLUDED.idle_time_ms,
    max_speed_kmh = EXCLUDED.max_speed_kmh,
    avg_speed_kmh = EXCLUDED.avg_speed_kmh,
    total_visits = EXCLUDED.total_visits,
    total_visit_duration_ms = EXCLUDED.total_visit_duration_ms,
    total_stops = EXCLUDED.total_stops,
    total_pings = EXCLUDED.total_pings,
    route_points = EXCLUDED.route_points,
    is_locked = EXCLUDED.is_locked,
    locked_at = COALESCE(r.locked_at, EXCLUDED.locked_at),
    updated_at = now()
  WHERE r.is_locked = false OR EXCLUDED.is_locked = true
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.archive_salesman_day(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_salesman_day(uuid, date) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.trace_cash(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fifo_consume(uuid, text, uuid, numeric, text, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pos_customer_balance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pos_customer_balance(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.trace_cash(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fifo_consume(uuid, text, uuid, numeric, text, uuid, text, boolean) TO service_role;