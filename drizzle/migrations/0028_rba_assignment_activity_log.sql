CREATE OR REPLACE FUNCTION public.rba_user_roles_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_role text; v_act text; v_uid uuid := COALESCE(NEW.user_id, OLD.user_id);
BEGIN
  SELECT name INTO v_role FROM public.rba_roles WHERE id = COALESCE(NEW.role_id, OLD.role_id);
  v_act := CASE TG_OP WHEN 'INSERT' THEN 'role_assigned' WHEN 'DELETE' THEN 'role_removed'
    ELSE CASE WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'role_' || NEW.status ELSE 'shop_scope_changed' END END;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('rba_user_roles', v_uid, v_act, jsonb_build_object(
    'role', v_role, 'user_id', v_uid,
    'employee', (SELECT name FROM public.employees WHERE user_id = v_uid AND NOT is_deleted LIMIT 1),
    'previous', CASE WHEN TG_OP <> 'INSERT' THEN jsonb_build_object('status', OLD.status, 'shop_scope', OLD.shop_scope) END,
    'new', CASE WHEN TG_OP <> 'DELETE' THEN jsonb_build_object('status', NEW.status, 'shop_scope', NEW.shop_scope) END), auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS rba_user_roles_log_trg ON public.rba_user_roles;
CREATE TRIGGER rba_user_roles_log_trg AFTER INSERT OR DELETE OR UPDATE OF status, shop_scope ON public.rba_user_roles
  FOR EACH ROW EXECUTE FUNCTION public.rba_user_roles_log();

CREATE OR REPLACE FUNCTION public.rba_role_shop_scope_log() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_uid uuid; v_role text;
BEGIN
  SELECT ur.user_id, r.name INTO v_uid, v_role FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id = ur.role_id
  WHERE ur.id = COALESCE(NEW.user_role_id, OLD.user_role_id);
  IF v_uid IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  INSERT INTO public.entity_history(entity_type, entity_id, action, changes, changed_by)
  VALUES ('rba_user_roles', v_uid, CASE TG_OP WHEN 'INSERT' THEN 'shop_added' ELSE 'shop_removed' END,
    jsonb_build_object('role', v_role, 'shop', (SELECT name FROM public.shops WHERE id = COALESCE(NEW.shop_id, OLD.shop_id))), auth.uid());
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS rba_role_shop_scope_log_trg ON public.rba_role_shop_scope;
CREATE TRIGGER rba_role_shop_scope_log_trg AFTER INSERT OR DELETE ON public.rba_role_shop_scope
  FOR EACH ROW EXECUTE FUNCTION public.rba_role_shop_scope_log();