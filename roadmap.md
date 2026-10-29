# Roadmap

## Purchase Tax Management — Redesign Add Company (supplier form)
Spec: /mnt/user-uploads/Purchase_Tax_Management_-_Redesign_Add_Company_pasted.md
Note: no reference screenshot was uploaded — follow the described style (white rounded cards, vertical fields, inline Translate buttons, green primary button).

- [ ] 1. Migration: extend purchaser_companies with supplier tax fields (legal/arabic name, supplier type, VAT status, CR, address, contact, verification status) + pt_company_documents table + private storage bucket/policies
- [ ] 2. Translate server function (EN↔AR) via Lovable AI gateway, with unavailable-message fallback
- [ ] 3. SupplierFormDialog: Business Information / Business Address / Contact / Tax Documents / Verification sections, validation, duplicate detection, Save / Save & Add Another / Cancel, unsaved-changes confirm, edit mode
- [ ] 4. Import/Export (CSV/XLSX, preview, mapping, validation, duplicate detection, no silent overwrite) + Export button
- [ ] 5. Wire into PT Companies tab only (PM CompaniesPanel unchanged); top buttons Import/Export, Export, Add Supplier
- [ ] 6. Purchase form autofill: supplier VAT/type/status from master record (UI preserved, no calc changes)
- [ ] 7. Feature hints for new fields
- [ ] 8. Tests + typecheck + build + browser verification (create/edit/Arabic/translate/duplicates/upload/import-export/autofill), cleanup test data
