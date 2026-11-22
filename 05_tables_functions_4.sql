SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE TABLE public.notification_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token text NOT NULL,
    role text,
    platform text,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.overview_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    entry_type public.overview_entry_type NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.overview_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entry_type public.overview_entry_type NOT NULL,
    amount numeric NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    attachment_url text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    category text,
    CONSTRAINT overview_entries_amount_check CHECK ((amount >= (0)::numeric))
);

CREATE TABLE public.owner_report_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    period_label text NOT NULL,
    from_date date NOT NULL,
    to_date date NOT NULL,
    storage_path text NOT NULL,
    created_by uuid,
    created_by_name text,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.parties (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    party_type public.party_type DEFAULT 'customer'::public.party_type NOT NULL,
    phone text,
    address text,
    opening_due numeric DEFAULT 0 NOT NULL,
    opening_advance numeric DEFAULT 0 NOT NULL,
    opening_payable numeric DEFAULT 0 NOT NULL,
    opening_notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.pos_customer_opening_edits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    old_value numeric DEFAULT 0 NOT NULL,
    new_value numeric DEFAULT 0 NOT NULL,
    note text,
    changed_by uuid DEFAULT auth.uid(),
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pos_customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    phone text,
    alias text,
    opening_due numeric DEFAULT 0 NOT NULL,
    notes text,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    address text,
    credit_limit numeric DEFAULT 0 NOT NULL,
    customer_type text DEFAULT 'regular'::text NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    vat_number text,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    name_ar text,
    is_business boolean DEFAULT false NOT NULL,
    cr_number text,
    building_no text,
    street text,
    district text,
    city text,
    postal_code text,
    country text DEFAULT 'SA'::text NOT NULL
);

CREATE TABLE public.pos_opening_stock_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    old_value numeric DEFAULT 0 NOT NULL,
    new_value numeric DEFAULT 0 NOT NULL,
    note text,
    changed_by uuid DEFAULT auth.uid(),
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pos_payment_allocations (
    id uuid NOT NULL,
    payment_id uuid NOT NULL,
    sale_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL,
    receipt_amount numeric NOT NULL,
    receipt_date date NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    note text NOT NULL,
    reversed_at timestamp with time zone,
    reversed_by uuid,
    reversal_note text,
    CONSTRAINT pos_payment_allocations_amount_check CHECK ((amount > (0)::numeric))
);

CREATE TABLE public.pos_sale_edits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    changed_by uuid DEFAULT auth.uid(),
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    diff jsonb DEFAULT '{}'::jsonb NOT NULL,
    note text
);

CREATE TABLE public.price_compare_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    barcode text,
    category text,
    brand text,
    unit text,
    notes text,
    image_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    sale_price numeric,
    created_by_name text,
    created_by_role text
);

CREATE TABLE public.price_compare_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    product_id uuid NOT NULL,
    record_date date DEFAULT CURRENT_DATE NOT NULL,
    market_name text,
    supplier_name text,
    purchase_price numeric DEFAULT 0 NOT NULL,
    selling_price numeric,
    offer_price numeric,
    notes text,
    image_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text,
    email text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_disabled boolean DEFAULT false NOT NULL,
    username text,
    mobile text,
    failed_login_count integer DEFAULT 0 NOT NULL,
    last_failed_at timestamp with time zone,
    landing_page text,
    avatar_url text,
    assigned_area text,
    employee_id text,
    can_credit_sales boolean DEFAULT true NOT NULL,
    can_create_customers boolean DEFAULT true NOT NULL,
    max_discount_pct numeric DEFAULT 0 NOT NULL,
    salesman_settings jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE public.profit_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    period_from date NOT NULL,
    period_to date NOT NULL,
    scope text NOT NULL,
    shop_id uuid,
    shop_name text,
    cash_position numeric DEFAULT 0 NOT NULL,
    total_expense numeric DEFAULT 0 NOT NULL,
    net_profit numeric DEFAULT 0 NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profit_snapshots_scope_check CHECK ((scope = ANY (ARRAY['shop'::text, 'company'::text])))
);

CREATE TABLE public.pt_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entry_id uuid,
    action text NOT NULL,
    old_data jsonb,
    new_data jsonb,
    actor uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pt_company_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    doc_type text NOT NULL,
    file_path text NOT NULL,
    file_name text NOT NULL,
    file_size integer,
    mime_type text,
    uploaded_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pt_company_documents_doc_type_check CHECK ((doc_type = ANY (ARRAY['vat_certificate'::text, 'cr_certificate'::text, 'supporting'::text])))
);

CREATE TABLE public.pt_daily_ledgers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    locked_by uuid,
    locked_at timestamp with time zone,
    reopened_by uuid,
    reopened_at timestamp with time zone,
    reopen_reason text,
    lock_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pt_daily_ledgers_status_check CHECK ((status = ANY (ARRAY['open'::text, 'locked'::text])))
);

CREATE TABLE public.pt_day_verifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'final_verified'::text NOT NULL,
    image_path text NOT NULL,
    image_uploaded_at timestamp with time zone,
    final_by uuid NOT NULL,
    final_at timestamp with time zone DEFAULT now() NOT NULL,
    total_entries integer NOT NULL,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    reopened_by uuid,
    reopened_at timestamp with time zone,
    reopen_reason text
);

CREATE TABLE public.pt_entry_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entry_id uuid NOT NULL,
    path text NOT NULL,
    file_name text,
    content_type text,
    size_bytes integer,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pt_ledger_closings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ledger_id uuid NOT NULL,
    version integer NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    final_balance_halalas bigint NOT NULL,
    totals jsonb NOT NULL,
    verification_snapshot jsonb NOT NULL,
    note text,
    closed_by uuid NOT NULL,
    closed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pt_report_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    name text NOT NULL,
    configuration jsonb NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pt_report_templates_configuration_check CHECK ((jsonb_typeof(configuration) = 'object'::text)),
    CONSTRAINT pt_report_templates_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 100)))
);

CREATE TABLE public.pt_settings (
    id integer DEFAULT 1 NOT NULL,
    standard_rate_bp integer DEFAULT 1500 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT pt_settings_id_check CHECK ((id = 1)),
    CONSTRAINT pt_settings_standard_rate_bp_check CHECK (((standard_rate_bp >= 0) AND (standard_rate_bp <= 10000)))
);

CREATE TABLE public.purchaser_assignment_shops (
    assignment_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.purchaser_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    responsibility text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    notes text,
    created_by uuid DEFAULT auth.uid(),
    updated_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT purchaser_assignments_notes_check CHECK (((notes IS NULL) OR (length(notes) <= 1000))),
    CONSTRAINT purchaser_assignments_responsibility_check CHECK ((responsibility = ANY (ARRAY['purchaser'::text, 'manager'::text, 'verifier'::text])))
);

CREATE TABLE public.purchaser_cash_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchaser_user_id uuid NOT NULL,
    manager_user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    amount_halalas bigint NOT NULL,
    note text,
    status text DEFAULT 'open'::text NOT NULL,
    idempotency_key uuid NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_by uuid,
    closed_at timestamp with time zone,
    CONSTRAINT purchaser_cash_requests_amount_halalas_check CHECK ((amount_halalas > 0)),
    CONSTRAINT purchaser_cash_requests_status_check CHECK ((status = ANY (ARRAY['open'::text, 'fulfilled'::text, 'declined'::text, 'cancelled'::text])))
);

CREATE TABLE public.purchaser_cash_returns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ledger_id uuid NOT NULL,
    purchaser_user_id uuid NOT NULL,
    manager_user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    amount_halalas bigint NOT NULL,
    counted_halalas bigint,
    status text DEFAULT 'pending'::text NOT NULL,
    note text,
    reference text,
    dispute_note text,
    cancel_reason text,
    replaces_return_id uuid,
    idempotency_key uuid NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    cancelled_by uuid,
    cancelled_at timestamp with time zone,
    owner_type text DEFAULT 'purchaser'::text NOT NULL,
    CONSTRAINT purchaser_cash_returns_amount_halalas_check CHECK ((amount_halalas > 0)),
    CONSTRAINT purchaser_cash_returns_counted_halalas_check CHECK (((counted_halalas IS NULL) OR (counted_halalas >= 0))),
    CONSTRAINT purchaser_cash_returns_owner_type_check CHECK ((owner_type = ANY (ARRAY['purchaser'::text, 'admin'::text]))),
    CONSTRAINT purchaser_cash_returns_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'disputed'::text, 'cancelled'::text])))
);

CREATE TABLE public.purchaser_cash_transfers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ledger_id uuid NOT NULL,
    purchaser_user_id uuid NOT NULL,
    manager_user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    amount_halalas bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    note text,
    reference text,
    dispute_reason text,
    cancel_reason text,
    idempotency_key uuid NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    responded_at timestamp with time zone,
    responded_by uuid,
    owner_type text DEFAULT 'purchaser'::text NOT NULL,
    entry_method text DEFAULT 'manager_transfer'::text NOT NULL,
    received_source text,
    received_from_user uuid,
    verification_status text,
    verified_by uuid,
    verified_at timestamp with time zone,
    verification_note text,
    CONSTRAINT pct_entry_method_chk CHECK ((entry_method = ANY (ARRAY['manager_transfer'::text, 'self_recorded'::text]))),
    CONSTRAINT pct_verif_chk CHECK (((verification_status IS NULL) OR (verification_status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text])))),
    CONSTRAINT purchaser_cash_transfers_amount_halalas_check CHECK ((amount_halalas > 0)),
    CONSTRAINT purchaser_cash_transfers_owner_type_check CHECK ((owner_type = ANY (ARRAY['purchaser'::text, 'admin'::text]))),
    CONSTRAINT purchaser_cash_transfers_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'disputed'::text, 'cancelled'::text])))
);

CREATE TABLE public.purchaser_companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_norm text GENERATED ALWAYS AS (lower(regexp_replace(btrim(name), '\s+'::text, ' '::text, 'g'::text))) STORED,
    code text,
    code_norm text GENERATED ALWAYS AS (NULLIF(lower(btrim(COALESCE(code, ''::text))), ''::text)) STORED,
    phone text,
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    updated_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    vat_number text,
    legal_name text,
    arabic_name text,
    supplier_type text,
    vat_status text,
    cr_number text,
    country text,
    building_number text,
    street_name text,
    district text,
    city text,
    postal_code text,
    additional_number text,
    full_address text,
    contact_person text,
    mobile_number text,
    whatsapp_number text,
    email text,
    website text,
    verification_status text DEFAULT 'not_checked'::text NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    verification_notes text,
    CONSTRAINT purchaser_companies_additional_number_check CHECK (((additional_number IS NULL) OR (length(btrim(additional_number)) <= 40))),
    CONSTRAINT purchaser_companies_arabic_name_check CHECK (((arabic_name IS NULL) OR ((length(btrim(arabic_name)) >= 1) AND (length(btrim(arabic_name)) <= 300)))),
    CONSTRAINT purchaser_companies_building_number_check CHECK (((building_number IS NULL) OR (length(btrim(building_number)) <= 40))),
    CONSTRAINT purchaser_companies_city_check CHECK (((city IS NULL) OR (length(btrim(city)) <= 120))),
    CONSTRAINT purchaser_companies_code_check CHECK (((code IS NULL) OR ((length(btrim(code)) >= 1) AND (length(btrim(code)) <= 40)))),
    CONSTRAINT purchaser_companies_contact_person_check CHECK (((contact_person IS NULL) OR (length(btrim(contact_person)) <= 160))),
    CONSTRAINT purchaser_companies_country_check CHECK (((country IS NULL) OR ((length(btrim(country)) >= 1) AND (length(btrim(country)) <= 80)))),
    CONSTRAINT purchaser_companies_cr_number_check CHECK (((cr_number IS NULL) OR ((length(btrim(cr_number)) >= 1) AND (length(btrim(cr_number)) <= 40)))),
    CONSTRAINT purchaser_companies_description_check CHECK (((description IS NULL) OR (length(description) <= 1000))),
    CONSTRAINT purchaser_companies_district_check CHECK (((district IS NULL) OR (length(btrim(district)) <= 120))),
    CONSTRAINT purchaser_companies_email_check CHECK (((email IS NULL) OR (length(btrim(email)) <= 200))),
    CONSTRAINT purchaser_companies_full_address_check CHECK (((full_address IS NULL) OR (length(btrim(full_address)) <= 500))),
    CONSTRAINT purchaser_companies_legal_name_check CHECK (((legal_name IS NULL) OR ((length(btrim(legal_name)) >= 1) AND (length(btrim(legal_name)) <= 300)))),
    CONSTRAINT purchaser_companies_mobile_number_check CHECK (((mobile_number IS NULL) OR (length(btrim(mobile_number)) <= 40))),
    CONSTRAINT purchaser_companies_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 160))),
    CONSTRAINT purchaser_companies_phone_check CHECK (((phone IS NULL) OR (length(phone) <= 40))),
    CONSTRAINT purchaser_companies_postal_code_check CHECK (((postal_code IS NULL) OR (length(btrim(postal_code)) <= 20))),
    CONSTRAINT purchaser_companies_street_name_check CHECK (((street_name IS NULL) OR (length(btrim(street_name)) <= 160))),
    CONSTRAINT purchaser_companies_supplier_type_check CHECK (((supplier_type IS NULL) OR (supplier_type = ANY (ARRAY['saudi_company'::text, 'saudi_individual'::text, 'foreign_supplier'::text, 'government_entity'::text, 'other'::text])))),
    CONSTRAINT purchaser_companies_vat_status_check CHECK (((vat_status IS NULL) OR (vat_status = ANY (ARRAY['registered'::text, 'not_registered'::text, 'unknown'::text, 'pending_verification'::text])))),
    CONSTRAINT purchaser_companies_verification_notes_check CHECK (((verification_notes IS NULL) OR (length(btrim(verification_notes)) <= 1000))),
    CONSTRAINT purchaser_companies_verification_status_check CHECK ((verification_status = ANY (ARRAY['not_checked'::text, 'format_validated'::text, 'verification_pending'::text, 'manually_verified'::text, 'verification_failed'::text]))),
    CONSTRAINT purchaser_companies_website_check CHECK (((website IS NULL) OR (length(btrim(website)) <= 300))),
    CONSTRAINT purchaser_companies_whatsapp_number_check CHECK (((whatsapp_number IS NULL) OR (length(btrim(whatsapp_number)) <= 40)))
);

CREATE TABLE public.purchaser_daily_ledgers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchaser_user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    opening_halalas bigint DEFAULT 0 NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    locked_by uuid,
    locked_at timestamp with time zone,
    reopened_by uuid,
    reopened_at timestamp with time zone,
    reopen_reason text,
    lock_count integer DEFAULT 0 NOT NULL,
    owner_type text DEFAULT 'purchaser'::text NOT NULL,
    ledger_mode text DEFAULT 'individual'::text NOT NULL,
    CONSTRAINT purchaser_daily_ledgers_ledger_mode_check CHECK ((ledger_mode = ANY (ARRAY['individual'::text, 'shared'::text]))),
    CONSTRAINT purchaser_daily_ledgers_opening_halalas_check CHECK ((opening_halalas = 0)),
    CONSTRAINT purchaser_daily_ledgers_owner_type_check CHECK ((owner_type = ANY (ARRAY['purchaser'::text, 'admin'::text]))),
    CONSTRAINT purchaser_daily_ledgers_status_check CHECK ((status = ANY (ARRAY['open'::text, 'locked'::text])))
);

CREATE TABLE public.purchaser_day_verifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'final_verified'::text NOT NULL,
    image_path text NOT NULL,
    image_uploaded_at timestamp with time zone,
    final_by uuid NOT NULL,
    final_at timestamp with time zone DEFAULT now() NOT NULL,
    total_entries integer NOT NULL,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    reopened_by uuid,
    reopened_at timestamp with time zone,
    reopen_reason text,
    CONSTRAINT purchaser_day_verifications_status_check CHECK ((status = ANY (ARRAY['final_verified'::text, 'reopened'::text])))
);

CREATE TABLE public.purchaser_ledger_closings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ledger_id uuid NOT NULL,
    version integer NOT NULL,
    purchaser_user_id uuid NOT NULL,
    owner_type text DEFAULT 'purchaser'::text NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    final_balance_halalas bigint NOT NULL,
    totals jsonb NOT NULL,
    verification_snapshot jsonb NOT NULL,
    note text,
    closed_by uuid NOT NULL,
    closed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.purchaser_manager_mappings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchaser_user_id uuid NOT NULL,
    manager_user_id uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    updated_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.purchaser_module_settings (
    id smallint DEFAULT 1 NOT NULL,
    accounting_mode text DEFAULT 'daily_cash_return'::text NOT NULL,
    business_timezone text DEFAULT 'Asia/Riyadh'::text NOT NULL,
    opening_balance_zero boolean DEFAULT true NOT NULL,
    purchaser_confirmation_required boolean DEFAULT true NOT NULL,
    manager_return_confirmation_required boolean DEFAULT true NOT NULL,
    entry_verification_required boolean DEFAULT true NOT NULL,
    daily_reconciliation_required boolean DEFAULT true NOT NULL,
    final_lock_required boolean DEFAULT true NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT purchaser_module_settings_id_check CHECK ((id = 1))
);

CREATE TABLE public.purchaser_purchase_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ledger_id uuid NOT NULL,
    purchaser_user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    business_date date NOT NULL,
    company_id uuid NOT NULL,
    amount_halalas bigint NOT NULL,
    invoice_number text,
    invoice_path text,
    notes text,
    status text DEFAULT 'valid'::text NOT NULL,
    verification_status text DEFAULT 'pending'::text NOT NULL,
    void_reason text,
    voided_by uuid,
    voided_at timestamp with time zone,
    idempotency_key uuid NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    verification_note text,
    admin_override boolean DEFAULT false NOT NULL,
    owner_type text DEFAULT 'purchaser'::text NOT NULL,
    payment_type text DEFAULT 'cash'::text NOT NULL,
    bank_reference text,
    CONSTRAINT purchaser_purchase_entries_amount_halalas_check CHECK ((amount_halalas > 0)),
    CONSTRAINT purchaser_purchase_entries_owner_type_check CHECK ((owner_type = ANY (ARRAY['purchaser'::text, 'admin'::text]))),
    CONSTRAINT purchaser_purchase_entries_status_check CHECK ((status = ANY (ARRAY['valid'::text, 'voided'::text]))),
    CONSTRAINT purchaser_purchase_entries_verification_status_check CHECK ((verification_status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text, 'correction_requested'::text]))),
    CONSTRAINT purchaser_purchase_payment_type_chk CHECK ((payment_type = ANY (ARRAY['cash'::text, 'bank'::text, 'due'::text])))
);

CREATE TABLE public.purchaser_shop_ledger_modes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    mode text NOT NULL,
    effective_from date NOT NULL,
    changed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT purchaser_shop_ledger_modes_mode_check CHECK ((mode = ANY (ARRAY['shared'::text, 'separate'::text])))
);

CREATE TABLE public.purchaser_shop_verifiers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_id uuid NOT NULL,
    user_id uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.purchaser_transaction_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entity text NOT NULL,
    entity_id uuid NOT NULL,
    action text NOT NULL,
    purchaser_user_id uuid,
    shop_id uuid,
    old_data jsonb,
    new_data jsonb,
    reason text,
    actor uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.purchaser_verifier_mappings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchaser_user_id uuid NOT NULL,
    verifier_user_id uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    updated_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.rba_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid DEFAULT auth.uid(),
    target_user_id uuid,
    role_id uuid,
    role_name text,
    action_type text NOT NULL,
    old_value jsonb,
    new_value jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.rba_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    permission_key text NOT NULL,
    module text NOT NULL,
    section text,
    feature text,
    action text NOT NULL,
    description text
);

CREATE TABLE public.rba_role_cashier_scope (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_role_id uuid NOT NULL,
    cashier_id uuid NOT NULL
);

CREATE TABLE public.rba_role_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_id uuid NOT NULL,
    permission_key text NOT NULL
);

CREATE TABLE public.rba_role_pm_shops (
    role_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    kind text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rba_role_pm_shops_kind_check CHECK ((kind = ANY (ARRAY['entry'::text, 'verify'::text])))
);

CREATE TABLE public.rba_role_shop_scope (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_role_id uuid NOT NULL,
    shop_id uuid NOT NULL
);

CREATE TABLE public.rba_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text,
    icon text DEFAULT 'shield'::text NOT NULL,
    color text DEFAULT 'primary'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rba_roles_status_check CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text])))
);

CREATE TABLE public.rba_user_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    permission_key text NOT NULL,
    allowed boolean DEFAULT true NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.rba_user_role_shops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    assigned_by uuid,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rba_user_role_shops_status_check CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text])))
);

CREATE TABLE public.rba_user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    assigned_by uuid,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    all_shops boolean DEFAULT false NOT NULL,
    shop_scope text DEFAULT 'specific'::text NOT NULL,
    CONSTRAINT rba_user_roles_shop_scope_chk CHECK ((shop_scope = ANY (ARRAY['specific'::text, 'all_view'::text, 'hide'::text]))),
    CONSTRAINT rba_user_roles_status_chk CHECK ((status = ANY (ARRAY['active'::text, 'disabled'::text])))
);

CREATE TABLE public.rba_user_settings (
    user_id uuid NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    access_disabled boolean DEFAULT false NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    all_shops boolean DEFAULT false NOT NULL,
    designation text,
    notes text
);

CREATE TABLE public.rba_user_shops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    assigned_by uuid,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.sale_line_costs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_table text NOT NULL,
    sale_id uuid NOT NULL,
    line_key text NOT NULL,
    product_id uuid,
    qty numeric DEFAULT 0 NOT NULL,
    selling_price numeric DEFAULT 0 NOT NULL,
    fifo_cost numeric DEFAULT 0 NOT NULL,
    profit numeric DEFAULT 0 NOT NULL,
    layers_used jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sale_line_costs_sale_table_check CHECK ((sale_table = ANY (ARRAY['shop_sales'::text, 'salesman_sales'::text])))
);

CREATE TABLE public.sales_return_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    return_id uuid NOT NULL,
    product_id uuid,
    name text NOT NULL,
    qty numeric NOT NULL,
    price numeric DEFAULT 0 NOT NULL,
    line_value numeric DEFAULT 0 NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sales_return_items_qty_check CHECK ((qty > (0)::numeric))
);

CREATE TABLE public.sales_returns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    invoice_number bigint,
    customer_id uuid,
    customer_name text,
    customer_mobile text,
    total_qty numeric DEFAULT 0 NOT NULL,
    return_value numeric DEFAULT 0 NOT NULL,
    refund_type text DEFAULT 'due_reduction'::text NOT NULL,
    refund_amount numeric DEFAULT 0 NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    return_number text,
    reason text,
    processed_by_name text,
    CONSTRAINT sales_returns_refund_type_check CHECK ((refund_type = ANY (ARRAY['due_reduction'::text, 'cash'::text, 'credit'::text])))
);

CREATE VIEW public.sale_returned_qty_v WITH (security_invoker='true') AS
 SELECT sr.sale_id,
    COALESCE((sri.product_id)::text, sri.name) AS item_key,
    sum(sri.qty) AS returned_qty,
    sum(sri.line_value) AS returned_value
   FROM (public.sales_returns sr
     JOIN public.sales_return_items sri ON ((sri.return_id = sr.id)))
  GROUP BY sr.sale_id, COALESCE((sri.product_id)::text, sri.name);

CREATE TABLE public.salesman_cash_deposits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    deposit_date date DEFAULT CURRENT_DATE NOT NULL,
    amount numeric NOT NULL,
    method text NOT NULL,
    reference_number text,
    notes text,
    status text DEFAULT 'pending'::text NOT NULL,
    admin_notes text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    attachment_url text,
    attachment_mime text,
    CONSTRAINT salesman_cash_deposits_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT salesman_cash_deposits_method_check CHECK ((method = ANY (ARRAY['cash'::text, 'bank'::text, 'online_transfer'::text]))),
    CONSTRAINT salesman_cash_deposits_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);

CREATE TABLE public.salesman_customer_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    party_id uuid NOT NULL,
    shop_name text,
    area text,
    gps_lat numeric,
    gps_lng numeric,
    photo_url text,
    credit_limit numeric DEFAULT 0 NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    name_ar text,
    vat_number text,
    cr_number text,
    city text,
    postal_code text,
    building_number text,
    street_name text,
    district text,
    additional_number text,
    business_type text,
    contact_person text,
    alt_phone text,
    email text,
    shop_photo_url text,
    customer_photo_url text,
    payment_terms text,
    created_by uuid,
    CONSTRAINT salesman_customer_assignments_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text])))
);

CREATE TABLE public.salesman_expense_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    expense_date date DEFAULT CURRENT_DATE NOT NULL,
    category text NOT NULL,
    amount numeric NOT NULL,
    description text,
    status text DEFAULT 'pending'::text NOT NULL,
    admin_notes text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    attachment_url text,
    attachment_mime text,
    CONSTRAINT salesman_expenses_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT salesman_expenses_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);

CREATE TABLE public.salesman_gallery_permissions (
    salesman_id uuid NOT NULL,
    status text DEFAULT 'not_granted'::text NOT NULL,
    granted_at timestamp with time zone,
    revoked_at timestamp with time zone,
    last_sync_at timestamp with time zone,
    total_photos integer DEFAULT 0 NOT NULL,
    device_info text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT salesman_gallery_permissions_status_check CHECK ((status = ANY (ARRAY['not_granted'::text, 'granted'::text, 'revoked'::text])))
);

CREATE TABLE public.salesman_gallery_photos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    file_name text,
    storage_path text NOT NULL,
    thumb_path text,
    mime_type text,
    file_size bigint,
    width integer,
    height integer,
    taken_at timestamp with time zone,
    device_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_location_status (
    user_id uuid NOT NULL,
    lat double precision,
    lng double precision,
    accuracy real,
    speed real,
    heading real,
    battery integer,
    address text,
    permission_state text DEFAULT 'unknown'::text NOT NULL,
    tracking_enabled boolean DEFAULT true NOT NULL,
    last_seen_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    accuracy real,
    speed real,
    heading real,
    battery integer,
    address text,
    source text DEFAULT 'web'::text,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    message text,
    type text DEFAULT 'info'::text NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    read_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    attachment_url text,
    attachment_type text,
    attachment_name text,
    scheduled_at timestamp with time zone,
    delivered_at timestamp with time zone,
    ack_required boolean DEFAULT false NOT NULL,
    ack_at timestamp with time zone,
    batch_id uuid,
    status text DEFAULT 'sent'::text NOT NULL,
    device_info jsonb,
    CONSTRAINT salesman_notifications_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'critical'::text])))
);

CREATE TABLE public.salesman_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    sale_id uuid,
    customer_id uuid,
    amount numeric DEFAULT 0 NOT NULL,
    method text DEFAULT 'cash'::text NOT NULL,
    notes text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_personal_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    name text NOT NULL,
    category text,
    brand text,
    unit text DEFAULT 'PCS'::text,
    barcode text,
    image_url text,
    purchase_price numeric(14,2) NOT NULL,
    selling_price numeric(14,2) DEFAULT 0 NOT NULL,
    opening_stock numeric(14,3) DEFAULT 0 NOT NULL,
    supplier text,
    expiry_date date,
    notes text,
    is_active boolean DEFAULT true NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    name_bn text,
    name_ar text,
    item_code text,
    description text,
    compare_price numeric,
    tax_rate numeric DEFAULT 15 NOT NULL,
    min_stock numeric DEFAULT 0 NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    show_stock boolean DEFAULT true NOT NULL,
    gallery_image_urls text[] DEFAULT '{}'::text[] NOT NULL,
    category_id uuid,
    category_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    CONSTRAINT salesman_personal_products_purchase_price_check CHECK ((purchase_price >= (0)::numeric)),
    CONSTRAINT salesman_personal_products_selling_price_check CHECK ((selling_price >= (0)::numeric))
);

CREATE TABLE public.salesman_personal_sale_lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid NOT NULL,
    name text NOT NULL,
    qty numeric(14,3) NOT NULL,
    price numeric(14,2) NOT NULL,
    purchase_price numeric(14,2) DEFAULT 0 NOT NULL,
    revenue numeric(14,2) DEFAULT 0 NOT NULL,
    cost numeric(14,2) DEFAULT 0 NOT NULL,
    profit numeric(14,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_personal_stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid NOT NULL,
    type text NOT NULL,
    qty numeric(14,3) NOT NULL,
    unit_cost numeric(14,2) DEFAULT 0 NOT NULL,
    ref_type text,
    ref_id uuid,
    note text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT salesman_personal_stock_movements_type_check CHECK ((type = ANY (ARRAY['opening'::text, 'add'::text, 'sale'::text, 'damage'::text, 'adjustment'::text, 'return'::text])))
);

CREATE VIEW public.salesman_personal_stock_view WITH (security_invoker='true') AS
 SELECT p.id AS product_id,
    p.salesman_id,
    (COALESCE(sum(m.qty), (0)::numeric))::numeric(14,3) AS current_stock
   FROM (public.salesman_personal_products p
     LEFT JOIN public.salesman_personal_stock_movements m ON ((m.product_id = p.id)))
  WHERE (p.is_deleted = false)
  GROUP BY p.id, p.salesman_id;

CREATE TABLE public.salesman_sale_drafts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    label text,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_sale_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid,
    name text NOT NULL,
    qty numeric DEFAULT 0 NOT NULL,
    price numeric DEFAULT 0 NOT NULL,
    cost numeric DEFAULT 0 NOT NULL,
    line_total numeric DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    invoice_number text NOT NULL,
    customer_id uuid,
    customer_name text DEFAULT 'Walk-in'::text NOT NULL,
    customer_mobile text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    discount numeric DEFAULT 0 NOT NULL,
    tax numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    paid_amount numeric DEFAULT 0 NOT NULL,
    due_amount numeric DEFAULT 0 NOT NULL,
    payment_method text DEFAULT 'cash'::text NOT NULL,
    status text DEFAULT 'completed'::text NOT NULL,
    notes text,
    attachment_url text,
    txn_date timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_settings_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    changed_by uuid NOT NULL,
    setting_key text NOT NULL,
    old_value jsonb,
    new_value jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_stock (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity numeric DEFAULT 0 NOT NULL,
    min_stock numeric DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.salesman_stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity numeric NOT NULL,
    movement_type text NOT NULL,
    reference_id uuid,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT salesman_stock_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['received'::text, 'sold'::text, 'returned'::text, 'adjustment'::text])))
);

CREATE TABLE public.salesman_stock_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid NOT NULL,
    requested_qty numeric NOT NULL,
    approved_qty numeric,
    status text DEFAULT 'pending'::text NOT NULL,
    notes text,
    admin_notes text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT salesman_stock_requests_requested_qty_check CHECK ((requested_qty > (0)::numeric)),
    CONSTRAINT salesman_stock_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);

CREATE TABLE public.salesman_stock_returns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity numeric NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    notes text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT salesman_stock_returns_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT salesman_stock_returns_reason_check CHECK ((reason = ANY (ARRAY['unsold'::text, 'damaged'::text, 'expired'::text, 'wrong_product'::text, 'other'::text]))),
    CONSTRAINT salesman_stock_returns_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'received'::text, 'rejected'::text])))
);

CREATE TABLE public.salesman_targets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    month text NOT NULL,
    sales_target numeric DEFAULT 0 NOT NULL,
    collection_target numeric DEFAULT 0 NOT NULL,
    new_customers_target integer DEFAULT 0 NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    target_type text DEFAULT 'sales_amount'::text NOT NULL,
    period_type text DEFAULT 'monthly'::text NOT NULL,
    period_start date,
    period_end date,
    invoice_count_target integer DEFAULT 0 NOT NULL,
    product_qty_target numeric DEFAULT 0 NOT NULL,
    category_target jsonb DEFAULT '{}'::jsonb NOT NULL,
    bonus_type text DEFAULT 'fixed'::text NOT NULL,
    bonus_value numeric DEFAULT 0 NOT NULL,
    bonus_calc_mode text DEFAULT 'fixed_on_reach'::text NOT NULL,
    bonus_tiers jsonb DEFAULT '[]'::jsonb NOT NULL,
    commission_type text DEFAULT 'percentage'::text NOT NULL,
    commission_value numeric DEFAULT 0 NOT NULL,
    commission_applies_on text DEFAULT 'total_sales'::text NOT NULL,
    conditions jsonb DEFAULT '{"paid_only": true, "exclude_deleted": true, "exclude_returned": true, "exclude_cancelled": true}'::jsonb NOT NULL,
    reward_types jsonb DEFAULT '["bonus"]'::jsonb NOT NULL,
    penalty_rules jsonb DEFAULT '{"warning": true, "no_bonus": true, "manager_approval": false, "reduce_commission": false}'::jsonb NOT NULL,
    notification_thresholds jsonb DEFAULT '[25, 50, 75, 90, 100, 110, 125, 150]'::jsonb NOT NULL,
    bonus_status text DEFAULT 'pending'::text NOT NULL,
    bonus_paid_amount numeric DEFAULT 0 NOT NULL,
    bonus_payment_date date,
    bonus_payment_ref text,
    commission_paid_amount numeric DEFAULT 0 NOT NULL
);

CREATE TABLE public.shop_ad_popup (
    id integer DEFAULT 1 NOT NULL,
    title text,
    message text,
    image_url text,
    button_text text,
    button_link text,
    is_active boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT shop_ad_popup_id_check CHECK ((id = 1))
);

CREATE TABLE public.shop_ads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text,
    subtitle text,
    image_url text,
    button_text text,
    button_link text,
    placement text DEFAULT 'home'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    start_date timestamp with time zone,
    end_date timestamp with time zone,
    priority integer DEFAULT 0 NOT NULL,
    view_count integer DEFAULT 0 NOT NULL,
    click_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    link_type text DEFAULT 'none'::text NOT NULL,
    link_value text,
    sort_order integer DEFAULT 0 NOT NULL,
    CONSTRAINT shop_ads_link_type_check CHECK ((link_type = ANY (ARRAY['none'::text, 'product'::text, 'category'::text, 'url'::text]))),
    CONSTRAINT shop_ads_placement_chk CHECK ((placement = ANY (ARRAY['home'::text, 'success'::text, 'both'::text])))
);

CREATE TABLE public.shop_banners (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    image_url text NOT NULL,
    link_url text,
    title text,
    title_bn text,
    title_ar text,
    message text,
    message_bn text,
    message_ar text,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    description text,
    start_date timestamp with time zone,
    end_date timestamp with time zone,
    link_type text DEFAULT 'none'::text NOT NULL,
    link_value text,
    CONSTRAINT shop_banners_link_type_check CHECK ((link_type = ANY (ARRAY['none'::text, 'product'::text, 'category'::text, 'url'::text])))
);

CREATE TABLE public.shop_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_bn text,
    icon text,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    name_ar text,
    slug text
);

CREATE SEQUENCE public.shop_code_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.shop_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    shop_id uuid NOT NULL,
    cashier_id uuid,
    entry_type text NOT NULL,
    pos_sale numeric DEFAULT 0 NOT NULL,
    cash_sale numeric DEFAULT 0 NOT NULL,
    bank_sale numeric DEFAULT 0 NOT NULL,
    credit_sale numeric DEFAULT 0 NOT NULL,
    difference numeric DEFAULT 0 NOT NULL,
    purchase_amount numeric DEFAULT 0 NOT NULL,
    withdraw_amount numeric DEFAULT 0 NOT NULL,
    notes text,
    attachment_url text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ocr_scan_id uuid,
    ocr_original_amount numeric,
    ocr_confidence text,
    expense_amount numeric DEFAULT 0 NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    due_receivable numeric DEFAULT 0 NOT NULL,
    CONSTRAINT shop_entries_entry_type_check CHECK ((entry_type = ANY (ARRAY['sale'::text, 'purchase'::text, 'withdraw'::text, 'expense'::text])))
);

CREATE TABLE public.shop_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    message text,
    type public.shop_notification_type DEFAULT 'important'::public.shop_notification_type NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    is_pinned boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid
);

CREATE TABLE public.shop_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number integer NOT NULL,
    customer_name text NOT NULL,
    customer_mobile text NOT NULL,
    customer_address text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    status public.shop_order_status DEFAULT 'pending'::public.shop_order_status NOT NULL,
    notes text,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

ALTER TABLE ONLY public.shop_orders REPLICA IDENTITY FULL;

CREATE SEQUENCE public.shop_orders_order_number_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.shop_popup_ads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text,
    subtitle text,
    image_url text,
    button_text text,
    button_link text,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    auto_minimize_seconds integer DEFAULT 5 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    link_type text DEFAULT 'none'::text NOT NULL,
    link_value text,
    CONSTRAINT shop_popup_ads_auto_minimize_seconds_check CHECK ((auto_minimize_seconds = ANY (ARRAY[0, 3, 5]))),
    CONSTRAINT shop_popup_ads_link_type_chk CHECK ((link_type = ANY (ARRAY['none'::text, 'product'::text, 'category'::text, 'url'::text])))
);

CREATE TABLE public.shop_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_bn text,
    description text,
    image_url text,
    price numeric DEFAULT 0 NOT NULL,
    stock numeric DEFAULT 0 NOT NULL,
    category_id uuid,
    warehouse_item_id uuid,
    is_visible boolean DEFAULT true NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    show_stock boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    item_code text,
    min_stock numeric DEFAULT 0 NOT NULL,
    location text,
    search_keywords text[] DEFAULT '{}'::text[] NOT NULL,
    purchase_price numeric DEFAULT 0 NOT NULL,
    barcode text,
    tax_rate numeric DEFAULT 15 NOT NULL,
    tax_inclusive boolean DEFAULT true NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    gallery_image_urls text[] DEFAULT '{}'::text[] NOT NULL,
    name_ar text,
    category_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    compare_price numeric
);

CREATE VIEW public.shop_products_public AS
 SELECT id,
    name,
    name_bn,
    name_ar,
    description,
    image_url,
    gallery_image_urls,
    price,
    compare_price,
    stock,
    show_stock,
    min_stock,
    category_id,
    category_ids,
    warehouse_item_id,
    item_code,
    barcode,
    tax_rate,
    tax_inclusive,
    is_visible,
    is_featured,
    sort_order,
    search_keywords,
    location,
    created_at,
    updated_at
   FROM public.shop_products
  WHERE ((is_visible = true) AND (COALESCE(is_deleted, false) = false));

CREATE VIEW public.shop_products_safe AS
 SELECT id,
    name,
    name_bn,
    description,
    image_url,
    price,
    stock,
    category_id,
    warehouse_item_id,
    is_visible,
    is_featured,
    show_stock,
    sort_order,
    created_at,
    updated_at,
    created_by,
    item_code,
    min_stock,
    location,
    search_keywords,
        CASE
            WHEN public.can_view_cost() THEN purchase_price
            ELSE NULL::numeric
        END AS purchase_price,
    barcode,
    tax_rate,
    tax_inclusive,
    is_deleted,
    deleted_at,
    deleted_by,
    gallery_image_urls,
    name_ar,
    category_ids,
    compare_price
   FROM public.shop_products p
  WHERE ((auth.uid() IS NOT NULL) OR ((is_visible = true) AND (COALESCE(is_deleted, false) = false)));

CREATE SEQUENCE public.shop_purchase_number_seq
    START WITH 1000
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.shop_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_number integer DEFAULT nextval('public.shop_purchase_number_seq'::regclass) NOT NULL,
    supplier_name text NOT NULL,
    supplier_mobile text,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    tax numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    notes text,
    attachment_url text,
    status text DEFAULT 'completed'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    memo_date date
);

CREATE TABLE public.shop_visit_v2_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid,
    salesman_id uuid NOT NULL,
    customer_id uuid,
    customer_name text NOT NULL,
    shop_name text,
    sale_amount numeric DEFAULT 0 NOT NULL,
    photo_url text NOT NULL,
    lat numeric,
    lng numeric,
    gps_accuracy numeric,
    captured_address text,
    location_status text DEFAULT 'captured'::text NOT NULL,
    photo_captured_at timestamp with time zone DEFAULT now() NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    device_time timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_type text DEFAULT 'cash'::text NOT NULL,
    cash_amount numeric DEFAULT 0 NOT NULL,
    bank_amount numeric DEFAULT 0 NOT NULL,
    credit_amount numeric DEFAULT 0 NOT NULL,
    is_zero_sale boolean DEFAULT false NOT NULL
);

CREATE TABLE public.shop_visits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salesman_id uuid NOT NULL,
    customer_id uuid,
    customer_name text NOT NULL,
    is_new_shop boolean DEFAULT false NOT NULL,
    photo_url text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    address text,
    gps_accuracy double precision,
    battery_pct integer,
    network_status text,
    device_time timestamp with time zone,
    distance_from_customer_m double precision,
    notes text,
    status text DEFAULT 'verified'::text NOT NULL,
    suspicious_reasons text[],
    visited_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.shops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    opening_cash numeric(14,2) DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    shop_type public.shop_type DEFAULT 'full_erp'::public.shop_type NOT NULL,
    shop_code text DEFAULT ('SH-'::text || lpad((nextval('public.shop_code_seq'::regclass))::text, 4, '0'::text)) NOT NULL,
    display_name text,
    logo_url text,
    status text DEFAULT 'active'::text NOT NULL,
    vat_number text,
    cr_number text,
    license_number text,
    legal_name text,
    mobile text,
    alt_mobile text,
    whatsapp text,
    email text,
    country text,
    city text,
    region text,
    district text,
    postal_code text,
    address text,
    description text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    name_en text,
    name_ar text,
    legal_name_ar text,
    unified_number text,
    reg_identifier text,
    reg_expiry date,
    landline text,
    website text,
    street_en text,
    street_ar text,
    building_number text,
    additional_number text,
    short_address text,
    address_ar text,
    invoice_name_en text,
    invoice_name_ar text,
    invoice_contact text,
    invoice_address_en text,
    invoice_address_ar text,
    invoice_notes text,
    internal_notes text,
    CONSTRAINT shops_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text, 'archived'::text])))
);

CREATE TABLE public.stock_count_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    product_id uuid NOT NULL,
    product_name text NOT NULL,
    system_qty numeric NOT NULL,
    physical_qty numeric NOT NULL,
    diff_qty numeric NOT NULL,
    diff_value numeric DEFAULT 0 NOT NULL,
    reason text,
    note text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.stock_count_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    product_id uuid NOT NULL,
    barcode text,
    name text NOT NULL,
    category text,
    purchase_price numeric DEFAULT 0 NOT NULL,
    frozen_qty numeric DEFAULT 0 NOT NULL,
    physical_qty numeric,
    counted_at timestamp with time zone,
    counted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.stock_count_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    count_date date DEFAULT CURRENT_DATE NOT NULL,
    shop_id uuid,
    status text DEFAULT 'draft'::text NOT NULL,
    blind_count boolean DEFAULT false NOT NULL,
    scan_mode text DEFAULT 'manual'::text NOT NULL,
    total_products integer DEFAULT 0 NOT NULL,
    counted_products integer DEFAULT 0 NOT NULL,
    diff_qty numeric DEFAULT 0 NOT NULL,
    diff_value numeric DEFAULT 0 NOT NULL,
    created_by uuid,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    stock_applied boolean DEFAULT false NOT NULL,
    stock_applied_at timestamp with time zone,
    stock_applied_by uuid,
    CONSTRAINT stock_count_sessions_scan_mode_check CHECK ((scan_mode = ANY (ARRAY['manual'::text, 'increment'::text]))),
    CONSTRAINT stock_count_sessions_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'in_progress'::text, 'completed'::text, 'approved'::text])))
);

CREATE TABLE public.stock_transfer_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transfer_id uuid NOT NULL,
    action text NOT NULL,
    actor uuid,
    actor_name text,
    meta jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.stock_transfer_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transfer_id uuid NOT NULL,
    product_id uuid NOT NULL,
    product_name text NOT NULL,
    barcode text,
    qty numeric NOT NULL,
    unit text,
    purchase_price numeric DEFAULT 0 NOT NULL,
    sale_price numeric DEFAULT 0 NOT NULL,
    line_value numeric DEFAULT 0 NOT NULL,
    warehouse_stock_snapshot numeric,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stock_transfer_items_qty_check CHECK ((qty > (0)::numeric))
);

CREATE TABLE public.stock_transfers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transfer_no text NOT NULL,
    transfer_date date DEFAULT CURRENT_DATE NOT NULL,
    salesman_id uuid NOT NULL,
    reference_no text,
    remarks text,
    status text DEFAULT 'draft'::text NOT NULL,
    total_products integer DEFAULT 0 NOT NULL,
    total_qty numeric DEFAULT 0 NOT NULL,
    total_value numeric DEFAULT 0 NOT NULL,
    allow_negative boolean DEFAULT false NOT NULL,
    created_by uuid,
    sent_by uuid,
    sent_at timestamp with time zone,
    accepted_by uuid,
    accepted_at timestamp with time zone,
    rejected_by uuid,
    rejected_at timestamp with time zone,
    reject_reason text,
    cancelled_by uuid,
    cancelled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stock_transfers_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'pending'::text, 'completed'::text, 'cancelled'::text, 'rejected'::text])))
);

CREATE TABLE public.sub_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category_id uuid NOT NULL,
    name text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type public.txn_type NOT NULL,
    shop_id uuid,
    amount numeric(14,2) NOT NULL,
    payment_method public.pay_method DEFAULT 'cash'::public.pay_method NOT NULL,
    notes text,
    attachment_url text,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    category text,
    subcategory text,
    cashier text,
    source text,
    source_ref_id uuid,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.user_page_access (
    user_id uuid NOT NULL,
    page_key text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL
);

CREATE TABLE public.user_shop_access (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    shop_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE VIEW public.v_cash_holders WITH (security_invoker='true') AS
 WITH received_in AS (
         SELECT cash_flow_cash_in.recipient_user_id AS user_id,
            COALESCE(sum(cash_flow_cash_in.amount), (0)::numeric) AS amt
           FROM public.cash_flow_cash_in
          WHERE ((NOT cash_flow_cash_in.is_deleted) AND (cash_flow_cash_in.recipient_user_id IS NOT NULL))
          GROUP BY cash_flow_cash_in.recipient_user_id
        ), received_handovers AS (
         SELECT cash_handovers.to_user AS user_id,
            COALESCE(sum(cash_handovers.amount), (0)::numeric) AS amt
           FROM public.cash_handovers
          WHERE ((NOT cash_handovers.is_deleted) AND (cash_handovers.status = 'accepted'::public.cash_handover_status))
          GROUP BY cash_handovers.to_user
        ), given_handovers AS (
         SELECT cash_handovers.from_user AS user_id,
            COALESCE(sum(cash_handovers.amount), (0)::numeric) AS amt
           FROM public.cash_handovers
          WHERE ((NOT cash_handovers.is_deleted) AND (cash_handovers.status = 'accepted'::public.cash_handover_status))
          GROUP BY cash_handovers.from_user
        ), spent_purchases AS (
         SELECT cash_flow_purchases.purchaser AS user_id,
            COALESCE(sum(cash_flow_purchases.cash_amount), (0)::numeric) AS amt
           FROM public.cash_flow_purchases
          WHERE ((NOT cash_flow_purchases.is_deleted) AND (cash_flow_purchases.purchaser IS NOT NULL) AND (cash_flow_purchases.verify_status <> 'rejected'::public.cf_verify_status))
          GROUP BY cash_flow_purchases.purchaser
        ), returned AS (
         SELECT cash_returns.from_user AS user_id,
            COALESCE(sum(cash_returns.amount), (0)::numeric) AS amt
           FROM public.cash_returns
          WHERE (NOT cash_returns.is_deleted)
          GROUP BY cash_returns.from_user
        )
 SELECT p.id AS user_id,
    COALESCE(p.full_name, p.email, p.username, 'User'::text) AS display_name,
    (COALESCE(ri.amt, (0)::numeric) + COALESCE(rh.amt, (0)::numeric)) AS total_received,
    COALESCE(gh.amt, (0)::numeric) AS total_given,
    COALESCE(sp.amt, (0)::numeric) AS total_spent,
    COALESCE(rt.amt, (0)::numeric) AS total_returned,
    ((((COALESCE(ri.amt, (0)::numeric) + COALESCE(rh.amt, (0)::numeric)) - COALESCE(gh.amt, (0)::numeric)) - COALESCE(sp.amt, (0)::numeric)) - COALESCE(rt.amt, (0)::numeric)) AS balance
   FROM (((((public.profiles p
     LEFT JOIN received_in ri ON ((ri.user_id = p.id)))
     LEFT JOIN received_handovers rh ON ((rh.user_id = p.id)))
     LEFT JOIN given_handovers gh ON ((gh.user_id = p.id)))
     LEFT JOIN spent_purchases sp ON ((sp.user_id = p.id)))
     LEFT JOIN returned rt ON ((rt.user_id = p.id)))
  WHERE (((((COALESCE(ri.amt, (0)::numeric) + COALESCE(rh.amt, (0)::numeric)) + COALESCE(gh.amt, (0)::numeric)) + COALESCE(sp.amt, (0)::numeric)) + COALESCE(rt.amt, (0)::numeric)) > (0)::numeric);

CREATE VIEW public.v_cash_reconciliation WITH (security_invoker='true') AS
 SELECT day_date,
    shop_id,
    COALESCE(( SELECT sum(c.amount) AS sum
           FROM public.cash_flow_cash_in c
          WHERE ((c.day_date = d.day_date) AND (NOT (c.shop_id IS DISTINCT FROM d.shop_id)) AND (NOT c.is_deleted))), (0)::numeric) AS cash_in,
    COALESCE(( SELECT sum(h.amount) AS sum
           FROM public.cash_handovers h
          WHERE ((h.day_date = d.day_date) AND (NOT (h.shop_id IS DISTINCT FROM d.shop_id)) AND (h.status = 'accepted'::public.cash_handover_status) AND (NOT h.is_deleted))), (0)::numeric) AS distributed,
    COALESCE(( SELECT sum(p.cash_amount) AS sum
           FROM public.cash_flow_purchases p
          WHERE ((p.day_date = d.day_date) AND (NOT (p.shop_id IS DISTINCT FROM d.shop_id)) AND (NOT p.is_deleted))), (0)::numeric) AS purchases,
    COALESCE(( SELECT sum(r.amount) AS sum
           FROM public.cash_returns r
          WHERE ((r.day_date = d.day_date) AND (NOT (r.shop_id IS DISTINCT FROM d.shop_id)) AND (NOT r.is_deleted))), (0)::numeric) AS returns
   FROM ( SELECT DISTINCT cash_flow_cash_in.day_date,
            cash_flow_cash_in.shop_id
           FROM public.cash_flow_cash_in
          WHERE (NOT cash_flow_cash_in.is_deleted)
        UNION
         SELECT DISTINCT cash_handovers.day_date,
            cash_handovers.shop_id
           FROM public.cash_handovers
          WHERE (NOT cash_handovers.is_deleted)
        UNION
         SELECT DISTINCT cash_flow_purchases.day_date,
            cash_flow_purchases.shop_id
           FROM public.cash_flow_purchases
          WHERE (NOT cash_flow_purchases.is_deleted)
        UNION
         SELECT DISTINCT cash_returns.day_date,
            cash_returns.shop_id
           FROM public.cash_returns
          WHERE (NOT cash_returns.is_deleted)) d;

CREATE TABLE public.vault_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    action_type text NOT NULL,
    due_date date,
    responsible_user_id uuid,
    notes text,
    is_done boolean DEFAULT false NOT NULL,
    done_at timestamp with time zone,
    done_by uuid,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.vault_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    parent_id uuid,
    kind text DEFAULT 'document'::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vault_categories_kind_check CHECK ((kind = ANY (ARRAY['document'::text, 'transaction'::text])))
);

CREATE TABLE public.vault_document_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    version_label text,
    file_path text,
    file_name text,
    mime text,
    issue_date date,
    expiry_date date,
    renewal_cost numeric,
    notes text,
    is_current boolean DEFAULT true NOT NULL,
    kind text DEFAULT 'upload'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.vault_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    category_id uuid,
    folder_id uuid,
    doc_number text,
    issued_by text,
    issue_date date,
    expiry_date date,
    renewal_date date,
    responsible_user_id uuid,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    notes text,
    reminder_days integer[] DEFAULT '{30,7}'::integer[] NOT NULL,
    custom_reminders date[] DEFAULT '{}'::date[] NOT NULL,
    is_sensitive boolean DEFAULT false NOT NULL,
    allowed_roles text[] DEFAULT '{}'::text[] NOT NULL,
    allowed_users uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    renewal_fee_pending boolean DEFAULT false NOT NULL,
    is_archived boolean DEFAULT false NOT NULL,
    archived_at timestamp with time zone,
    archived_by uuid,
    created_by uuid DEFAULT auth.uid(),
    updated_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    shop_id uuid
);

CREATE TABLE public.vault_favorites (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    document_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.vault_folders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.vault_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    txn_type text DEFAULT 'payment'::text NOT NULL,
    category_id uuid,
    amount numeric NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    party text,
    payment_method text DEFAULT 'cash'::text NOT NULL,
    reference text,
    document_id uuid,
    version_id uuid,
    notes text,
    receipt_path text,
    receipt_mime text,
    created_by uuid DEFAULT auth.uid(),
    updated_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    shop_id uuid,
    CONSTRAINT vault_transactions_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT vault_transactions_txn_type_check CHECK ((txn_type = ANY (ARRAY['payment'::text, 'receipt'::text])))
);

CREATE TABLE public.warehouse_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_name text NOT NULL,
    quantity numeric(14,2) DEFAULT 0 NOT NULL,
    purchase_price numeric(14,2) DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.warehouse_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    party_name text NOT NULL,
    entry_type public.wh_entry_type NOT NULL,
    payment_status public.wh_pay_status DEFAULT 'cash'::public.wh_pay_status NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    paid_amount numeric DEFAULT 0 NOT NULL,
    remaining_due numeric DEFAULT 0 NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    attachment_url text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    party_id uuid,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.warehouse_stock_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    product_name text NOT NULL,
    old_qty numeric NOT NULL,
    new_qty numeric NOT NULL,
    diff_qty numeric NOT NULL,
    note text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.website_activity_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    action text NOT NULL,
    entity_type text,
    entity_id uuid,
    title text NOT NULL,
    subtitle text,
    amount numeric,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.website_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_bn text,
    name_ar text,
    icon text,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.website_customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    phone text,
    alias text,
    address text,
    customer_type text DEFAULT 'regular'::text NOT NULL,
    opening_due numeric DEFAULT 0 NOT NULL,
    credit_limit numeric DEFAULT 0 NOT NULL,
    notes text,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE SEQUENCE public.website_order_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.website_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number integer DEFAULT nextval('public.website_order_number_seq'::regclass) NOT NULL,
    customer_name text NOT NULL,
    customer_mobile text,
    customer_address text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    notes text,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.website_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    sale_id uuid,
    amount numeric NOT NULL,
    method text DEFAULT 'cash'::text NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    kind text DEFAULT 'payment_in'::text NOT NULL,
    notes text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.website_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    name_bn text,
    name_ar text,
    description text,
    image_url text,
    gallery_image_urls text[] DEFAULT '{}'::text[] NOT NULL,
    price numeric DEFAULT 0 NOT NULL,
    purchase_price numeric DEFAULT 0 NOT NULL,
    tax_rate numeric DEFAULT 0 NOT NULL,
    stock numeric DEFAULT 0 NOT NULL,
    min_stock numeric DEFAULT 0 NOT NULL,
    category_id uuid,
    category_ids uuid[],
    item_code text,
    barcode text,
    is_visible boolean DEFAULT true NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    show_stock boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE SEQUENCE public.website_purchase_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.website_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_number integer DEFAULT nextval('public.website_purchase_number_seq'::regclass) NOT NULL,
    supplier_name text NOT NULL,
    supplier_mobile text,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    tax numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    notes text,
    attachment_url text,
    status text DEFAULT 'completed'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE SEQUENCE public.website_sale_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.website_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_number integer DEFAULT nextval('public.website_sale_number_seq'::regclass) NOT NULL,
    customer_id uuid,
    customer_name text NOT NULL,
    customer_mobile text,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    discount numeric DEFAULT 0 NOT NULL,
    tax numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    paid_amount numeric DEFAULT 0 NOT NULL,
    due_amount numeric DEFAULT 0 NOT NULL,
    payment_method text DEFAULT 'cash'::text NOT NULL,
    payment_breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text,
    status text DEFAULT 'completed'::text NOT NULL,
    order_id uuid,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE public.website_settings (
    id integer DEFAULT 1 NOT NULL,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT website_settings_id_check CHECK ((id = 1))
);

ALTER TABLE ONLY public.website_settings REPLICA IDENTITY FULL;

CREATE TABLE public.wholesale_expense_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.wholesale_expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    expense_date date DEFAULT CURRENT_DATE NOT NULL,
    category_id uuid,
    category text NOT NULL,
    amount numeric(14,2) NOT NULL,
    payment_method public.pay_method DEFAULT 'cash'::public.pay_method NOT NULL,
    notes text,
    reference_no text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    paid_from text DEFAULT 'cash'::text NOT NULL,
    customer_id uuid,
    bank_account text,
    CONSTRAINT wholesale_expenses_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT wholesale_expenses_paid_from_check CHECK ((paid_from = ANY (ARRAY['cash'::text, 'bank'::text, 'customer'::text])))
);

CREATE TABLE public.wholesale_stock_checks (
    product_id uuid NOT NULL,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    checked_by uuid
);

CREATE SEQUENCE public.zatca_cn_no_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE SEQUENCE public.zatca_dn_no_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.zatca_egs (
    id integer DEFAULT 1 NOT NULL,
    environment text DEFAULT 'sandbox'::text NOT NULL,
    egs_name text DEFAULT 'EGS-1'::text NOT NULL,
    egs_serial text DEFAULT ('1-ShRiAh|2-ERP|3-'::text || (gen_random_uuid())::text) NOT NULL,
    branch_name text DEFAULT 'Main Branch'::text NOT NULL,
    industry text DEFAULT 'Wholesale'::text NOT NULL,
    invoice_types text DEFAULT '1100'::text NOT NULL,
    onboarding_status text DEFAULT 'not_configured'::text NOT NULL,
    csr_generated_at timestamp with time zone,
    compliance_csid_at timestamp with time zone,
    compliance_checks jsonb,
    production_csid_at timestamp with time zone,
    certificate_expires_at timestamp with time zone,
    last_test_at timestamp with time zone,
    last_test_ok boolean,
    last_error text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT zatca_egs_environment_check CHECK ((environment = ANY (ARRAY['sandbox'::text, 'simulation'::text, 'production'::text]))),
    CONSTRAINT zatca_egs_id_check CHECK ((id = 1))
);

CREATE TABLE public.zatca_egs_secrets (
    id integer DEFAULT 1 NOT NULL,
    private_key_hex text,
    public_key_der_b64 text,
    csr_b64 text,
    compliance_token text,
    compliance_secret text,
    compliance_request_id text,
    production_token text,
    production_secret text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT zatca_egs_secrets_id_check CHECK ((id = 1))
);

CREATE TABLE public.zatca_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid,
    event text NOT NULL,
    status text,
    detail jsonb,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE SEQUENCE public.zatca_icv_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE SEQUENCE public.zatca_inv_no_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.zatca_invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    icv bigint DEFAULT nextval('public.zatca_icv_seq'::regclass) NOT NULL,
    invoice_number text,
    sale_id uuid,
    invoice_type text NOT NULL,
    doc_type text DEFAULT 'invoice'::text NOT NULL,
    original_invoice_id uuid,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    supply_date date,
    currency text DEFAULT 'SAR'::text NOT NULL,
    payment_means text,
    seller jsonb NOT NULL,
    buyer jsonb NOT NULL,
    lines jsonb NOT NULL,
    totals jsonb NOT NULL,
    qr_tlv text,
    zatca_status text DEFAULT 'not_submitted'::text NOT NULL,
    zatca_response jsonb,
    invoice_hash text,
    previous_hash text,
    signed_xml text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    note_reason text,
    note_reason_code text,
    environment text,
    submitted_at timestamp with time zone,
    validation jsonb,
    display jsonb,
    CONSTRAINT zatca_invoices_doc_type_check CHECK ((doc_type = ANY (ARRAY['invoice'::text, 'credit'::text, 'debit'::text]))),
    CONSTRAINT zatca_invoices_invoice_type_check CHECK ((invoice_type = ANY (ARRAY['standard'::text, 'simplified'::text])))
);

CREATE TABLE public.zatca_seller_profile (
    id integer DEFAULT 1 NOT NULL,
    legal_name text DEFAULT 'Azzouz WholeSale'::text NOT NULL,
    legal_name_ar text DEFAULT 'عزوز للجملة'::text NOT NULL,
    vat_number text DEFAULT '311339561300003'::text NOT NULL,
    cr_number text,
    building_no text,
    street text,
    district text,
    city text DEFAULT 'Makkah'::text,
    postal_code text,
    country_subdivision text,
    country text DEFAULT 'SA'::text NOT NULL,
    additional_address text,
    phone text DEFAULT '0553687388'::text,
    email text,
    logo_url text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    website text,
    CONSTRAINT zatca_seller_profile_id_check CHECK ((id = 1))
);

ALTER TABLE ONLY public.shop_orders ALTER COLUMN order_number SET DEFAULT nextval('public.shop_orders_order_number_seq'::regclass);
