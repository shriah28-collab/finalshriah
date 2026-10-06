ALTER TABLE public.vault_documents ADD COLUMN IF NOT EXISTS shop_id uuid REFERENCES public.shops(id) ON DELETE SET NULL;
ALTER TABLE public.vault_transactions ADD COLUMN IF NOT EXISTS shop_id uuid REFERENCES public.shops(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS vault_documents_shop_idx ON public.vault_documents(shop_id);
CREATE INDEX IF NOT EXISTS vault_transactions_shop_idx ON public.vault_transactions(shop_id);