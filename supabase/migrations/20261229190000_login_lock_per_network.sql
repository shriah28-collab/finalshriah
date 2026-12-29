-- Wrong passwords now lock only the network (IP) they came from, so a stranger cannot lock someone else out.
-- Backstop: 30 wrong tries in an hour from anywhere lock the account for 15 minutes, except on
-- networks where this account has signed in successfully before.
CREATE TABLE IF NOT EXISTS public.login_ip_state (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ip text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  last_failed_at timestamptz,
  locked_until timestamptz,
  last_ok_at timestamptz,
  PRIMARY KEY (user_id, ip)
);
ALTER TABLE public.login_ip_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.login_ip_state FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.login_ip_state TO service_role;

CREATE OR REPLACE FUNCTION public.erp_login_gate(_identifier text, _ip text)
 RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT max(t) FROM (
    SELECT s.locked_until AS t FROM public.login_ip_state s
     WHERE s.ip = _ip AND s.user_id IN (SELECT public.erp_login_match(_identifier))
    UNION ALL
    SELECT p.login_locked_until FROM public.profiles p
     WHERE p.id IN (SELECT public.erp_login_match(_identifier))
       AND NOT EXISTS (SELECT 1 FROM public.login_ip_state k
                        WHERE k.user_id = p.id AND k.ip = _ip AND k.last_ok_at > now() - interval '90 days')
  ) x WHERE t > now();
$function$;

CREATE OR REPLACE FUNCTION public.erp_login_fail_ip(_identifier text, _ip text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  p record; v_count int; v_total int; v_until timestamptz; v_left int := NULL; v_name text;
BEGIN
  FOR p IN SELECT pr.id, pr.failed_login_count, pr.last_failed_at,
                  coalesce(nullif(pr.full_name,''), nullif(pr.username,''), split_part(coalesce(pr.email,''),'@',1)) AS nm
             FROM public.profiles pr WHERE pr.id IN (SELECT public.erp_login_match(_identifier)) FOR UPDATE
  LOOP
    INSERT INTO public.login_ip_state AS s (user_id, ip, failed_count, last_failed_at)
    VALUES (p.id, _ip, 1, now())
    ON CONFLICT (user_id, ip) DO UPDATE SET
      failed_count = CASE WHEN s.last_failed_at IS NULL OR s.last_failed_at < now() - interval '1 hour' THEN 1 ELSE s.failed_count + 1 END,
      last_failed_at = now()
    RETURNING s.failed_count INTO v_count;

    v_total := CASE WHEN p.last_failed_at IS NULL OR p.last_failed_at < now() - interval '1 hour'
                    THEN 0 ELSE COALESCE(p.failed_login_count, 0) END + 1;
    IF v_total >= 30 THEN
      UPDATE public.profiles SET failed_login_count = 0, last_failed_at = now(), login_locked_until = now() + interval '15 minutes' WHERE id = p.id;
    ELSE
      UPDATE public.profiles SET failed_login_count = v_total, last_failed_at = now() WHERE id = p.id;
    END IF;

    IF v_count >= 3 THEN
      v_until := now() + interval '5 minutes';
      UPDATE public.login_ip_state SET failed_count = 0, locked_until = v_until WHERE user_id = p.id AND ip = _ip;
      v_name := coalesce(p.nm, 'A user');
      BEGIN
        INSERT INTO public.push_outbox (module, action, title, body, url, actor, target)
        SELECT 'Login Locked', 'Created', 'Login locked: ' || v_name,
               'Wrong password 3 times for ' || v_name || '. That network is blocked for 5 minutes (until '
                 || to_char(v_until AT TIME ZONE 'Asia/Riyadh', 'HH12:MI AM') || ').',
               '/settings?section=security', p.id, ur.user_id
          FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role IN ('admin', 'super_admin')) ur;
        PERFORM public.push_dispatch();
      EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Login lock alert failed: %', SQLERRM;
      END;
      BEGIN
        INSERT INTO public.app_operation_audit (user_id, module, action, status, details)
        VALUES (p.id, 'login-security', 'login_locked', 'success', jsonb_build_object('until', v_until, 'attempts', 3, 'ip', _ip));
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    ELSE
      v_left := LEAST(COALESCE(v_left, 3 - v_count), 3 - v_count);
    END IF;
  END LOOP;
  RETURN jsonb_build_object('locked_until', v_until, 'tries_left', v_left);
END $function$;

CREATE OR REPLACE FUNCTION public.erp_login_ok(_user_id uuid, _ip text)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  INSERT INTO public.login_ip_state (user_id, ip, last_ok_at) VALUES (_user_id, _ip, now())
  ON CONFLICT (user_id, ip) DO UPDATE SET last_ok_at = now(), failed_count = 0, locked_until = NULL;
$function$;

REVOKE EXECUTE ON FUNCTION public.erp_login_gate(text, text), public.erp_login_fail_ip(text, text), public.erp_login_ok(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_login_gate(text, text), public.erp_login_fail_ip(text, text), public.erp_login_ok(uuid, text) TO service_role;
