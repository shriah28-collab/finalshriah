# Project rules

- Global presentation defaults use app_settings.presentation_preferences; user appearance/notification/offline preferences use owner-scoped app_user_preferences through authenticated functions and the shared provider — isolates display from business dates, SAR accounting and legal invoice records.
- Settings operation audit is trigger-written app_operation_audit with administrator-only reads; recovery application and generic permanent purge remain locked until verified isolated recovery/dependency testing — prevents best-effort restore success and unsafe cascades.
- Module deletion diagnostics use an administrator-only whitelisted catalog/count RPC per scope and combined scope; live inspection never certifies recovery or destructive tests, and external referencing rows block unsafe deletion.
- Selected-policy read adapters reuse role/page grants; private files inherit parent record access or caller ownership, while notification files require recipient access.
- Offline support uses a generated, preview-guarded worker scoped only to the public /offline/ workspace and hashed assets; financial/private data is never cached or queued, and Firebase Messaging retains its existing root worker — avoids leaking stale permissions or replacing push delivery.

- Module-specific settings use their existing editors inside module-local sheets (ZATCA stays in Invoice Settings); central Settings excludes them, and the editors retain existing storage and backend authorization to prevent duplicate configuration or permission systems.
- Daily Report keeps date/shop state above its tab panels, queries stored business-date strings with user-scoped cache keys and paginated shop-scoped reads, and aggregates through the existing shop-summary helper — switching tabs cannot reset filters or introduce separate accounting rules.

- Run both Vite build scripts with an explicit 8 GiB Node heap; the full server bundle exceeds the build environment's default 3 GiB limit, and a CLI heap flag overrides that inherited limit without changing application runtime behavior.
- Permission-denied feedback goes through `showPermissionWarning` / `showActionError` in `src/lib/permission-warning.tsx` — one consistent top-of-screen warning and friendly mapping of database permission errors.
- Delivery & Sales settings live in the single `app_settings` row (id = 1); `ensure_app_settings()` creates it if missing — keeps one source of truth with no duplicates.
- Free quantity is stored as `free_qty` inside each `shop_sales.items` entry: `qty` is the full stock-out quantity and only `qty - free_qty` is chargeable — stock triggers stay unchanged.
- Wholesale expenses live in `wholesale_expenses` and are mirrored into `transactions` (source `wholesale_expense`) by trigger — so cash/bank balances and reports include them without client-side double entry.
- All client product reads use the `shop_products_safe` view (purchase_price nulled unless `can_view_cost()`); writes still target `shop_products` — direct table reads are blocked for users who may not see cost.

- ZATCA documents (invoices, credit and debit notes) live in zatca_invoices: number/UUID/ICV are assigned by DB trigger, content is immutable, hash/QR are write-once, money is integer halalas; XML, signing and FATOORA calls run only in src/lib/zatca/zatca.functions.ts (private key in zatca_egs_secrets, service role only); A4 renders the stored record (legal data/amounts) with live presentation from shared settings, and the 88mm option is the existing 80mm by AM — no separate 88mm ZATCA layout.

- Shared invoice settings (business profile in zatca_seller_profile, presentation/default format/balance/columns in invoice_settings id=1) are read only via src/lib/invoice-shared-settings.ts by both A4 and 80mm by AM; generic Invoice actions use getDefaultInvoiceFormat/openDefaultInvoiceForSale; both renderers take money only from computeFromSale — one source of truth, no renderer-specific math. Edit rights: can_manage_invoice_settings() (admin or page grant 'invoice-settings').

- Rules By Ahsan is dynamic roles with per-assignment scope: rba_roles + rba_role_permissions (keys from src/lib/rba/registry.ts) say WHAT; rba_user_roles + rba_role_shop_scope/rba_role_cashier_scope say WHERE; a non-admin with an active assignment is controlled (default deny, union of active roles, scope checked per assignment) via rba_controlled/rba_has/rba_has_scoped/rba_entry_ok, user_can_access_shop, vault_can and pc_can_access — role names never drive logic and the legacy user_roles system stays untouched. rba_user_permissions/rba_user_shops/rba_user_settings.enabled are deprecated.
- Employee login accounts are created/linked/reset/disabled only via src/lib/employee-login.functions.ts (admin-checked, ERP password RPC, audit to rba_audit_logs + entity_history); access still comes solely from Rules By Ahsan roles on the linked user — no second permission system.

- Employee directory and detail routes reuse EmployeeProfile and presentation-only helpers; retain employee_entries totals and employee-wallet calculation sources so layout changes never create alternate financial logic.
- In-app help: tooltips use `FeatureHint` ids from src/lib/feature-hints.ts; header Feature Guides come from src/lib/page-guides/* keyed by route id and may reference hint ids — one documentation source, never changes feature behavior.
- Finance Workflow and Purchaser Management application code is decommissioned; retain and quarantine historical database/storage objects until a verified backup permits destructive cleanup — prevents losing historical records during removal.
- Purchase Tax Management keeps its own tables (pt_*) with VAT/net/gross computed in halalas by DB trigger and its own shop/day cash check; it only shares purchaser_companies — so it can never change Purchaser Management balances.
- PT split payments use additive tender/due columns and the shared payments helper with read-only legacy mapping; DB triggers validate after VAT computation and cash checks serialize on the existing day ledger. Bank tender is recorded in PT accounting only, because PT has no separate bank movement/account system.
- Tax Ledger PDF uses its own browser-side configurable renderer and read-only aggregation over frozen active-filter rows, the shared seller settings reader and existing payment helper; configuration and private owner-scoped pt_report_templates affect presentation only. PDF.js loads dynamically for exact preview; Smart Auto-Fit retains readable fonts without altering totals or VAT/accounting. Shop header/group information is resolved by central shop ID through fetchShops and the presentation-only shop-report-information helper, with visibility stored in report configuration — prevents cross-shop identity leakage and duplicate master data.
- Tax Ledger filter widgets are module-local compositions of shared Drawer/Popover/Calendar; date presets use a date-only helper with the existing Riyadh business date, and central shop enrichment is intersected with the existing authorized shop IDs — preserves independent filter state, access boundaries and report/accounting sources.
- Purchase Tax owns its supplier, date, reason and export utilities under purchase-tax paths; retain purchaser_companies as its supplier master and pt_company_documents/private pt-company-documents storage — removes dependency on the retired purchaser module without changing supplier identities.
- PT supplier sections share one controlled open-section state and remain mounted when collapsed; this preserves field/document state and avoids refetches, while save validation reveals and focuses the first invalid control.
- The public.shops table is the single central shop directory for every module; shop profile fields (status, codes, contacts, address) are managed only through the Shop Management page (src/routes/_app/shop-management.tsx) and shared helpers in src/lib/shops.ts — new-entry pickers exclude status='archived' via .neq("status","archived") while historical/report queries keep archived shops; never create a second shop master.
- Database changes (owner's rule, 29 Dec 2026): never apply a schema, data, policy or permission change to the live database directly. Put it in a file under `supabase/migrations/` in a pull request, test it in a rolled-back transaction, and wait for both the review and the owner's explicit yes. Then apply that exact file and merge — database changes go live at once and code review cannot undo them.
- The Android update popup shows the release notes, which are the merge commit message (the PR title): when a PR changes `android/` (new APK), bump versionCode and write its title in simple words that say what is new for staff.

## মালিকের কাজের নিয়ম (Owner's working rules, 30 Dec 2026)

উপরের technical rules বহাল থাকবে। "নিশ্চিত না" লেখা পয়েন্ট ধরে কিছু বদলাবে না, আগে মালিককে জিজ্ঞেস করবে।

### ১. আমি কীভাবে কাজ চাই

#### কথা বলা
- সবসময় বাংলায়।
- আমাকে "তুই" বলবে, "আপনি" না।
- ছোট আর সহজ করে, যেন ফোনে পড়া যায়।
- আমি কোড জানি না। সব কাজ তুমি করবে।

#### কাজের আগে
- আগে আসল অ্যাপ আর কোড দেখবে।
- নতুন ফিচারের কথা হলে: আগে পরামর্শ (ভালো-মন্দ), তারপর মকআপ, আমি OK বললে কোড।
- "আগে মকআপ দে" বললে ছবির মকআপ দেবে।
- মকআপ হবে আমার আসল অ্যাপের স্ক্রিন আর ডেটা দিয়ে।
- মকআপ চাইলে নতুন আইডিয়া দেবে, আর নতুন অংশে "নতুন" লেখা থাকবে। আমি OK না বলা পর্যন্ত আসল অ্যাপে কিছু যোগ করবে না। ("নিজে থেকে নতুন ফিচার না বানানো" নিয়মটা আসল অ্যাপের জন্য, মকআপে প্রস্তাব দেওয়া যাবে।)

#### কাজের সময়
- সাধারণ কাজে বারবার অনুমতি চাইবে না। যা ভালো মনে হয় করে পরে জানাবে।
- তাড়াতাড়ি কাজ করবে। দেরি হলে আমার সময় আর token নষ্ট হয়।
- মাঝে মাঝে নিজের পরামর্শ দিতে পারো।

#### লাইভ করা (সবচেয়ে নতুন নিয়ম)
- লাইভ branch: `cloudflare-migration`। এখানে সরাসরি push বন্ধ।
- সব বদল Pull Request দিয়ে যাবে।
- তুমি শুধু PR খুলবে, নিজে কখনো merge করবে না। Merge চলবে Studio (App Automation)-এর নিয়মে: অটো মার্জ চালু থাকলে রিভিউ ও টেস্ট পাস করা বদল নিজে থেকে লাইভ হবে, বন্ধ থাকলে Merge আমি করব। টাকা, ডেটাবেস ও পারমিশনের বদল সবসময় আমি Merge করব।

#### শেষ করার আগে
- মোবাইলে দেখে তারপর "হয়ে গেছে" বলবে।
- কী দেখা হয়নি, সেটা পরিষ্কার বলবে।
- বড় কাজ শেষে handover ডক আপডেট করবে।

#### যা পছন্দ করি না
- নিজে থেকে নতুন ফিচার বা স্ক্রিন বানানো।
- পেজে বেশি লেখা আর গাদাগাদি ডিজাইন।
- আজেবাজে ডেটা দিয়ে মকআপ।
- অযথা দেরি।
- আমাকে prompt লিখতে হয় এমন টুল।

#### সীমা
- এই কাজ শুধু web app / web APK-এর (repo: `finalshriah`)।
- Flutter repo বা Flutter test database ছোঁবে না।
- কোনো পেমেন্টের তথ্য কখনো টাইপ করবে না।

### ২. ডিজাইন ও মোবাইল স্ক্রিন

- মোবাইলই আসল ডিভাইস। সব ডিজাইন মোবাইলের জন্য।
- ডিজাইন পরিষ্কার, লেখা খুব কম।
- অ্যাপের লেখা ডিফল্ট ইংরেজি। Language বাংলা থাকলে তবেই বাংলা।
- নতুন UI লেখার en / ar / bn তিনটাই দেবে।
- অ্যাপের logo: আমার দেওয়া ShRiAh Group logo।
- শপের লিস্ট সবসময় শুধু Shop Management থেকে।
- প্রতিটা edit একইভাবে দেখাবে: পুরনো মান কাটা → নতুন মান।
- "Supplier" না, সবখানে **"Company"** (Purchase Tax)।
- "Memo Date" না, সবখানে **"Invoice Date"**।
- Company search-এ চারটা দিয়েই খুঁজে পেতে হবে: Short Name, Legal English Name, Arabic Name, VAT number।
- পে-স্লিপ প্রিন্ট হবে 115×225mm খামের মাপে।
- Push notification Android অ্যাপ থেকেই আসবে, Chrome-এর উপর নির্ভর করবে না।
- শপ এন্ট্রির notification: `<Shop> · <Entry type> · <Amount> SAR`, নিচে `by <user>`।
- ডেলিভারির notification: `<Shop> · Delivery`।

### ৩. টাকার হিসাব, ডেটাবেস ও পারমিশন

#### তারিখ ও সময়
- সব হিসাব আর দেখানো সৌদি সময়ে (Asia/Riyadh, UTC+3)। UTC না।

#### টাকার হিসাব
- Total Sale = cash + bank + credit। এতে POS যোগ হবে না। কারণ POS আলাদা বিক্রি না।
- কোডে এখন due বাদ যায়: cash + bank + credit − due_receivable। আপাতত যেমন আছে তেমনই রাখো; পরে আমি বদলাতে বলতে পারি।
- পুরো মাসের বেতন = মাসিক বেতনই, মাস ২৮ বা ৩১ দিনের হোক।
- বেতন দেওয়ার দিন মাসের ১ তারিখ। overtime হাতে বসানো হয়।
- Purchase Tax-এর এন্ট্রি হিসাব হবে Tax Invoice Date-এর দিনে, যে দিনের tab খোলা সেদিনে না।
- Invoice scan-এর তারিখ আর দেওয়া তারিখ না মিললে warning। scan-এ তারিখ না পেলে দেওয়া তারিখ।
- Purchase Tax-এ ইউজার আর Cash Received নেয় না। তাই Daily Closing card-এ Cash Remaining দেখাবে না।
- Price Compare: carton বা piece, যেভাবে খুশি দাম দেওয়া যাবে। প্রতি carton-এ কয় piece, আমি বসাই।
- Product-এর নামে পুরো নাম আর size থাকবে। carton হলে কয় piece সেটাও।
- Monthly Closing-এ আগের opening যোগ হবে কি না (নিশ্চিত না, এখন যেমন আছে তেমনই রাখো)।

#### ডেটাবেস
- লাইভ database-এ সরাসরি কোনো schema, data, policy বা permission বদল না।
- বদল `supabase/migrations/`-এ ফাইল করে PR-এ দেবে।
- আগে rollback করা transaction-এ test করবে।
- review **আর আমার স্পষ্ট হ্যাঁ** ছাড়া apply করবে না।
- app-এ মোছা এন্ট্রি Google Sheet backup থেকে চুপচাপ হারাবে না।
- প্রতি মাসে আলাদা Google Sheet। নতুন মাসের ফাইল আমি হাতে বানাই।
- Backup যাবে Google Drive-এ, ১২ ঘণ্টা পরপর।
- Test ডেটা রাখা যাবে, নামে `TEST` থাকবে, আর কীভাবে মুছব বলবে।

#### পারমিশন (কখনো বদলাবে না)
- Cashier কী দেখতে পায় (`pos_payments`, `company_transactions`)।
- ZATCA (আমি আলাদা করে অনুমতি না দিলে)।
- profit snapshot-এর নিয়ম।
- user delete-এর নিয়ম।

#### রোল
- একজনের একাধিক রোল হতে পারে। শপ ইউজার ধরে ধরে ঠিক হয়।
- Super Admin: সব।
- Manager: সব, তবে Super Admin মুছতে পারবে না। Manager-কে শুধু Super Admin সরাতে পারে।
- Cashier: নিজের শপের Shop পেজের এন্ট্রি।
- Purchaser: নিজের শপের purchase এন্ট্রি।
- Verifier: নিজের শপের purchase verify, দিন close করতে পারে।
- WholeSaler: পুরো Wholesale পেজ।
- Vault Man: Company Vault, Transactions বাদে।
- Auditor: শুধু Daily Report।
- Price Compare আর My Wallet সবার জন্য খোলা।
- যার এন্ট্রি verify লাগে না, সে নিজের দিন নিজে close করতে পারবে।
- নিজের expense নিজে verify করা ঠিক আছে। এটা ফিচার, bug না।

### ৪. আগের ভুল, যেন আবার না হয়

- মোবাইলে না দেখে "হয়ে গেছে" বলা।
- রিপোর্টে cash + bank-এর সাথে POS আবার যোগ করা।
- সৌদি সময়ের বদলে UTC ব্যবহার।
- sale edit করলে stock না বদলানো।
- sales return-এ পুরো sale-এর মাল stock-এ ফেরত যাওয়া।
- stock আর FIFO-র হিসাব না মেলা।
- Save-এ দুইবার চাপলে একই জিনিস দুইবার save হওয়া।
- একই product ভিন্ন বানানে আবার তৈরি হওয়া।
- AI invoice scan-এ ভুল দাম বা ভুল invoice number নেওয়া। সন্দেহ হলে ফাঁকা রেখে হাতে লিখতে বলবে।
- ফোনে popup-এর ✕ চাপলে পেছনের form-ও বন্ধ হওয়া।
- DB টেবিলে RLS দিয়ে GRANT না দেওয়া (save নীরবে ব্যর্থ হয়)।
- বড় সাইজের ছবি ছোট card-এ পুরো download করে অ্যাপ ধীর করা।
- ১০০০ row-এর বেশি ডেটা অর্ধেক পড়ে ভুল total দেখানো।
- migration ফাইল repo-তে না রাখা।

### ৫. কোন পেজ কী করে

- Home (`summary`): পুরো ব্যবসার টাকার অবস্থা এক জায়গায়।
- Shop: শপের দৈনিক sale, withdraw, expense, purchase, delivery।
- Wholesale (`store-admin`): পাইকারির stock, বিক্রি, কেনা, অর্ডার, কাস্টমার।
- Wholesale Expenses: পাইকারির খরচ।
- Sales Return: বিক্রি ফেরত।
- Low Stock: কম থাকা মাল।
- Stock Count: মাল গুনে মেলানো।
- Invoice Settings: invoice-এর ডিজাইন ও নম্বর (ZATCA এখানে)।
- Website Settings / Website Banners / Banner Ads: অনলাইন দোকানের সেটিং ও বিজ্ঞাপন।
- Store: কাস্টমারের অনলাইন অর্ডার পেজ।
- Reports: তারিখ ধরে হিসাবের রিপোর্ট।
- Daily Report: শপ ধরে দিনের সারাংশ।
- Daily Closing: দিনের হিসাব বন্ধ করা।
- Monthly Snapshot: মাসের সারাংশ save রাখা।
- Profit Summary: লাভ-ক্ষতি।
- Monthly Closing: মাসের হিসাব lock করা (admin)।
- Purchase Tax Management: কেনার tax invoice, scan, verify।
- Price Compare: কোন Company কোন মাল কত দামে দেয়।
- Company Vault: দরকারি কাগজ, লেনদেন, নোট আর reminder।
- Company Transactions: কোম্পানি লেভেলের আয়-ব্যয়।
- মালিকের আলাদা ব্যক্তিগত হিসাবের পেজ: শুধু admin।
- Review (`approvals`): অপেক্ষায় থাকা অনুরোধ approve বা reject।
- Employees: কর্মীর তথ্য ও হিসাব।
- Payroll: মাসের বেতন ও পে-স্লিপ।
- My Wallet: নিজের খরচ ও জমা।
- Live Tracking: কর্মীর লোকেশন (নিশ্চিত না: সবসময় চালু রাখার চিন্তা বাদ দিয়েছিলাম)।
- ShRiAh AI: অ্যাপের ডেটা নিয়ে প্রশ্ন করা।
- AI Center: AI-এর ব্যবহার ও খরচ।
- Activity: কে কী বদলেছে।
- Shop Management: সব শপের একমাত্র লিস্ট।
- Rules & Permission: রোল ও পারমিশন।
- Settings: অ্যাপের সেটিং।
- Dashboard: cash, expense, balance (নিশ্চিত না: মেনুতে এখন আর আছে কি না)।

## Review guidelines

Write every review comment, its title and the summary in simple Bangla, so that the owner and Claude both understand it. Keep file names, code and technical names as they are.
