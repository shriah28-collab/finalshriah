-- 0101: adds Purchaser column + gs_purchase_tax_meta (shop directory + seller) for the in-sheet report builder.
-- (derived from 0100) Purchase Tax worksheet becomes a full ZATCA-style purchase (input VAT) register: supplier legal data, VAT/CR numbers,
-- address, invoice classification, VAT treatment/rate, taxable/VAT/gross, payment split and bank references.
CREATE OR REPLACE FUNCTION public.gs_extra_snapshot(_key text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF _key='purchase_tax' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(
    e.id::text,
    to_char(e.entry_date,'YYYY-MM-DD'),
    coalesce(to_char(e.invoice_date,'YYYY-MM-DD'),''),
    coalesce(e.invoice_no,''),
    coalesce(e.entry_type,''),
    coalesce(c.name,''),
    coalesce(c.legal_name,''),
    coalesce(c.arabic_name,''),
    coalesce(nullif(e.supplier_vat_no,''),c.vat_number,''),
    coalesce(c.cr_number,''),
    coalesce(c.vat_status,''),
    coalesce(nullif(c.full_address,''),nullif(concat_ws(', ',nullif(c.building_number,''),nullif(c.street_name,''),nullif(c.district,''),nullif(c.city,''),nullif(c.postal_code,''),nullif(c.country,'')),''),''),
    coalesce(s.name,''),
    coalesce(e.status,''),
    coalesce(e.classification,''),
    coalesce(e.vat_treatment,''),
    coalesce(e.amount_mode,''),
    CASE WHEN e.vat_rate_bp IS NULL THEN '' ELSE trim(trailing '.' FROM trim(trailing '0' FROM round(e.vat_rate_bp/100.0,2)::text))||'%' END,
    coalesce(e.payment_type,''),
    coalesce(e.payment_status,''),
    round(coalesce(e.net_halalas,0)/100.0,2),
    round(coalesce(e.vat_halalas,0)/100.0,2),
    round(coalesce(e.gross_halalas,0)/100.0,2),
    round(greatest(coalesce(e.paid_halalas,0),coalesce(e.cash_paid_halalas,0)+coalesce(e.bank_paid_halalas,0))/100.0,2),
    round(coalesce(e.cash_paid_halalas,0)/100.0,2),
    round(coalesce(e.bank_paid_halalas,0)/100.0,2),
    round(coalesce(e.outstanding_due_halalas,0)/100.0,2),
    CASE WHEN e.recoverable THEN 'Yes' ELSE 'No' END,
    'SAR',
    coalesce(e.bank_payment_method,''),
    coalesce(e.bank_account,''),
    coalesce(e.bank_reference,''),
    CASE WHEN coalesce(e.attachment_path,'')<>'' THEN 'Yes' ELSE 'No' END,
    to_char(e.created_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD HH24:MI'),
    coalesce(e.notes,''),
    coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),''),left(e.created_by::text,6),'')
  ) ORDER BY coalesce(e.invoice_date,e.entry_date) DESC,e.created_at DESC,e.id),'[]'::jsonb) INTO r
  FROM pt_entries e LEFT JOIN purchaser_companies c ON c.id=e.company_id LEFT JOIN shops s ON s.id=e.shop_id LEFT JOIN profiles p ON p.id=e.created_by
  WHERE NOT coalesce(e.is_deleted,false) AND coalesce(e.status,'')<>'cancelled';
  RETURN r;
 END IF;
 IF _key='shop_delivery' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_array(d.id::text||'|'||x.ord,to_char(d.entry_date,'YYYY-MM-DD'),coalesce(s.name,'Unknown shop'),coalesce(x.l->>'name',''),coalesce((x.l->>'count')::numeric,0),round(CASE WHEN coalesce(d.total_count,0)>0 THEN coalesce((x.l->>'count')::numeric,0)*coalesce(d.total_amount,0)/d.total_count ELSE 0 END,2),coalesce(d.notes,'')) ORDER BY d.entry_date DESC,s.name,x.ord,d.id),'[]'::jsonb) INTO r
  FROM shop_deliveries d LEFT JOIN shops s ON s.id=d.shop_id CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.lines)='array' THEN d.lines ELSE '[]'::jsonb END) WITH ORDINALITY x(l,ord);
  RETURN r;
 END IF;
 RETURN gs_extra_snapshot_v1(_key);
END $$;
REVOKE ALL ON FUNCTION public.gs_extra_snapshot(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_extra_snapshot(text) TO service_role;

CREATE OR REPLACE FUNCTION public.gs_purchase_tax_meta() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
  'shops',(SELECT coalesce(jsonb_agg(jsonb_build_object('key',coalesce(nullif(s.display_name,''),nullif(s.name_en,''),s.name),'name',coalesce(nullif(s.display_name,''),nullif(s.name_en,''),s.name,''),'name_ar',coalesce(s.name_ar,''),'legal_name',coalesce(s.legal_name,''),'legal_name_ar',coalesce(nullif(s.legal_name_ar,''),s.name_ar,''),'vat',coalesce(s.vat_number,''),'cr',coalesce(s.cr_number,''),'address',coalesce(s.address,''),'address_ar',coalesce(s.address_ar,''),'mobile',coalesce(s.mobile,''),'sheet_name',s.name) ORDER BY s.name),'[]'::jsonb) FROM shops s WHERE s.deleted_at IS NULL),
  'seller',(SELECT coalesce(jsonb_build_object('legal_name',z.legal_name,'legal_name_ar',z.legal_name_ar,'vat',z.vat_number,'cr',z.cr_number),'{}'::jsonb) FROM zatca_seller_profile z LIMIT 1));
$$;
REVOKE ALL ON FUNCTION public.gs_purchase_tax_meta() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_purchase_tax_meta() TO service_role;
