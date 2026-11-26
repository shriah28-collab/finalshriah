CREATE OR REPLACE FUNCTION public.push_outbox_split_title() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE p int;
BEGIN
  p := position(' · ' in coalesce(NEW.title,''));
  IF p > 1 THEN
    NEW.body := left(trim(substr(NEW.title, p + 3)) || CASE WHEN coalesce(NEW.body,'') <> '' THEN ' · ' || NEW.body ELSE '' END, 300);
    NEW.title := left(trim(substr(NEW.title, 1, p - 1)), 120);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_outbox_split_title_trg ON public.push_outbox;
CREATE TRIGGER push_outbox_split_title_trg BEFORE INSERT ON public.push_outbox FOR EACH ROW EXECUTE FUNCTION public.push_outbox_split_title();
