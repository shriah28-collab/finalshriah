UPDATE public.entry_rules SET rules = jsonb_set(rules, '{modules,price_compare,delete_needs_approval}', 'true'::jsonb, true) WHERE user_id IS NULL;
UPDATE public.entry_rules SET rules = jsonb_set(rules, '{modules,price_compare,delete_needs_approval}', 'true'::jsonb, true) WHERE user_id IS NOT NULL AND rules #> '{modules,price_compare}' IS NOT NULL AND rules #> '{modules,price_compare,delete_needs_approval}' IS NULL;
DROP TRIGGER IF EXISTS trg_er_module ON public.price_compare_records;
CREATE TRIGGER trg_er_module BEFORE INSERT OR UPDATE OR DELETE ON public.price_compare_records FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.er_module_trg('price_compare','','','1');
