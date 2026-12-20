export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_scans: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          extracted: Json | null
          file_type: string | null
          file_url: string | null
          id: string
          is_deleted: boolean
          notes: string | null
          raw_text: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          extracted?: Json | null
          file_type?: string | null
          file_url?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          raw_text?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          extracted?: Json | null
          file_type?: string | null
          file_url?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          raw_text?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      app_admin_operation_attempts: {
        Row: {
          failed_count: number
          last_failed_at: string | null
          locked_until: string | null
          user_id: string
        }
        Insert: {
          failed_count?: number
          last_failed_at?: string | null
          locked_until?: string | null
          user_id: string
        }
        Update: {
          failed_count?: number
          last_failed_at?: string | null
          locked_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      app_operation_audit: {
        Row: {
          action: string
          created_at: string
          details: Json
          id: string
          module: string
          status: string
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json
          id?: string
          module: string
          status?: string
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json
          id?: string
          module?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          cf_require_attachment: boolean
          currency: string
          id: number
          opening_bank_balance: number
          opening_cash_received: number
          opening_company_balance: number
          opening_due_receivable: number
          opening_stock_value: number
          opening_supplier_payable: number
          opening_warehouse_balance: number
          presentation_preferences: Json
          sales_delivery_permissions: Json
          salesman_request_show_oos: boolean
          stock_validation_mode: string
          store_whatsapp: string | null
          vault_permissions: Json
        }
        Insert: {
          cf_require_attachment?: boolean
          currency?: string
          id?: number
          opening_bank_balance?: number
          opening_cash_received?: number
          opening_company_balance?: number
          opening_due_receivable?: number
          opening_stock_value?: number
          opening_supplier_payable?: number
          opening_warehouse_balance?: number
          presentation_preferences?: Json
          sales_delivery_permissions?: Json
          salesman_request_show_oos?: boolean
          stock_validation_mode?: string
          store_whatsapp?: string | null
          vault_permissions?: Json
        }
        Update: {
          cf_require_attachment?: boolean
          currency?: string
          id?: number
          opening_bank_balance?: number
          opening_cash_received?: number
          opening_company_balance?: number
          opening_due_receivable?: number
          opening_stock_value?: number
          opening_supplier_payable?: number
          opening_warehouse_balance?: number
          presentation_preferences?: Json
          sales_delivery_permissions?: Json
          salesman_request_show_oos?: boolean
          stock_validation_mode?: string
          store_whatsapp?: string | null
          vault_permissions?: Json
        }
        Relationships: []
      }
      app_user_connections: {
        Row: {
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_user_preferences: {
        Row: {
          preferences: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          preferences?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          preferences?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cash_flow_cash_in: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          day_date: string
          id: string
          is_deleted: boolean
          notes: string | null
          recipient_user_id: string | null
          shop_id: string | null
          source: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string
          day_date?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          recipient_user_id?: string | null
          shop_id?: string | null
          source?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          day_date?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          recipient_user_id?: string | null
          shop_id?: string | null
          source?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      cash_flow_day_locks: {
        Row: {
          day_date: string
          id: string
          is_locked: boolean
          locked_at: string
          locked_by: string | null
          notes: string | null
          shop_id: string | null
          unlocked_at: string | null
          unlocked_by: string | null
        }
        Insert: {
          day_date: string
          id?: string
          is_locked?: boolean
          locked_at?: string
          locked_by?: string | null
          notes?: string | null
          shop_id?: string | null
          unlocked_at?: string | null
          unlocked_by?: string | null
        }
        Update: {
          day_date?: string
          id?: string
          is_locked?: boolean
          locked_at?: string
          locked_by?: string | null
          notes?: string | null
          shop_id?: string | null
          unlocked_at?: string | null
          unlocked_by?: string | null
        }
        Relationships: []
      }
      cash_flow_purchases: {
        Row: {
          attachment_url: string | null
          cash_amount: number
          cash_in_ref: string | null
          company: string
          created_at: string
          created_by: string
          credit_amount: number
          day_date: string
          due_amount: number
          id: string
          is_deleted: boolean
          notes: string | null
          ocr_confidence: string | null
          ocr_meta: Json | null
          purchaser: string | null
          reject_reason: string | null
          shop_id: string | null
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          verify_status: Database["public"]["Enums"]["cf_verify_status"]
        }
        Insert: {
          attachment_url?: string | null
          cash_amount?: number
          cash_in_ref?: string | null
          company: string
          created_at?: string
          created_by?: string
          credit_amount?: number
          day_date?: string
          due_amount?: number
          id?: string
          is_deleted?: boolean
          notes?: string | null
          ocr_confidence?: string | null
          ocr_meta?: Json | null
          purchaser?: string | null
          reject_reason?: string | null
          shop_id?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          verify_status?: Database["public"]["Enums"]["cf_verify_status"]
        }
        Update: {
          attachment_url?: string | null
          cash_amount?: number
          cash_in_ref?: string | null
          company?: string
          created_at?: string
          created_by?: string
          credit_amount?: number
          day_date?: string
          due_amount?: number
          id?: string
          is_deleted?: boolean
          notes?: string | null
          ocr_confidence?: string | null
          ocr_meta?: Json | null
          purchaser?: string | null
          reject_reason?: string | null
          shop_id?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          verify_status?: Database["public"]["Enums"]["cf_verify_status"]
        }
        Relationships: [
          {
            foreignKeyName: "cash_flow_purchases_cash_in_ref_fkey"
            columns: ["cash_in_ref"]
            isOneToOne: false
            referencedRelation: "cash_flow_cash_in"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_handovers: {
        Row: {
          accepted_at: string | null
          amount: number
          attachment_url: string | null
          closed_at: string | null
          created_at: string
          created_by: string
          day_date: string
          from_user: string
          id: string
          is_deleted: boolean
          notes: string | null
          parent_handover_id: string | null
          purpose: string | null
          reject_reason: string | null
          rejected_at: string | null
          shop_id: string | null
          status: Database["public"]["Enums"]["cash_handover_status"]
          to_user: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          amount: number
          attachment_url?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string
          day_date?: string
          from_user: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          parent_handover_id?: string | null
          purpose?: string | null
          reject_reason?: string | null
          rejected_at?: string | null
          shop_id?: string | null
          status?: Database["public"]["Enums"]["cash_handover_status"]
          to_user: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          amount?: number
          attachment_url?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string
          day_date?: string
          from_user?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          parent_handover_id?: string | null
          purpose?: string | null
          reject_reason?: string | null
          rejected_at?: string | null
          shop_id?: string | null
          status?: Database["public"]["Enums"]["cash_handover_status"]
          to_user?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_handovers_parent_handover_id_fkey"
            columns: ["parent_handover_id"]
            isOneToOne: false
            referencedRelation: "cash_handovers"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_in_hand_snapshots: {
        Row: {
          cash_in_app: number
          cash_in_hand: number
          created_at: string
          created_by: string | null
          difference: number
          holders: Json | null
          id: string
          notes: string | null
          snapshot_date: string
        }
        Insert: {
          cash_in_app?: number
          cash_in_hand?: number
          created_at?: string
          created_by?: string | null
          difference?: number
          holders?: Json | null
          id?: string
          notes?: string | null
          snapshot_date: string
        }
        Update: {
          cash_in_app?: number
          cash_in_hand?: number
          created_at?: string
          created_by?: string | null
          difference?: number
          holders?: Json | null
          id?: string
          notes?: string | null
          snapshot_date?: string
        }
        Relationships: []
      }
      cash_returns: {
        Row: {
          amount: number
          attachment_url: string | null
          created_at: string
          created_by: string
          day_date: string
          from_user: string
          id: string
          is_deleted: boolean
          notes: string | null
          related_handover_id: string | null
          shop_id: string | null
          to_user: string | null
        }
        Insert: {
          amount: number
          attachment_url?: string | null
          created_at?: string
          created_by?: string
          day_date?: string
          from_user: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          related_handover_id?: string | null
          shop_id?: string | null
          to_user?: string | null
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          created_at?: string
          created_by?: string
          day_date?: string
          from_user?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          related_handover_id?: string | null
          shop_id?: string | null
          to_user?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_returns_related_handover_id_fkey"
            columns: ["related_handover_id"]
            isOneToOne: false
            referencedRelation: "cash_handovers"
            referencedColumns: ["id"]
          },
        ]
      }
      cashiers: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          name: string
          shop_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          name: string
          shop_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          name?: string
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashiers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          icon: string | null
          id: string
          is_deleted: boolean
          name: string
          txn_type: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          icon?: string | null
          id?: string
          is_deleted?: boolean
          name: string
          txn_type: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          icon?: string | null
          id?: string
          is_deleted?: boolean
          name?: string
          txn_type?: string
        }
        Relationships: []
      }
      cf_activity_log: {
        Row: {
          action: string
          actor: string
          at: string
          id: string
          meta: Json
          target_id: string | null
          target_table: string | null
        }
        Insert: {
          action: string
          actor?: string
          at?: string
          id?: string
          meta?: Json
          target_id?: string | null
          target_table?: string | null
        }
        Update: {
          action?: string
          actor?: string
          at?: string
          id?: string
          meta?: Json
          target_id?: string | null
          target_table?: string | null
        }
        Relationships: []
      }
      cf_closing_proofs: {
        Row: {
          day_date: string
          id: string
          mime: string | null
          notes: string | null
          shop_id: string | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string
        }
        Insert: {
          day_date: string
          id?: string
          mime?: string | null
          notes?: string | null
          shop_id?: string | null
          storage_path: string
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          day_date?: string
          id?: string
          mime?: string | null
          notes?: string | null
          shop_id?: string | null
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "cf_closing_proofs_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      cf_purchase_attachments: {
        Row: {
          id: string
          kind: string | null
          mime: string | null
          notes: string | null
          purchase_id: string
          storage_path: string
          uploaded_at: string
          uploaded_by: string
        }
        Insert: {
          id?: string
          kind?: string | null
          mime?: string | null
          notes?: string | null
          purchase_id: string
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Update: {
          id?: string
          kind?: string | null
          mime?: string | null
          notes?: string | null
          purchase_id?: string
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      company_aliases: {
        Row: {
          alias: string
          alias_normalized: string
          canonical: string
          created_at: string
          created_by: string | null
          id: string
          source: string
          updated_at: string
          usage_count: number
        }
        Insert: {
          alias: string
          alias_normalized: string
          canonical: string
          created_at?: string
          created_by?: string | null
          id?: string
          source?: string
          updated_at?: string
          usage_count?: number
        }
        Update: {
          alias?: string
          alias_normalized?: string
          canonical?: string
          created_at?: string
          created_by?: string | null
          id?: string
          source?: string
          updated_at?: string
          usage_count?: number
        }
        Relationships: []
      }
      company_opening_balances: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          id: string
          month: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          month: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          month?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      company_transactions: {
        Row: {
          amount: number
          attachment_url: string | null
          category: string
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          notes: string | null
          txn_date: string
          txn_type: string
          updated_at: string
        }
        Insert: {
          amount?: number
          attachment_url?: string | null
          category: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          txn_date?: string
          txn_type: string
          updated_at?: string
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          category?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          txn_date?: string
          txn_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      daily_closings: {
        Row: {
          cash_sale: number
          closing_date: string
          counted_cash: number
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          difference: number
          distribution: Json
          distribution_total: number
          expected_cash: number
          expense: number
          holders: Json
          id: string
          is_deleted: boolean
          notes: string | null
          opening_cash: number
          purchase: number
          status: string
          updated_at: string
          withdraw: number
        }
        Insert: {
          cash_sale?: number
          closing_date: string
          counted_cash?: number
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          difference?: number
          distribution?: Json
          distribution_total?: number
          expected_cash?: number
          expense?: number
          holders?: Json
          id?: string
          is_deleted?: boolean
          notes?: string | null
          opening_cash?: number
          purchase?: number
          status?: string
          updated_at?: string
          withdraw?: number
        }
        Update: {
          cash_sale?: number
          closing_date?: string
          counted_cash?: number
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          difference?: number
          distribution?: Json
          distribution_total?: number
          expected_cash?: number
          expense?: number
          holders?: Json
          id?: string
          is_deleted?: boolean
          notes?: string | null
          opening_cash?: number
          purchase?: number
          status?: string
          updated_at?: string
          withdraw?: number
        }
        Relationships: []
      }
      employee_entries: {
        Row: {
          amount: number
          attachment_url: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          employee_id: string
          entry_type: Database["public"]["Enums"]["employee_entry_type"]
          id: string
          is_deleted: boolean
          kind: string
          notes: string | null
          txn_date: string
        }
        Insert: {
          amount?: number
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          employee_id: string
          entry_type: Database["public"]["Enums"]["employee_entry_type"]
          id?: string
          is_deleted?: boolean
          kind?: string
          notes?: string | null
          txn_date?: string
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          employee_id?: string
          entry_type?: Database["public"]["Enums"]["employee_entry_type"]
          id?: string
          is_deleted?: boolean
          kind?: string
          notes?: string | null
          txn_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_expense_categories: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      employee_expenses: {
        Row: {
          amount: number
          attachment_url: string | null
          category: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          employee_id: string
          id: string
          is_deleted: boolean
          kind: string
          linked_entry_id: string | null
          note: string
          status: string
          txn_date: string
          updated_at: string
          user_id: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          amount: number
          attachment_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          employee_id: string
          id?: string
          is_deleted?: boolean
          kind?: string
          linked_entry_id?: string | null
          note: string
          status?: string
          txn_date?: string
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          employee_id?: string
          id?: string
          is_deleted?: boolean
          kind?: string
          linked_entry_id?: string | null
          note?: string
          status?: string
          txn_date?: string
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_expenses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_expenses_linked_entry_id_fkey"
            columns: ["linked_entry_id"]
            isOneToOne: false
            referencedRelation: "employee_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_wallets: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          status: string
        }
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          status?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_wallets_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          attachment_url: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          iqama: string | null
          is_deleted: boolean
          mobile: string | null
          monthly_salary: number
          name: string
          notes: string | null
          shop_id: string | null
          shop_name: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          iqama?: string | null
          is_deleted?: boolean
          mobile?: string | null
          monthly_salary?: number
          name: string
          notes?: string | null
          shop_id?: string | null
          shop_name?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          iqama?: string | null
          is_deleted?: boolean
          mobile?: string | null
          monthly_salary?: number
          name?: string
          notes?: string | null
          shop_id?: string | null
          shop_name?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      entity_history: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changes: Json
          entity_id: string
          entity_type: string
          id: string
        }
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changes?: Json
          entity_id: string
          entity_type: string
          id?: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changes?: Json
          entity_id?: string
          entity_type?: string
          id?: string
        }
        Relationships: []
      }
      entry_warning_log: {
        Row: {
          action_taken: string
          amount: number | null
          cashier_id: string | null
          created_at: string
          existing_entry_id: string | null
          id: string
          meta: Json
          new_entry_id: string | null
          shop_id: string | null
          shop_name: string | null
          transaction_type: string
          txn_date: string | null
          user_id: string
          user_name: string | null
          warning_type: string
        }
        Insert: {
          action_taken: string
          amount?: number | null
          cashier_id?: string | null
          created_at?: string
          existing_entry_id?: string | null
          id?: string
          meta?: Json
          new_entry_id?: string | null
          shop_id?: string | null
          shop_name?: string | null
          transaction_type: string
          txn_date?: string | null
          user_id: string
          user_name?: string | null
          warning_type: string
        }
        Update: {
          action_taken?: string
          amount?: number | null
          cashier_id?: string | null
          created_at?: string
          existing_entry_id?: string | null
          id?: string
          meta?: Json
          new_entry_id?: string | null
          shop_id?: string | null
          shop_name?: string | null
          transaction_type?: string
          txn_date?: string | null
          user_id?: string
          user_name?: string | null
          warning_type?: string
        }
        Relationships: []
      }
      erp_user_credentials: {
        Row: {
          password_hash: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          password_hash: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          password_hash?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      gs_oauth_pending: {
        Row: {
          expires_at: string
          nonce_hash: string
          user_id: string
        }
        Insert: {
          expires_at: string
          nonce_hash: string
          user_id: string
        }
        Update: {
          expires_at?: string
          nonce_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      gs_report_delivery_tickets: {
        Row: {
          consumed_at: string | null
          expires_at: string
          token_hash: string
          user_id: string
        }
        Insert: {
          consumed_at?: string | null
          expires_at: string
          token_hash: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          expires_at?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      gs_sync_jobs: {
        Row: {
          attempts: number
          auto_retry: boolean
          completed_at: string | null
          created_at: string
          error: string | null
          error_code: string | null
          error_status: number | null
          first_failed_at: string | null
          id: number
          last_attempt_at: string | null
          lease_id: string | null
          next_attempt_at: string
          operation: string
          record_id: string
          source_table: string
          spreadsheet_id: string | null
          status: string
          transaction_number: string | null
          user_id: string
          worksheet_name: string | null
        }
        Insert: {
          attempts?: number
          auto_retry?: boolean
          completed_at?: string | null
          created_at?: string
          error?: string | null
          error_code?: string | null
          error_status?: number | null
          first_failed_at?: string | null
          id?: never
          last_attempt_at?: string | null
          lease_id?: string | null
          next_attempt_at?: string
          operation: string
          record_id: string
          source_table: string
          spreadsheet_id?: string | null
          status?: string
          transaction_number?: string | null
          user_id: string
          worksheet_name?: string | null
        }
        Update: {
          attempts?: number
          auto_retry?: boolean
          completed_at?: string | null
          created_at?: string
          error?: string | null
          error_code?: string | null
          error_status?: number | null
          first_failed_at?: string | null
          id?: never
          last_attempt_at?: string | null
          lease_id?: string | null
          next_attempt_at?: string
          operation?: string
          record_id?: string
          source_table?: string
          spreadsheet_id?: string | null
          status?: string
          transaction_number?: string | null
          user_id?: string
          worksheet_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gs_sync_jobs_source_table_fkey"
            columns: ["source_table"]
            isOneToOne: false
            referencedRelation: "gs_sync_sources"
            referencedColumns: ["table_name"]
          },
          {
            foreignKeyName: "gs_sync_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "gs_sync_targets"
            referencedColumns: ["user_id"]
          },
        ]
      }
      gs_sync_sources: {
        Row: {
          columns: string[]
          key_column: string
          table_name: string
          title: string
        }
        Insert: {
          columns: string[]
          key_column: string
          table_name: string
          title: string
        }
        Update: {
          columns?: string[]
          key_column?: string
          table_name?: string
          title?: string
        }
        Relationships: []
      }
      gs_sync_targets: {
        Row: {
          account_email: string | null
          created_at: string
          enabled: boolean
          initial_completed: boolean
          initial_cursor: string | null
          initial_requested: boolean
          initial_source: number
          last_attempt_at: string | null
          last_success_at: string | null
          lease_id: string | null
          lease_until: string | null
          next_attempt_at: string
          paused: boolean
          reconnect_required: boolean
          report_only: boolean
          report_revision: number
          spreadsheet_id: string | null
          spreadsheet_title: string | null
          extra_reports: string[]
          month_filter: string | null
          prev_spreadsheet_id: string | null
          prev_spreadsheet_title: string | null
          prev_month_filter: string | null
          stock_inventory_enabled: boolean
          sync_create: boolean
          sync_delete: boolean
          sync_immediate: boolean
          sync_update: boolean
          user_id: string
          wholesale_summary_enabled: boolean
        }
        Insert: {
          account_email?: string | null
          created_at?: string
          enabled?: boolean
          initial_completed?: boolean
          initial_cursor?: string | null
          initial_requested?: boolean
          initial_source?: number
          last_attempt_at?: string | null
          last_success_at?: string | null
          lease_id?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          paused?: boolean
          reconnect_required?: boolean
          report_only?: boolean
          report_revision?: number
          spreadsheet_id?: string | null
          spreadsheet_title?: string | null
          extra_reports?: string[]
          month_filter?: string | null
          prev_spreadsheet_id?: string | null
          prev_spreadsheet_title?: string | null
          prev_month_filter?: string | null
          stock_inventory_enabled?: boolean
          sync_create?: boolean
          sync_delete?: boolean
          sync_immediate?: boolean
          sync_update?: boolean
          user_id: string
          wholesale_summary_enabled?: boolean
        }
        Update: {
          account_email?: string | null
          created_at?: string
          enabled?: boolean
          initial_completed?: boolean
          initial_cursor?: string | null
          initial_requested?: boolean
          initial_source?: number
          last_attempt_at?: string | null
          last_success_at?: string | null
          lease_id?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          paused?: boolean
          reconnect_required?: boolean
          report_only?: boolean
          report_revision?: number
          spreadsheet_id?: string | null
          spreadsheet_title?: string | null
          extra_reports?: string[]
          month_filter?: string | null
          prev_spreadsheet_id?: string | null
          prev_spreadsheet_title?: string | null
          prev_month_filter?: string | null
          stock_inventory_enabled?: boolean
          sync_create?: boolean
          sync_delete?: boolean
          sync_immediate?: boolean
          sync_update?: boolean
          user_id?: string
          wholesale_summary_enabled?: boolean
        }
        Relationships: []
      }
      inventory_layers: {
        Row: {
          available_qty: number
          created_at: string
          id: string
          original_qty: number
          owner_id: string | null
          owner_type: string
          product_id: string
          purchase_date: string
          source_ref_id: string | null
          source_type: string
          unit_cost: number
        }
        Insert: {
          available_qty: number
          created_at?: string
          id?: string
          original_qty: number
          owner_id?: string | null
          owner_type: string
          product_id: string
          purchase_date?: string
          source_ref_id?: string | null
          source_type: string
          unit_cost?: number
        }
        Update: {
          available_qty?: number
          created_at?: string
          id?: string
          original_qty?: number
          owner_id?: string | null
          owner_type?: string
          product_id?: string
          purchase_date?: string
          source_ref_id?: string | null
          source_type?: string
          unit_cost?: number
        }
        Relationships: []
      }
      inventory_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          layer_id: string | null
          owner_id: string | null
          owner_type: string
          product_id: string
          qty: number
          ref_id: string | null
          ref_line_key: string | null
          ref_type: string
          running_available: number | null
          shortage: boolean
          unit_cost: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          layer_id?: string | null
          owner_id?: string | null
          owner_type: string
          product_id: string
          qty: number
          ref_id?: string | null
          ref_line_key?: string | null
          ref_type: string
          running_available?: number | null
          shortage?: boolean
          unit_cost?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          layer_id?: string | null
          owner_id?: string | null
          owner_type?: string
          product_id?: string
          qty?: number
          ref_id?: string | null
          ref_line_key?: string | null
          ref_type?: string
          running_available?: number | null
          shortage?: boolean
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_layer_id_fkey"
            columns: ["layer_id"]
            isOneToOne: false
            referencedRelation: "inventory_layers"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_settings: {
        Row: {
          a4: Json
          a4_columns: Json
          allow_partial_credit: boolean
          am80_fields: Json
          auto_submit: boolean
          bank_account_name: string | null
          bank_name: string | null
          cert_expiry_warning: boolean
          cn_prefix: string
          credit_reasons: string[]
          debit_reasons: string[]
          default_format: string
          default_note: string | null
          default_terms: string | null
          dn_prefix: string
          failure_alert: boolean
          footer_show_bank: boolean
          footer_show_email: boolean
          footer_show_instructions: boolean
          footer_show_phone: boolean
          footer_show_signature: boolean
          footer_show_stamp: boolean
          footer_show_terms: boolean
          footer_show_website: boolean
          footer_text: string | null
          iban: string | null
          id: number
          inv_prefix: string
          number_digits: number
          old_balance_label: string
          outstanding_label: string
          payment_instructions: string | null
          payment_terms_days: number
          show_footer: boolean
          show_old_balance: boolean
          show_total_outstanding: boolean
          updated_at: string
          updated_by: string | null
          year_in_number: boolean
        }
        Insert: {
          a4?: Json
          a4_columns?: Json
          allow_partial_credit?: boolean
          am80_fields?: Json
          auto_submit?: boolean
          bank_account_name?: string | null
          bank_name?: string | null
          cert_expiry_warning?: boolean
          cn_prefix?: string
          credit_reasons?: string[]
          debit_reasons?: string[]
          default_format?: string
          default_note?: string | null
          default_terms?: string | null
          dn_prefix?: string
          failure_alert?: boolean
          footer_show_bank?: boolean
          footer_show_email?: boolean
          footer_show_instructions?: boolean
          footer_show_phone?: boolean
          footer_show_signature?: boolean
          footer_show_stamp?: boolean
          footer_show_terms?: boolean
          footer_show_website?: boolean
          footer_text?: string | null
          iban?: string | null
          id?: number
          inv_prefix?: string
          number_digits?: number
          old_balance_label?: string
          outstanding_label?: string
          payment_instructions?: string | null
          payment_terms_days?: number
          show_footer?: boolean
          show_old_balance?: boolean
          show_total_outstanding?: boolean
          updated_at?: string
          updated_by?: string | null
          year_in_number?: boolean
        }
        Update: {
          a4?: Json
          a4_columns?: Json
          allow_partial_credit?: boolean
          am80_fields?: Json
          auto_submit?: boolean
          bank_account_name?: string | null
          bank_name?: string | null
          cert_expiry_warning?: boolean
          cn_prefix?: string
          credit_reasons?: string[]
          debit_reasons?: string[]
          default_format?: string
          default_note?: string | null
          default_terms?: string | null
          dn_prefix?: string
          failure_alert?: boolean
          footer_show_bank?: boolean
          footer_show_email?: boolean
          footer_show_instructions?: boolean
          footer_show_phone?: boolean
          footer_show_signature?: boolean
          footer_show_stamp?: boolean
          footer_show_terms?: boolean
          footer_show_website?: boolean
          footer_text?: string | null
          iban?: string | null
          id?: number
          inv_prefix?: string
          number_digits?: number
          old_balance_label?: string
          outstanding_label?: string
          payment_instructions?: string | null
          payment_terms_days?: number
          show_footer?: boolean
          show_old_balance?: boolean
          show_total_outstanding?: boolean
          updated_at?: string
          updated_by?: string | null
          year_in_number?: boolean
        }
        Relationships: []
      }
      invoice_v3_templates: {
        Row: {
          blocks: Json
          created_at: string
          id: string
          is_default: boolean
          name: string
          owner_id: string
          settings: Json
          updated_at: string
        }
        Insert: {
          blocks?: Json
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          owner_id?: string
          settings?: Json
          updated_at?: string
        }
        Update: {
          blocks?: Json
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          owner_id?: string
          settings?: Json
          updated_at?: string
        }
        Relationships: []
      }
      monthly_closings: {
        Row: {
          bank_balance: number
          closed_at: string
          closed_by: string | null
          company_expense: number
          company_income: number
          created_at: string
          final_business_profit: number
          id: string
          month: string
          notes: string | null
          reopened_at: string | null
          reopened_by: string | null
          snapshot: Json
          status: string
          total_shop_cash_position: number
          total_shop_expense: number
          total_shop_income: number
          total_shop_profit: number
          updated_at: string
        }
        Insert: {
          bank_balance?: number
          closed_at?: string
          closed_by?: string | null
          company_expense?: number
          company_income?: number
          created_at?: string
          final_business_profit?: number
          id?: string
          month: string
          notes?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          snapshot?: Json
          status?: string
          total_shop_cash_position?: number
          total_shop_expense?: number
          total_shop_income?: number
          total_shop_profit?: number
          updated_at?: string
        }
        Update: {
          bank_balance?: number
          closed_at?: string
          closed_by?: string | null
          company_expense?: number
          company_income?: number
          created_at?: string
          final_business_profit?: number
          id?: string
          month?: string
          notes?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          snapshot?: Json
          status?: string
          total_shop_cash_position?: number
          total_shop_expense?: number
          total_shop_income?: number
          total_shop_profit?: number
          updated_at?: string
        }
        Relationships: []
      }
      monthly_snapshots: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_hard_close: boolean
          label: string
          month: string
          notes: string | null
          payload: Json
        }
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          is_hard_close?: boolean
          label: string
          month: string
          notes?: string | null
          payload?: Json
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_hard_close?: boolean
          label?: string
          month?: string
          notes?: string | null
          payload?: Json
        }
        Relationships: []
      }
      notification_email_log: {
        Row: {
          action: string | null
          error: string | null
          event_type: string | null
          id: string
          module: string | null
          order_id: string | null
          payload: Json | null
          recipient_email: string
          record_id: string | null
          sent_at: string
          status: string
          subject: string | null
        }
        Insert: {
          action?: string | null
          error?: string | null
          event_type?: string | null
          id?: string
          module?: string | null
          order_id?: string | null
          payload?: Json | null
          recipient_email: string
          record_id?: string | null
          sent_at?: string
          status: string
          subject?: string | null
        }
        Update: {
          action?: string | null
          error?: string | null
          event_type?: string | null
          id?: string
          module?: string | null
          order_id?: string | null
          payload?: Json | null
          recipient_email?: string
          record_id?: string | null
          sent_at?: string
          status?: string
          subject?: string | null
        }
        Relationships: []
      }
      notification_recipients: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          event_flags: Json
          id: string
          is_active: boolean
          label: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          event_flags?: Json
          id?: string
          is_active?: boolean
          label?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          event_flags?: Json
          id?: string
          is_active?: boolean
          label?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notification_templates: {
        Row: {
          ack_required: boolean
          category: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          is_builtin: boolean
          message: string
          name: string
          notification_type: string
          priority: string
          title: string
          updated_at: string
          variables: string[]
        }
        Insert: {
          ack_required?: boolean
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          is_builtin?: boolean
          message?: string
          name: string
          notification_type?: string
          priority?: string
          title: string
          updated_at?: string
          variables?: string[]
        }
        Update: {
          ack_required?: boolean
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          is_builtin?: boolean
          message?: string
          name?: string
          notification_type?: string
          priority?: string
          title?: string
          updated_at?: string
          variables?: string[]
        }
        Relationships: []
      }
      notification_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string | null
          role: string | null
          token: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          platform?: string | null
          role?: string | null
          token: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string | null
          role?: string | null
          token?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      overview_categories: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          entry_type: Database["public"]["Enums"]["overview_entry_type"]
          id: string
          is_deleted: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          entry_type: Database["public"]["Enums"]["overview_entry_type"]
          id?: string
          is_deleted?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          entry_type?: Database["public"]["Enums"]["overview_entry_type"]
          id?: string
          is_deleted?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      overview_entries: {
        Row: {
          amount: number
          attachment_url: string | null
          category: string | null
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          entry_type: Database["public"]["Enums"]["overview_entry_type"]
          id: string
          is_deleted: boolean
          notes: string | null
          txn_date: string
          updated_at: string
        }
        Insert: {
          amount: number
          attachment_url?: string | null
          category?: string | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          deleted_by?: string | null
          entry_type: Database["public"]["Enums"]["overview_entry_type"]
          id?: string
          is_deleted?: boolean
          notes?: string | null
          txn_date?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          entry_type?: Database["public"]["Enums"]["overview_entry_type"]
          id?: string
          is_deleted?: boolean
          notes?: string | null
          txn_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      owner_report_snapshots: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          deleted_at: string | null
          deleted_by: string | null
          from_date: string
          id: string
          is_deleted: boolean
          period_label: string
          storage_path: string
          to_date: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          from_date: string
          id?: string
          is_deleted?: boolean
          period_label: string
          storage_path: string
          to_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          from_date?: string
          id?: string
          is_deleted?: boolean
          period_label?: string
          storage_path?: string
          to_date?: string
        }
        Relationships: []
      }
      parties: {
        Row: {
          address: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          name: string
          opening_advance: number
          opening_due: number
          opening_notes: string | null
          opening_payable: number
          party_type: Database["public"]["Enums"]["party_type"]
          phone: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          name: string
          opening_advance?: number
          opening_due?: number
          opening_notes?: string | null
          opening_payable?: number
          party_type?: Database["public"]["Enums"]["party_type"]
          phone?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          name?: string
          opening_advance?: number
          opening_due?: number
          opening_notes?: string | null
          opening_payable?: number
          party_type?: Database["public"]["Enums"]["party_type"]
          phone?: string | null
        }
        Relationships: []
      }
      pos_customer_opening_edits: {
        Row: {
          changed_at: string
          changed_by: string | null
          customer_id: string
          id: string
          new_value: number
          note: string | null
          old_value: number
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          customer_id: string
          id?: string
          new_value?: number
          note?: string | null
          old_value?: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          customer_id?: string
          id?: string
          new_value?: number
          note?: string | null
          old_value?: number
        }
        Relationships: []
      }
      pos_customers: {
        Row: {
          address: string | null
          alias: string | null
          building_no: string | null
          city: string | null
          country: string
          cr_number: string | null
          created_at: string
          created_by: string | null
          credit_limit: number
          customer_type: string
          deleted_at: string | null
          deleted_by: string | null
          district: string | null
          id: string
          is_active: boolean
          is_business: boolean
          is_deleted: boolean
          name: string
          name_ar: string | null
          notes: string | null
          opening_due: number
          phone: string | null
          postal_code: string | null
          street: string | null
          tags: string[]
          updated_at: string
          vat_number: string | null
        }
        Insert: {
          address?: string | null
          alias?: string | null
          building_no?: string | null
          city?: string | null
          country?: string
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          customer_type?: string
          deleted_at?: string | null
          deleted_by?: string | null
          district?: string | null
          id?: string
          is_active?: boolean
          is_business?: boolean
          is_deleted?: boolean
          name: string
          name_ar?: string | null
          notes?: string | null
          opening_due?: number
          phone?: string | null
          postal_code?: string | null
          street?: string | null
          tags?: string[]
          updated_at?: string
          vat_number?: string | null
        }
        Update: {
          address?: string | null
          alias?: string | null
          building_no?: string | null
          city?: string | null
          country?: string
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          customer_type?: string
          deleted_at?: string | null
          deleted_by?: string | null
          district?: string | null
          id?: string
          is_active?: boolean
          is_business?: boolean
          is_deleted?: boolean
          name?: string
          name_ar?: string | null
          notes?: string | null
          opening_due?: number
          phone?: string | null
          postal_code?: string | null
          street?: string | null
          tags?: string[]
          updated_at?: string
          vat_number?: string | null
        }
        Relationships: []
      }
      pos_opening_stock_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          new_value: number
          note: string | null
          old_value: number
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_value?: number
          note?: string | null
          old_value?: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_value?: number
          note?: string | null
          old_value?: number
        }
        Relationships: []
      }
      pos_payment_allocations: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          customer_id: string
          id: string
          note: string
          payment_id: string
          receipt_amount: number
          receipt_date: string
          reversal_note: string | null
          reversed_at: string | null
          reversed_by: string | null
          sale_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          customer_id: string
          id: string
          note: string
          payment_id: string
          receipt_amount: number
          receipt_date: string
          reversal_note?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          sale_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          customer_id?: string
          id?: string
          note?: string
          payment_id?: string
          receipt_amount?: number
          receipt_date?: string
          reversal_note?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          sale_id?: string
        }
        Relationships: []
      }
      pos_payments: {
        Row: {
          allocated_amount: number
          amount: number
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          kind: string
          method: string
          notes: string | null
          sale_id: string | null
          txn_date: string
          wh_expense_id: string | null
        }
        Insert: {
          allocated_amount?: number
          amount: number
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          kind?: string
          method?: string
          notes?: string | null
          sale_id?: string | null
          txn_date?: string
          wh_expense_id?: string | null
        }
        Update: {
          allocated_amount?: number
          amount?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          kind?: string
          method?: string
          notes?: string | null
          sale_id?: string | null
          txn_date?: string
          wh_expense_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pos_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pos_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "shop_sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_payments_wh_expense_id_fkey"
            columns: ["wh_expense_id"]
            isOneToOne: false
            referencedRelation: "wholesale_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_sale_edits: {
        Row: {
          changed_at: string
          changed_by: string | null
          diff: Json
          id: string
          note: string | null
          sale_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          diff?: Json
          id?: string
          note?: string | null
          sale_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          diff?: Json
          id?: string
          note?: string | null
          sale_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_sale_edits_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "shop_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      price_compare_products: {
        Row: {
          barcode: string | null
          brand: string | null
          category: string | null
          created_at: string
          created_by_name: string | null
          created_by_role: string | null
          id: string
          image_url: string | null
          name: string
          notes: string | null
          sale_price: number | null
          unit: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          barcode?: string | null
          brand?: string | null
          category?: string | null
          created_at?: string
          created_by_name?: string | null
          created_by_role?: string | null
          id?: string
          image_url?: string | null
          name: string
          notes?: string | null
          sale_price?: number | null
          unit?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          category?: string | null
          created_at?: string
          created_by_name?: string | null
          created_by_role?: string | null
          id?: string
          image_url?: string | null
          name?: string
          notes?: string | null
          sale_price?: number | null
          unit?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      price_compare_records: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          market_name: string | null
          notes: string | null
          offer_price: number | null
          product_id: string
          purchase_price: number
          record_date: string
          selling_price: number | null
          supplier_name: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          market_name?: string | null
          notes?: string | null
          offer_price?: number | null
          product_id: string
          purchase_price?: number
          record_date?: string
          selling_price?: number | null
          supplier_name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          market_name?: string | null
          notes?: string | null
          offer_price?: number | null
          product_id?: string
          purchase_price?: number
          record_date?: string
          selling_price?: number | null
          supplier_name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_compare_records_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "price_compare_products"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          assigned_area: string | null
          avatar_url: string | null
          can_create_customers: boolean
          can_credit_sales: boolean
          created_at: string
          email: string | null
          employee_id: string | null
          failed_login_count: number
          full_name: string | null
          id: string
          is_disabled: boolean
          landing_page: string | null
          last_failed_at: string | null
          max_discount_pct: number
          mobile: string | null
          salesman_settings: Json
          username: string | null
        }
        Insert: {
          assigned_area?: string | null
          avatar_url?: string | null
          can_create_customers?: boolean
          can_credit_sales?: boolean
          created_at?: string
          email?: string | null
          employee_id?: string | null
          failed_login_count?: number
          full_name?: string | null
          id: string
          is_disabled?: boolean
          landing_page?: string | null
          last_failed_at?: string | null
          max_discount_pct?: number
          mobile?: string | null
          salesman_settings?: Json
          username?: string | null
        }
        Update: {
          assigned_area?: string | null
          avatar_url?: string | null
          can_create_customers?: boolean
          can_credit_sales?: boolean
          created_at?: string
          email?: string | null
          employee_id?: string | null
          failed_login_count?: number
          full_name?: string | null
          id?: string
          is_disabled?: boolean
          landing_page?: string | null
          last_failed_at?: string | null
          max_discount_pct?: number
          mobile?: string | null
          salesman_settings?: Json
          username?: string | null
        }
        Relationships: []
      }
      profit_snapshots: {
        Row: {
          cash_position: number
          created_at: string
          created_by: string
          id: string
          name: string
          net_profit: number
          payload: Json
          period_from: string
          period_to: string
          scope: string
          shop_id: string | null
          shop_name: string | null
          total_expense: number
        }
        Insert: {
          cash_position?: number
          created_at?: string
          created_by?: string
          id?: string
          name: string
          net_profit?: number
          payload?: Json
          period_from: string
          period_to: string
          scope: string
          shop_id?: string | null
          shop_name?: string | null
          total_expense?: number
        }
        Update: {
          cash_position?: number
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          net_profit?: number
          payload?: Json
          period_from?: string
          period_to?: string
          scope?: string
          shop_id?: string | null
          shop_name?: string | null
          total_expense?: number
        }
        Relationships: []
      }
      pt_audit: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          entry_id: string | null
          id: string
          new_data: Json | null
          old_data: Json | null
        }
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          entry_id?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          entry_id?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
        }
        Relationships: []
      }
      pt_company_documents: {
        Row: {
          company_id: string
          created_at: string
          doc_type: string
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          mime_type: string | null
          uploaded_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          doc_type: string
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          doc_type?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pt_company_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "purchaser_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      pt_daily_ledgers: {
        Row: {
          business_date: string
          created_at: string
          id: string
          lock_count: number
          locked_at: string | null
          locked_by: string | null
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          shop_id: string
          status: string
        }
        Insert: {
          business_date: string
          created_at?: string
          id?: string
          lock_count?: number
          locked_at?: string | null
          locked_by?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          shop_id: string
          status?: string
        }
        Update: {
          business_date?: string
          created_at?: string
          id?: string
          lock_count?: number
          locked_at?: string | null
          locked_by?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          shop_id?: string
          status?: string
        }
        Relationships: []
      }
      pt_day_verifications: {
        Row: {
          business_date: string
          final_at: string
          final_by: string
          id: string
          image_path: string
          image_uploaded_at: string | null
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          revision: number
          shop_id: string
          snapshot: Json
          status: string
          total_entries: number
        }
        Insert: {
          business_date: string
          final_at?: string
          final_by: string
          id?: string
          image_path: string
          image_uploaded_at?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          revision?: number
          shop_id: string
          snapshot?: Json
          status?: string
          total_entries: number
        }
        Update: {
          business_date?: string
          final_at?: string
          final_by?: string
          id?: string
          image_path?: string
          image_uploaded_at?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          revision?: number
          shop_id?: string
          snapshot?: Json
          status?: string
          total_entries?: number
        }
        Relationships: []
      }
      pt_entries: {
        Row: {
          amount_mode: string
          attachment_path: string | null
          bank_account: string | null
          bank_paid_halalas: number | null
          bank_payment_method: string | null
          bank_reference: string | null
          cash_paid_halalas: number | null
          classification: string
          company_id: string | null
          created_at: string
          created_by: string
          entered_halalas: number
          entry_date: string
          entry_type: string
          gross_halalas: number
          id: string
          invoice_date: string | null
          invoice_no: string | null
          is_deleted: boolean
          ledger_id: string | null
          net_halalas: number
          notes: string | null
          original_due_halalas: number | null
          outstanding_due_halalas: number | null
          paid_halalas: number | null
          payment_status: string | null
          payment_type: string | null
          recoverable: boolean
          shop_id: string
          status: string
          supplier_vat_no: string | null
          updated_at: string
          vat_halalas: number
          vat_rate_bp: number
          vat_treatment: string
          void_reason: string | null
        }
        Insert: {
          amount_mode?: string
          attachment_path?: string | null
          bank_account?: string | null
          bank_paid_halalas?: number | null
          bank_payment_method?: string | null
          bank_reference?: string | null
          cash_paid_halalas?: number | null
          classification?: string
          company_id?: string | null
          created_at?: string
          created_by?: string
          entered_halalas: number
          entry_date: string
          entry_type: string
          gross_halalas?: number
          id?: string
          invoice_date?: string | null
          invoice_no?: string | null
          is_deleted?: boolean
          ledger_id?: string | null
          net_halalas?: number
          notes?: string | null
          original_due_halalas?: number | null
          outstanding_due_halalas?: number | null
          paid_halalas?: number | null
          payment_status?: string | null
          payment_type?: string | null
          recoverable?: boolean
          shop_id: string
          status?: string
          supplier_vat_no?: string | null
          updated_at?: string
          vat_halalas?: number
          vat_rate_bp?: number
          vat_treatment?: string
          void_reason?: string | null
        }
        Update: {
          amount_mode?: string
          attachment_path?: string | null
          bank_account?: string | null
          bank_paid_halalas?: number | null
          bank_payment_method?: string | null
          bank_reference?: string | null
          cash_paid_halalas?: number | null
          classification?: string
          company_id?: string | null
          created_at?: string
          created_by?: string
          entered_halalas?: number
          entry_date?: string
          entry_type?: string
          gross_halalas?: number
          id?: string
          invoice_date?: string | null
          invoice_no?: string | null
          is_deleted?: boolean
          ledger_id?: string | null
          net_halalas?: number
          notes?: string | null
          original_due_halalas?: number | null
          outstanding_due_halalas?: number | null
          paid_halalas?: number | null
          payment_status?: string | null
          payment_type?: string | null
          recoverable?: boolean
          shop_id?: string
          status?: string
          supplier_vat_no?: string | null
          updated_at?: string
          vat_halalas?: number
          vat_rate_bp?: number
          vat_treatment?: string
          void_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pt_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "purchaser_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pt_entries_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "pt_daily_ledgers"
            referencedColumns: ["id"]
          },
        ]
      }
      pt_entry_attachments: {
        Row: {
          content_type: string | null
          created_at: string
          created_by: string
          entry_id: string
          file_name: string | null
          id: string
          path: string
          size_bytes: number | null
        }
        Insert: {
          content_type?: string | null
          created_at?: string
          created_by?: string
          entry_id: string
          file_name?: string | null
          id?: string
          path: string
          size_bytes?: number | null
        }
        Update: {
          content_type?: string | null
          created_at?: string
          created_by?: string
          entry_id?: string
          file_name?: string | null
          id?: string
          path?: string
          size_bytes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pt_entry_attachments_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "pt_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      pt_ledger_closings: {
        Row: {
          business_date: string
          closed_at: string
          closed_by: string
          final_balance_halalas: number
          id: string
          ledger_id: string
          note: string | null
          shop_id: string
          totals: Json
          verification_snapshot: Json
          version: number
        }
        Insert: {
          business_date: string
          closed_at?: string
          closed_by: string
          final_balance_halalas: number
          id?: string
          ledger_id: string
          note?: string | null
          shop_id: string
          totals: Json
          verification_snapshot: Json
          version: number
        }
        Update: {
          business_date?: string
          closed_at?: string
          closed_by?: string
          final_balance_halalas?: number
          id?: string
          ledger_id?: string
          note?: string | null
          shop_id?: string
          totals?: Json
          verification_snapshot?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "pt_ledger_closings_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "pt_daily_ledgers"
            referencedColumns: ["id"]
          },
        ]
      }
      pt_report_templates: {
        Row: {
          configuration: Json
          created_at: string
          id: string
          is_default: boolean
          name: string
          user_id: string
        }
        Insert: {
          configuration: Json
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          user_id?: string
        }
        Update: {
          configuration?: Json
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      pt_settings: {
        Row: {
          id: number
          standard_rate_bp: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          standard_rate_bp?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          standard_rate_bp?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      purchaser_assignment_shops: {
        Row: {
          assignment_id: string
          created_at: string
          created_by: string | null
          shop_id: string
        }
        Insert: {
          assignment_id: string
          created_at?: string
          created_by?: string | null
          shop_id: string
        }
        Update: {
          assignment_id?: string
          created_at?: string
          created_by?: string | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_assignment_shops_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "purchaser_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_assignment_shops_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_assignments: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          notes: string | null
          responsibility: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          responsibility: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          responsibility?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
        ]
      }
      purchaser_cash_requests: {
        Row: {
          amount_halalas: number
          business_date: string
          closed_at: string | null
          closed_by: string | null
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          manager_user_id: string
          note: string | null
          purchaser_user_id: string
          shop_id: string
          status: string
        }
        Insert: {
          amount_halalas: number
          business_date: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          manager_user_id: string
          note?: string | null
          purchaser_user_id: string
          shop_id: string
          status?: string
        }
        Update: {
          amount_halalas?: number
          business_date?: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          manager_user_id?: string
          note?: string | null
          purchaser_user_id?: string
          shop_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_cash_requests_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_requests_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_cash_requests_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_requests_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_cash_requests_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_cash_returns: {
        Row: {
          amount_halalas: number
          business_date: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          counted_halalas: number | null
          created_at: string
          created_by: string
          dispute_note: string | null
          id: string
          idempotency_key: string
          ledger_id: string
          manager_user_id: string
          note: string | null
          owner_type: string
          purchaser_user_id: string
          reference: string | null
          replaces_return_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          shop_id: string
          status: string
        }
        Insert: {
          amount_halalas: number
          business_date: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          counted_halalas?: number | null
          created_at?: string
          created_by: string
          dispute_note?: string | null
          id?: string
          idempotency_key: string
          ledger_id: string
          manager_user_id: string
          note?: string | null
          owner_type?: string
          purchaser_user_id: string
          reference?: string | null
          replaces_return_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shop_id: string
          status?: string
        }
        Update: {
          amount_halalas?: number
          business_date?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          counted_halalas?: number | null
          created_at?: string
          created_by?: string
          dispute_note?: string | null
          id?: string
          idempotency_key?: string
          ledger_id?: string
          manager_user_id?: string
          note?: string | null
          owner_type?: string
          purchaser_user_id?: string
          reference?: string | null
          replaces_return_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shop_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_cash_returns_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "purchaser_daily_ledgers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_returns_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_returns_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_cash_returns_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_returns_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_cash_returns_replaces_return_id_fkey"
            columns: ["replaces_return_id"]
            isOneToOne: false
            referencedRelation: "purchaser_cash_returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_returns_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_cash_transfers: {
        Row: {
          amount_halalas: number
          business_date: string
          cancel_reason: string | null
          created_at: string
          created_by: string
          dispute_reason: string | null
          entry_method: string
          id: string
          idempotency_key: string
          ledger_id: string
          manager_user_id: string
          note: string | null
          owner_type: string
          purchaser_user_id: string
          received_from_user: string | null
          received_source: string | null
          reference: string | null
          responded_at: string | null
          responded_by: string | null
          shop_id: string
          status: string
          verification_note: string | null
          verification_status: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          amount_halalas: number
          business_date: string
          cancel_reason?: string | null
          created_at?: string
          created_by: string
          dispute_reason?: string | null
          entry_method?: string
          id?: string
          idempotency_key: string
          ledger_id: string
          manager_user_id: string
          note?: string | null
          owner_type?: string
          purchaser_user_id: string
          received_from_user?: string | null
          received_source?: string | null
          reference?: string | null
          responded_at?: string | null
          responded_by?: string | null
          shop_id: string
          status?: string
          verification_note?: string | null
          verification_status?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount_halalas?: number
          business_date?: string
          cancel_reason?: string | null
          created_at?: string
          created_by?: string
          dispute_reason?: string | null
          entry_method?: string
          id?: string
          idempotency_key?: string
          ledger_id?: string
          manager_user_id?: string
          note?: string | null
          owner_type?: string
          purchaser_user_id?: string
          received_from_user?: string | null
          received_source?: string | null
          reference?: string | null
          responded_at?: string | null
          responded_by?: string | null
          shop_id?: string
          status?: string
          verification_note?: string | null
          verification_status?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_cash_transfers_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "purchaser_daily_ledgers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_transfers_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_transfers_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_cash_transfers_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_cash_transfers_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_cash_transfers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_companies: {
        Row: {
          additional_number: string | null
          arabic_name: string | null
          building_number: string | null
          city: string | null
          code: string | null
          code_norm: string | null
          contact_person: string | null
          country: string | null
          cr_number: string | null
          created_at: string
          created_by: string | null
          description: string | null
          district: string | null
          email: string | null
          full_address: string | null
          id: string
          is_active: boolean
          legal_name: string | null
          mobile_number: string | null
          name: string
          name_norm: string | null
          phone: string | null
          postal_code: string | null
          street_name: string | null
          supplier_type: string | null
          updated_at: string
          updated_by: string | null
          vat_number: string | null
          vat_status: string | null
          verification_notes: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          website: string | null
          whatsapp_number: string | null
        }
        Insert: {
          additional_number?: string | null
          arabic_name?: string | null
          building_number?: string | null
          city?: string | null
          code?: string | null
          code_norm?: string | null
          contact_person?: string | null
          country?: string | null
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          district?: string | null
          email?: string | null
          full_address?: string | null
          id?: string
          is_active?: boolean
          legal_name?: string | null
          mobile_number?: string | null
          name: string
          name_norm?: string | null
          phone?: string | null
          postal_code?: string | null
          street_name?: string | null
          supplier_type?: string | null
          updated_at?: string
          updated_by?: string | null
          vat_number?: string | null
          vat_status?: string | null
          verification_notes?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          website?: string | null
          whatsapp_number?: string | null
        }
        Update: {
          additional_number?: string | null
          arabic_name?: string | null
          building_number?: string | null
          city?: string | null
          code?: string | null
          code_norm?: string | null
          contact_person?: string | null
          country?: string | null
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          district?: string | null
          email?: string | null
          full_address?: string | null
          id?: string
          is_active?: boolean
          legal_name?: string | null
          mobile_number?: string | null
          name?: string
          name_norm?: string | null
          phone?: string | null
          postal_code?: string | null
          street_name?: string | null
          supplier_type?: string | null
          updated_at?: string
          updated_by?: string | null
          vat_number?: string | null
          vat_status?: string | null
          verification_notes?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          website?: string | null
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      purchaser_daily_ledgers: {
        Row: {
          business_date: string
          created_at: string
          created_by: string | null
          id: string
          ledger_mode: string
          lock_count: number
          locked_at: string | null
          locked_by: string | null
          opening_halalas: number
          owner_type: string
          purchaser_user_id: string
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          shop_id: string
          status: string
        }
        Insert: {
          business_date: string
          created_at?: string
          created_by?: string | null
          id?: string
          ledger_mode?: string
          lock_count?: number
          locked_at?: string | null
          locked_by?: string | null
          opening_halalas?: number
          owner_type?: string
          purchaser_user_id: string
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          shop_id: string
          status?: string
        }
        Update: {
          business_date?: string
          created_at?: string
          created_by?: string | null
          id?: string
          ledger_mode?: string
          lock_count?: number
          locked_at?: string | null
          locked_by?: string | null
          opening_halalas?: number
          owner_type?: string
          purchaser_user_id?: string
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          shop_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_daily_ledgers_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_daily_ledgers_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_daily_ledgers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_day_verifications: {
        Row: {
          business_date: string
          final_at: string
          final_by: string
          id: string
          image_path: string
          image_uploaded_at: string | null
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          revision: number
          shop_id: string
          snapshot: Json
          status: string
          total_entries: number
        }
        Insert: {
          business_date: string
          final_at?: string
          final_by: string
          id?: string
          image_path: string
          image_uploaded_at?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          revision?: number
          shop_id: string
          snapshot?: Json
          status?: string
          total_entries: number
        }
        Update: {
          business_date?: string
          final_at?: string
          final_by?: string
          id?: string
          image_path?: string
          image_uploaded_at?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          revision?: number
          shop_id?: string
          snapshot?: Json
          status?: string
          total_entries?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_day_verifications_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_ledger_closings: {
        Row: {
          business_date: string
          closed_at: string
          closed_by: string
          final_balance_halalas: number
          id: string
          ledger_id: string
          note: string | null
          owner_type: string
          purchaser_user_id: string
          shop_id: string
          totals: Json
          verification_snapshot: Json
          version: number
        }
        Insert: {
          business_date: string
          closed_at?: string
          closed_by: string
          final_balance_halalas: number
          id?: string
          ledger_id: string
          note?: string | null
          owner_type?: string
          purchaser_user_id: string
          shop_id: string
          totals: Json
          verification_snapshot: Json
          version: number
        }
        Update: {
          business_date?: string
          closed_at?: string
          closed_by?: string
          final_balance_halalas?: number
          id?: string
          ledger_id?: string
          note?: string | null
          owner_type?: string
          purchaser_user_id?: string
          shop_id?: string
          totals?: Json
          verification_snapshot?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_ledger_closings_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "purchaser_daily_ledgers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_manager_mappings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          manager_user_id: string
          purchaser_user_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          manager_user_id: string
          purchaser_user_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          manager_user_id?: string
          purchaser_user_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_manager_mappings_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_manager_mappings_manager_user_id_fkey"
            columns: ["manager_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_manager_mappings_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_manager_mappings_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
        ]
      }
      purchaser_module_settings: {
        Row: {
          accounting_mode: string
          business_timezone: string
          daily_reconciliation_required: boolean
          entry_verification_required: boolean
          final_lock_required: boolean
          id: number
          manager_return_confirmation_required: boolean
          opening_balance_zero: boolean
          purchaser_confirmation_required: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          accounting_mode?: string
          business_timezone?: string
          daily_reconciliation_required?: boolean
          entry_verification_required?: boolean
          final_lock_required?: boolean
          id?: number
          manager_return_confirmation_required?: boolean
          opening_balance_zero?: boolean
          purchaser_confirmation_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          accounting_mode?: string
          business_timezone?: string
          daily_reconciliation_required?: boolean
          entry_verification_required?: boolean
          final_lock_required?: boolean
          id?: number
          manager_return_confirmation_required?: boolean
          opening_balance_zero?: boolean
          purchaser_confirmation_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      purchaser_purchase_entries: {
        Row: {
          admin_override: boolean
          amount_halalas: number
          bank_reference: string | null
          business_date: string
          company_id: string
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          invoice_number: string | null
          invoice_path: string | null
          ledger_id: string
          notes: string | null
          owner_type: string
          payment_type: string
          purchaser_user_id: string
          shop_id: string
          status: string
          updated_at: string
          updated_by: string | null
          verification_note: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          admin_override?: boolean
          amount_halalas: number
          bank_reference?: string | null
          business_date: string
          company_id: string
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          invoice_number?: string | null
          invoice_path?: string | null
          ledger_id: string
          notes?: string | null
          owner_type?: string
          payment_type?: string
          purchaser_user_id: string
          shop_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          verification_note?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          admin_override?: boolean
          amount_halalas?: number
          bank_reference?: string | null
          business_date?: string
          company_id?: string
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          invoice_number?: string | null
          invoice_path?: string | null
          ledger_id?: string
          notes?: string | null
          owner_type?: string
          payment_type?: string
          purchaser_user_id?: string
          shop_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          verification_note?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_purchase_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "purchaser_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_purchase_entries_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "purchaser_daily_ledgers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_purchase_entries_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_purchase_entries_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_purchase_entries_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_shop_ledger_modes: {
        Row: {
          changed_by: string | null
          created_at: string
          effective_from: string
          id: string
          mode: string
          shop_id: string
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          effective_from: string
          id?: string
          mode: string
          shop_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          effective_from?: string
          id?: string
          mode?: string
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_shop_ledger_modes_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      purchaser_shop_verifiers: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          shop_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          shop_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          shop_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_shop_verifiers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_shop_verifiers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_shop_verifiers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
        ]
      }
      purchaser_transaction_audit_logs: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          entity: string
          entity_id: string
          id: string
          new_data: Json | null
          old_data: Json | null
          purchaser_user_id: string | null
          reason: string | null
          shop_id: string | null
        }
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          entity: string
          entity_id: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          purchaser_user_id?: string | null
          reason?: string | null
          shop_id?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          entity?: string
          entity_id?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          purchaser_user_id?: string | null
          reason?: string | null
          shop_id?: string | null
        }
        Relationships: []
      }
      purchaser_verifier_mappings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          purchaser_user_id: string
          updated_at: string
          updated_by: string | null
          verifier_user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          purchaser_user_id: string
          updated_at?: string
          updated_by?: string | null
          verifier_user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          purchaser_user_id?: string
          updated_at?: string
          updated_by?: string | null
          verifier_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchaser_verifier_mappings_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_verifier_mappings_purchaser_user_id_fkey"
            columns: ["purchaser_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "purchaser_verifier_mappings_verifier_user_id_fkey"
            columns: ["verifier_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchaser_verifier_mappings_verifier_user_id_fkey"
            columns: ["verifier_user_id"]
            isOneToOne: false
            referencedRelation: "v_cash_holders"
            referencedColumns: ["user_id"]
          },
        ]
      }
      rba_audit_logs: {
        Row: {
          action_type: string
          actor_user_id: string | null
          created_at: string
          id: string
          new_value: Json | null
          old_value: Json | null
          role_id: string | null
          role_name: string | null
          target_user_id: string | null
        }
        Insert: {
          action_type: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          role_id?: string | null
          role_name?: string | null
          target_user_id?: string | null
        }
        Update: {
          action_type?: string
          actor_user_id?: string | null
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          role_id?: string | null
          role_name?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      rba_permissions: {
        Row: {
          action: string
          description: string | null
          feature: string | null
          id: string
          module: string
          permission_key: string
          section: string | null
        }
        Insert: {
          action: string
          description?: string | null
          feature?: string | null
          id?: string
          module: string
          permission_key: string
          section?: string | null
        }
        Update: {
          action?: string
          description?: string | null
          feature?: string | null
          id?: string
          module?: string
          permission_key?: string
          section?: string | null
        }
        Relationships: []
      }
      rba_role_cashier_scope: {
        Row: {
          cashier_id: string
          id: string
          user_role_id: string
        }
        Insert: {
          cashier_id: string
          id?: string
          user_role_id: string
        }
        Update: {
          cashier_id?: string
          id?: string
          user_role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_role_cashier_scope_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "cashiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rba_role_cashier_scope_user_role_id_fkey"
            columns: ["user_role_id"]
            isOneToOne: false
            referencedRelation: "rba_user_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      rba_role_permissions: {
        Row: {
          id: string
          permission_key: string
          role_id: string
        }
        Insert: {
          id?: string
          permission_key: string
          role_id: string
        }
        Update: {
          id?: string
          permission_key?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "rba_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      rba_role_pm_shops: {
        Row: {
          created_at: string
          kind: string
          role_id: string
          shop_id: string
        }
        Insert: {
          created_at?: string
          kind: string
          role_id: string
          shop_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          role_id?: string
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_role_pm_shops_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "rba_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rba_role_pm_shops_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      rba_role_shop_scope: {
        Row: {
          id: string
          shop_id: string
          user_role_id: string
        }
        Insert: {
          id?: string
          shop_id: string
          user_role_id: string
        }
        Update: {
          id?: string
          shop_id?: string
          user_role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_role_shop_scope_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rba_role_shop_scope_user_role_id_fkey"
            columns: ["user_role_id"]
            isOneToOne: false
            referencedRelation: "rba_user_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      rba_roles: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          description: string | null
          icon: string
          id: string
          name: string
          status: string
          updated_at: string
        }
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string
          id?: string
          name: string
          status?: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string
          id?: string
          name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      rba_user_permissions: {
        Row: {
          allowed: boolean
          id: string
          permission_key: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          allowed?: boolean
          id?: string
          permission_key: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          allowed?: boolean
          id?: string
          permission_key?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      rba_user_role_shops: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          id: string
          role_id: string
          shop_id: string
          status: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          role_id: string
          shop_id: string
          status?: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          role_id?: string
          shop_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_user_role_shops_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "rba_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rba_user_role_shops_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      rba_user_roles: {
        Row: {
          all_shops: boolean
          assigned_at: string
          assigned_by: string | null
          id: string
          role_id: string
          shop_scope: string
          status: string
          user_id: string
        }
        Insert: {
          all_shops?: boolean
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          role_id: string
          shop_scope?: string
          status?: string
          user_id: string
        }
        Update: {
          all_shops?: boolean
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          role_id?: string
          shop_scope?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_user_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "rba_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      rba_user_settings: {
        Row: {
          access_disabled: boolean
          all_shops: boolean
          designation: string | null
          enabled: boolean
          notes: string | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          access_disabled?: boolean
          all_shops?: boolean
          designation?: string | null
          enabled?: boolean
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          access_disabled?: boolean
          all_shops?: boolean
          designation?: string | null
          enabled?: boolean
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      rba_user_shops: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          id: string
          shop_id: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          shop_id: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          shop_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rba_user_shops_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_line_costs: {
        Row: {
          created_at: string
          fifo_cost: number
          id: string
          layers_used: Json
          line_key: string
          product_id: string | null
          profit: number
          qty: number
          sale_id: string
          sale_table: string
          selling_price: number
        }
        Insert: {
          created_at?: string
          fifo_cost?: number
          id?: string
          layers_used?: Json
          line_key: string
          product_id?: string | null
          profit?: number
          qty?: number
          sale_id: string
          sale_table: string
          selling_price?: number
        }
        Update: {
          created_at?: string
          fifo_cost?: number
          id?: string
          layers_used?: Json
          line_key?: string
          product_id?: string | null
          profit?: number
          qty?: number
          sale_id?: string
          sale_table?: string
          selling_price?: number
        }
        Relationships: []
      }
      sales_return_items: {
        Row: {
          created_at: string
          id: string
          line_value: number
          name: string
          price: number
          product_id: string | null
          qty: number
          reason: string | null
          return_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          line_value?: number
          name: string
          price?: number
          product_id?: string | null
          qty: number
          reason?: string | null
          return_id: string
        }
        Update: {
          created_at?: string
          id?: string
          line_value?: number
          name?: string
          price?: number
          product_id?: string | null
          qty?: number
          reason?: string | null
          return_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_return_items_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "sales_returns"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_returns: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_mobile: string | null
          customer_name: string | null
          id: string
          invoice_number: number | null
          notes: string | null
          processed_by_name: string | null
          reason: string | null
          refund_amount: number
          refund_type: string
          return_number: string | null
          return_value: number
          sale_id: string
          total_qty: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name?: string | null
          id?: string
          invoice_number?: number | null
          notes?: string | null
          processed_by_name?: string | null
          reason?: string | null
          refund_amount?: number
          refund_type?: string
          return_number?: string | null
          return_value?: number
          sale_id: string
          total_qty?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name?: string | null
          id?: string
          invoice_number?: number | null
          notes?: string | null
          processed_by_name?: string | null
          reason?: string | null
          refund_amount?: number
          refund_type?: string
          return_number?: string | null
          return_value?: number
          sale_id?: string
          total_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_returns_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "shop_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_cash_deposits: {
        Row: {
          admin_notes: string | null
          amount: number
          attachment_mime: string | null
          attachment_url: string | null
          created_at: string
          deposit_date: string
          id: string
          method: string
          notes: string | null
          reference_number: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salesman_id: string
          status: string
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          amount: number
          attachment_mime?: string | null
          attachment_url?: string | null
          created_at?: string
          deposit_date?: string
          id?: string
          method: string
          notes?: string | null
          reference_number?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          amount?: number
          attachment_mime?: string | null
          attachment_url?: string | null
          created_at?: string
          deposit_date?: string
          id?: string
          method?: string
          notes?: string | null
          reference_number?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      salesman_customer_assignments: {
        Row: {
          additional_number: string | null
          alt_phone: string | null
          area: string | null
          building_number: string | null
          business_type: string | null
          city: string | null
          contact_person: string | null
          cr_number: string | null
          created_at: string
          created_by: string | null
          credit_limit: number
          customer_photo_url: string | null
          district: string | null
          email: string | null
          gps_lat: number | null
          gps_lng: number | null
          id: string
          name_ar: string | null
          notes: string | null
          party_id: string
          payment_terms: string | null
          photo_url: string | null
          postal_code: string | null
          salesman_id: string
          shop_name: string | null
          shop_photo_url: string | null
          status: string
          street_name: string | null
          updated_at: string
          vat_number: string | null
        }
        Insert: {
          additional_number?: string | null
          alt_phone?: string | null
          area?: string | null
          building_number?: string | null
          business_type?: string | null
          city?: string | null
          contact_person?: string | null
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          customer_photo_url?: string | null
          district?: string | null
          email?: string | null
          gps_lat?: number | null
          gps_lng?: number | null
          id?: string
          name_ar?: string | null
          notes?: string | null
          party_id: string
          payment_terms?: string | null
          photo_url?: string | null
          postal_code?: string | null
          salesman_id: string
          shop_name?: string | null
          shop_photo_url?: string | null
          status?: string
          street_name?: string | null
          updated_at?: string
          vat_number?: string | null
        }
        Update: {
          additional_number?: string | null
          alt_phone?: string | null
          area?: string | null
          building_number?: string | null
          business_type?: string | null
          city?: string | null
          contact_person?: string | null
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          customer_photo_url?: string | null
          district?: string | null
          email?: string | null
          gps_lat?: number | null
          gps_lng?: number | null
          id?: string
          name_ar?: string | null
          notes?: string | null
          party_id?: string
          payment_terms?: string | null
          photo_url?: string | null
          postal_code?: string | null
          salesman_id?: string
          shop_name?: string | null
          shop_photo_url?: string | null
          status?: string
          street_name?: string | null
          updated_at?: string
          vat_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "salesman_customer_assignments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_daily_routes: {
        Row: {
          avg_speed_kmh: number
          created_at: string
          end_time: string | null
          first_lat: number | null
          first_lng: number | null
          id: string
          idle_time_ms: number
          is_locked: boolean
          last_lat: number | null
          last_lng: number | null
          locked_at: string | null
          max_speed_kmh: number
          moving_time_ms: number
          route_date: string
          route_points: Json
          start_time: string | null
          total_distance_m: number
          total_pings: number
          total_stops: number
          total_visit_duration_ms: number
          total_visits: number
          updated_at: string
          user_id: string
        }
        Insert: {
          avg_speed_kmh?: number
          created_at?: string
          end_time?: string | null
          first_lat?: number | null
          first_lng?: number | null
          id?: string
          idle_time_ms?: number
          is_locked?: boolean
          last_lat?: number | null
          last_lng?: number | null
          locked_at?: string | null
          max_speed_kmh?: number
          moving_time_ms?: number
          route_date: string
          route_points?: Json
          start_time?: string | null
          total_distance_m?: number
          total_pings?: number
          total_stops?: number
          total_visit_duration_ms?: number
          total_visits?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          avg_speed_kmh?: number
          created_at?: string
          end_time?: string | null
          first_lat?: number | null
          first_lng?: number | null
          id?: string
          idle_time_ms?: number
          is_locked?: boolean
          last_lat?: number | null
          last_lng?: number | null
          locked_at?: string | null
          max_speed_kmh?: number
          moving_time_ms?: number
          route_date?: string
          route_points?: Json
          start_time?: string | null
          total_distance_m?: number
          total_pings?: number
          total_stops?: number
          total_visit_duration_ms?: number
          total_visits?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      salesman_expense_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          key: string
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          key: string
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          key?: string
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      salesman_expenses: {
        Row: {
          admin_notes: string | null
          amount: number
          attachment_mime: string | null
          attachment_url: string | null
          category: string
          created_at: string
          description: string | null
          expense_date: string
          id: string
          reviewed_at: string | null
          reviewed_by: string | null
          salesman_id: string
          status: string
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          amount: number
          attachment_mime?: string | null
          attachment_url?: string | null
          category: string
          created_at?: string
          description?: string | null
          expense_date?: string
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          amount?: number
          attachment_mime?: string | null
          attachment_url?: string | null
          category?: string
          created_at?: string
          description?: string | null
          expense_date?: string
          id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      salesman_gallery_permissions: {
        Row: {
          created_at: string
          device_info: string | null
          granted_at: string | null
          last_sync_at: string | null
          revoked_at: string | null
          salesman_id: string
          status: string
          total_photos: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          device_info?: string | null
          granted_at?: string | null
          last_sync_at?: string | null
          revoked_at?: string | null
          salesman_id: string
          status?: string
          total_photos?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          device_info?: string | null
          granted_at?: string | null
          last_sync_at?: string | null
          revoked_at?: string | null
          salesman_id?: string
          status?: string
          total_photos?: number
          updated_at?: string
        }
        Relationships: []
      }
      salesman_gallery_photos: {
        Row: {
          created_at: string
          device_id: string | null
          file_name: string | null
          file_size: number | null
          height: number | null
          id: string
          mime_type: string | null
          salesman_id: string
          storage_path: string
          taken_at: string | null
          thumb_path: string | null
          width: number | null
        }
        Insert: {
          created_at?: string
          device_id?: string | null
          file_name?: string | null
          file_size?: number | null
          height?: number | null
          id?: string
          mime_type?: string | null
          salesman_id: string
          storage_path: string
          taken_at?: string | null
          thumb_path?: string | null
          width?: number | null
        }
        Update: {
          created_at?: string
          device_id?: string | null
          file_name?: string | null
          file_size?: number | null
          height?: number | null
          id?: string
          mime_type?: string | null
          salesman_id?: string
          storage_path?: string
          taken_at?: string | null
          thumb_path?: string | null
          width?: number | null
        }
        Relationships: []
      }
      salesman_location_status: {
        Row: {
          accuracy: number | null
          address: string | null
          battery: number | null
          heading: number | null
          last_seen_at: string | null
          lat: number | null
          lng: number | null
          permission_state: string
          speed: number | null
          tracking_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          accuracy?: number | null
          address?: string | null
          battery?: number | null
          heading?: number | null
          last_seen_at?: string | null
          lat?: number | null
          lng?: number | null
          permission_state?: string
          speed?: number | null
          tracking_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          accuracy?: number | null
          address?: string | null
          battery?: number | null
          heading?: number | null
          last_seen_at?: string | null
          lat?: number | null
          lng?: number | null
          permission_state?: string
          speed?: number | null
          tracking_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      salesman_locations: {
        Row: {
          accuracy: number | null
          address: string | null
          battery: number | null
          captured_at: string
          created_at: string
          heading: number | null
          id: string
          lat: number
          lng: number
          source: string | null
          speed: number | null
          user_id: string
        }
        Insert: {
          accuracy?: number | null
          address?: string | null
          battery?: number | null
          captured_at?: string
          created_at?: string
          heading?: number | null
          id?: string
          lat: number
          lng: number
          source?: string | null
          speed?: number | null
          user_id: string
        }
        Update: {
          accuracy?: number | null
          address?: string | null
          battery?: number | null
          captured_at?: string
          created_at?: string
          heading?: number | null
          id?: string
          lat?: number
          lng?: number
          source?: string | null
          speed?: number | null
          user_id?: string
        }
        Relationships: []
      }
      salesman_notifications: {
        Row: {
          ack_at: string | null
          ack_required: boolean
          attachment_name: string | null
          attachment_type: string | null
          attachment_url: string | null
          batch_id: string | null
          created_at: string
          created_by: string | null
          delivered_at: string | null
          device_info: Json | null
          id: string
          is_read: boolean
          message: string | null
          priority: string
          read_at: string | null
          scheduled_at: string | null
          status: string
          title: string
          type: string
          user_id: string
        }
        Insert: {
          ack_at?: string | null
          ack_required?: boolean
          attachment_name?: string | null
          attachment_type?: string | null
          attachment_url?: string | null
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          delivered_at?: string | null
          device_info?: Json | null
          id?: string
          is_read?: boolean
          message?: string | null
          priority?: string
          read_at?: string | null
          scheduled_at?: string | null
          status?: string
          title: string
          type?: string
          user_id: string
        }
        Update: {
          ack_at?: string | null
          ack_required?: boolean
          attachment_name?: string | null
          attachment_type?: string | null
          attachment_url?: string | null
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          delivered_at?: string | null
          device_info?: Json | null
          id?: string
          is_read?: boolean
          message?: string | null
          priority?: string
          read_at?: string | null
          scheduled_at?: string | null
          status?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      salesman_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          customer_id: string | null
          id: string
          method: string
          notes: string | null
          sale_id: string | null
          salesman_id: string
        }
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string
          customer_id?: string | null
          id?: string
          method?: string
          notes?: string | null
          sale_id?: string | null
          salesman_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          customer_id?: string | null
          id?: string
          method?: string
          notes?: string | null
          sale_id?: string | null
          salesman_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "salesman_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_personal_products: {
        Row: {
          barcode: string | null
          brand: string | null
          category: string | null
          category_id: string | null
          category_ids: string[]
          compare_price: number | null
          created_at: string
          description: string | null
          expiry_date: string | null
          gallery_image_urls: string[]
          id: string
          image_url: string | null
          is_active: boolean
          is_deleted: boolean
          is_featured: boolean
          is_visible: boolean
          item_code: string | null
          min_stock: number
          name: string
          name_ar: string | null
          name_bn: string | null
          notes: string | null
          opening_stock: number
          purchase_price: number
          salesman_id: string
          selling_price: number
          show_stock: boolean
          sort_order: number
          supplier: string | null
          tax_rate: number
          unit: string | null
          updated_at: string
        }
        Insert: {
          barcode?: string | null
          brand?: string | null
          category?: string | null
          category_id?: string | null
          category_ids?: string[]
          compare_price?: number | null
          created_at?: string
          description?: string | null
          expiry_date?: string | null
          gallery_image_urls?: string[]
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_deleted?: boolean
          is_featured?: boolean
          is_visible?: boolean
          item_code?: string | null
          min_stock?: number
          name: string
          name_ar?: string | null
          name_bn?: string | null
          notes?: string | null
          opening_stock?: number
          purchase_price: number
          salesman_id: string
          selling_price?: number
          show_stock?: boolean
          sort_order?: number
          supplier?: string | null
          tax_rate?: number
          unit?: string | null
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          category?: string | null
          category_id?: string | null
          category_ids?: string[]
          compare_price?: number | null
          created_at?: string
          description?: string | null
          expiry_date?: string | null
          gallery_image_urls?: string[]
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_deleted?: boolean
          is_featured?: boolean
          is_visible?: boolean
          item_code?: string | null
          min_stock?: number
          name?: string
          name_ar?: string | null
          name_bn?: string | null
          notes?: string | null
          opening_stock?: number
          purchase_price?: number
          salesman_id?: string
          selling_price?: number
          show_stock?: boolean
          sort_order?: number
          supplier?: string | null
          tax_rate?: number
          unit?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      salesman_personal_sale_lines: {
        Row: {
          cost: number
          created_at: string
          id: string
          name: string
          price: number
          product_id: string
          profit: number
          purchase_price: number
          qty: number
          revenue: number
          sale_id: string
          salesman_id: string
        }
        Insert: {
          cost?: number
          created_at?: string
          id?: string
          name: string
          price: number
          product_id: string
          profit?: number
          purchase_price?: number
          qty: number
          revenue?: number
          sale_id: string
          salesman_id: string
        }
        Update: {
          cost?: number
          created_at?: string
          id?: string
          name?: string
          price?: number
          product_id?: string
          profit?: number
          purchase_price?: number
          qty?: number
          revenue?: number
          sale_id?: string
          salesman_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_personal_sale_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "salesman_personal_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_personal_sale_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "salesman_personal_stock_view"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "salesman_personal_sale_lines_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "salesman_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_personal_stock_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          product_id: string
          qty: number
          ref_id: string | null
          ref_type: string | null
          salesman_id: string
          type: string
          unit_cost: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id: string
          qty: number
          ref_id?: string | null
          ref_type?: string | null
          salesman_id: string
          type: string
          unit_cost?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          product_id?: string
          qty?: number
          ref_id?: string | null
          ref_type?: string | null
          salesman_id?: string
          type?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "salesman_personal_stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "salesman_personal_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_personal_stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "salesman_personal_stock_view"
            referencedColumns: ["product_id"]
          },
        ]
      }
      salesman_sale_drafts: {
        Row: {
          created_at: string
          id: string
          label: string | null
          payload: Json
          salesman_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string | null
          payload?: Json
          salesman_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string | null
          payload?: Json
          salesman_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      salesman_sale_items: {
        Row: {
          cost: number
          created_at: string
          id: string
          line_total: number
          name: string
          price: number
          product_id: string | null
          qty: number
          sale_id: string
          salesman_id: string
        }
        Insert: {
          cost?: number
          created_at?: string
          id?: string
          line_total?: number
          name: string
          price?: number
          product_id?: string | null
          qty?: number
          sale_id: string
          salesman_id: string
        }
        Update: {
          cost?: number
          created_at?: string
          id?: string
          line_total?: number
          name?: string
          price?: number
          product_id?: string | null
          qty?: number
          sale_id?: string
          salesman_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "salesman_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_sales: {
        Row: {
          attachment_url: string | null
          created_at: string
          created_by: string
          customer_id: string | null
          customer_mobile: string | null
          customer_name: string
          discount: number
          due_amount: number
          id: string
          invoice_number: string
          is_deleted: boolean
          items: Json
          notes: string | null
          paid_amount: number
          payment_method: string
          salesman_id: string
          status: string
          subtotal: number
          tax: number
          total: number
          txn_date: string
          updated_at: string
        }
        Insert: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name?: string
          discount?: number
          due_amount?: number
          id?: string
          invoice_number: string
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          paid_amount?: number
          payment_method?: string
          salesman_id: string
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name?: string
          discount?: number
          due_amount?: number
          id?: string
          invoice_number?: string
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          paid_amount?: number
          payment_method?: string
          salesman_id?: string
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_settings_audit: {
        Row: {
          changed_by: string
          created_at: string
          id: string
          new_value: Json | null
          old_value: Json | null
          salesman_id: string
          setting_key: string
        }
        Insert: {
          changed_by: string
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          salesman_id: string
          setting_key: string
        }
        Update: {
          changed_by?: string
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          salesman_id?: string
          setting_key?: string
        }
        Relationships: []
      }
      salesman_stock: {
        Row: {
          created_at: string
          id: string
          min_stock: number
          product_id: string
          quantity: number
          salesman_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          min_stock?: number
          product_id: string
          quantity?: number
          salesman_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          min_stock?: number
          product_id?: string
          quantity?: number
          salesman_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_stock_movements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          movement_type: string
          notes: string | null
          product_id: string
          quantity: number
          reference_id: string | null
          salesman_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          movement_type: string
          notes?: string | null
          product_id: string
          quantity: number
          reference_id?: string | null
          salesman_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          movement_type?: string
          notes?: string | null
          product_id?: string
          quantity?: number
          reference_id?: string | null
          salesman_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_stock_requests: {
        Row: {
          admin_notes: string | null
          approved_qty: number | null
          created_at: string
          id: string
          notes: string | null
          product_id: string
          requested_qty: number
          reviewed_at: string | null
          reviewed_by: string | null
          salesman_id: string
          status: string
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          approved_qty?: number | null
          created_at?: string
          id?: string
          notes?: string | null
          product_id: string
          requested_qty: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          approved_qty?: number | null
          created_at?: string
          id?: string
          notes?: string | null
          product_id?: string
          requested_qty?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_stock_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_stock_returns: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          product_id: string
          quantity: number
          reason: string
          reviewed_at: string | null
          reviewed_by: string | null
          salesman_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          product_id: string
          quantity: number
          reason: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          product_id?: string
          quantity?: number
          reason?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          salesman_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salesman_stock_returns_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_returns_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salesman_stock_returns_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_targets: {
        Row: {
          bonus_calc_mode: string
          bonus_paid_amount: number
          bonus_payment_date: string | null
          bonus_payment_ref: string | null
          bonus_status: string
          bonus_tiers: Json
          bonus_type: string
          bonus_value: number
          category_target: Json
          collection_target: number
          commission_applies_on: string
          commission_paid_amount: number
          commission_type: string
          commission_value: number
          conditions: Json
          created_at: string
          created_by: string | null
          id: string
          invoice_count_target: number
          month: string
          new_customers_target: number
          notes: string | null
          notification_thresholds: Json
          penalty_rules: Json
          period_end: string | null
          period_start: string | null
          period_type: string
          product_qty_target: number
          reward_types: Json
          sales_target: number
          salesman_id: string
          target_type: string
          updated_at: string
        }
        Insert: {
          bonus_calc_mode?: string
          bonus_paid_amount?: number
          bonus_payment_date?: string | null
          bonus_payment_ref?: string | null
          bonus_status?: string
          bonus_tiers?: Json
          bonus_type?: string
          bonus_value?: number
          category_target?: Json
          collection_target?: number
          commission_applies_on?: string
          commission_paid_amount?: number
          commission_type?: string
          commission_value?: number
          conditions?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_count_target?: number
          month: string
          new_customers_target?: number
          notes?: string | null
          notification_thresholds?: Json
          penalty_rules?: Json
          period_end?: string | null
          period_start?: string | null
          period_type?: string
          product_qty_target?: number
          reward_types?: Json
          sales_target?: number
          salesman_id: string
          target_type?: string
          updated_at?: string
        }
        Update: {
          bonus_calc_mode?: string
          bonus_paid_amount?: number
          bonus_payment_date?: string | null
          bonus_payment_ref?: string | null
          bonus_status?: string
          bonus_tiers?: Json
          bonus_type?: string
          bonus_value?: number
          category_target?: Json
          collection_target?: number
          commission_applies_on?: string
          commission_paid_amount?: number
          commission_type?: string
          commission_value?: number
          conditions?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_count_target?: number
          month?: string
          new_customers_target?: number
          notes?: string | null
          notification_thresholds?: Json
          penalty_rules?: Json
          period_end?: string | null
          period_start?: string | null
          period_type?: string
          product_qty_target?: number
          reward_types?: Json
          sales_target?: number
          salesman_id?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      shop_ad_popup: {
        Row: {
          button_link: string | null
          button_text: string | null
          id: number
          image_url: string | null
          is_active: boolean
          message: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          button_link?: string | null
          button_text?: string | null
          id?: number
          image_url?: string | null
          is_active?: boolean
          message?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          button_link?: string | null
          button_text?: string | null
          id?: number
          image_url?: string | null
          is_active?: boolean
          message?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      shop_ads: {
        Row: {
          button_link: string | null
          button_text: string | null
          click_count: number
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          image_url: string | null
          is_active: boolean
          link_type: string
          link_value: string | null
          placement: string
          priority: number
          sort_order: number
          start_date: string | null
          subtitle: string | null
          title: string | null
          updated_at: string
          view_count: number
        }
        Insert: {
          button_link?: string | null
          button_text?: string | null
          click_count?: number
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          link_type?: string
          link_value?: string | null
          placement?: string
          priority?: number
          sort_order?: number
          start_date?: string | null
          subtitle?: string | null
          title?: string | null
          updated_at?: string
          view_count?: number
        }
        Update: {
          button_link?: string | null
          button_text?: string | null
          click_count?: number
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          link_type?: string
          link_value?: string | null
          placement?: string
          priority?: number
          sort_order?: number
          start_date?: string | null
          subtitle?: string | null
          title?: string | null
          updated_at?: string
          view_count?: number
        }
        Relationships: []
      }
      shop_banners: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          end_date: string | null
          id: string
          image_url: string
          is_active: boolean
          link_type: string
          link_url: string | null
          link_value: string | null
          message: string | null
          message_ar: string | null
          message_bn: string | null
          sort_order: number
          start_date: string | null
          title: string | null
          title_ar: string | null
          title_bn: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          image_url: string
          is_active?: boolean
          link_type?: string
          link_url?: string | null
          link_value?: string | null
          message?: string | null
          message_ar?: string | null
          message_bn?: string | null
          sort_order?: number
          start_date?: string | null
          title?: string | null
          title_ar?: string | null
          title_bn?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          image_url?: string
          is_active?: boolean
          link_type?: string
          link_url?: string | null
          link_value?: string | null
          message?: string | null
          message_ar?: string | null
          message_bn?: string | null
          sort_order?: number
          start_date?: string | null
          title?: string | null
          title_ar?: string | null
          title_bn?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      shop_categories: {
        Row: {
          created_at: string
          created_by: string | null
          icon: string | null
          id: string
          is_active: boolean
          name: string
          name_ar: string | null
          name_bn: string | null
          slug: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name: string
          name_ar?: string | null
          name_bn?: string | null
          slug?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name?: string
          name_ar?: string | null
          name_bn?: string | null
          slug?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      shop_entries: {
        Row: {
          attachment_url: string | null
          bank_sale: number
          cash_sale: number
          cashier_id: string | null
          created_at: string
          created_by: string | null
          credit_sale: number
          deleted_at: string | null
          deleted_by: string | null
          difference: number
          due_receivable: number
          entry_type: string
          expense_amount: number
          id: string
          is_deleted: boolean
          notes: string | null
          ocr_confidence: string | null
          ocr_original_amount: number | null
          ocr_scan_id: string | null
          pos_sale: number
          purchase_amount: number
          shop_id: string
          txn_date: string
          withdraw_amount: number
        }
        Insert: {
          attachment_url?: string | null
          bank_sale?: number
          cash_sale?: number
          cashier_id?: string | null
          created_at?: string
          created_by?: string | null
          credit_sale?: number
          deleted_at?: string | null
          deleted_by?: string | null
          difference?: number
          due_receivable?: number
          entry_type: string
          expense_amount?: number
          id?: string
          is_deleted?: boolean
          notes?: string | null
          ocr_confidence?: string | null
          ocr_original_amount?: number | null
          ocr_scan_id?: string | null
          pos_sale?: number
          purchase_amount?: number
          shop_id: string
          txn_date?: string
          withdraw_amount?: number
        }
        Update: {
          attachment_url?: string | null
          bank_sale?: number
          cash_sale?: number
          cashier_id?: string | null
          created_at?: string
          created_by?: string | null
          credit_sale?: number
          deleted_at?: string | null
          deleted_by?: string | null
          difference?: number
          due_receivable?: number
          entry_type?: string
          expense_amount?: number
          id?: string
          is_deleted?: boolean
          notes?: string | null
          ocr_confidence?: string | null
          ocr_original_amount?: number | null
          ocr_scan_id?: string | null
          pos_sale?: number
          purchase_amount?: number
          shop_id?: string
          txn_date?: string
          withdraw_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "shop_entries_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "cashiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_entries_ocr_scan_id_fkey"
            columns: ["ocr_scan_id"]
            isOneToOne: false
            referencedRelation: "ai_scans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_entries_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_notifications: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          is_pinned: boolean
          message: string | null
          title: string
          type: Database["public"]["Enums"]["shop_notification_type"]
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          is_pinned?: boolean
          message?: string | null
          title: string
          type?: Database["public"]["Enums"]["shop_notification_type"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          is_pinned?: boolean
          message?: string | null
          title?: string
          type?: Database["public"]["Enums"]["shop_notification_type"]
        }
        Relationships: []
      }
      shop_orders: {
        Row: {
          admin_notes: string | null
          created_at: string
          customer_address: string | null
          customer_mobile: string
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          items: Json
          notes: string | null
          order_number: number
          status: Database["public"]["Enums"]["shop_order_status"]
          total: number
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string
          customer_address?: string | null
          customer_mobile: string
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_number?: number
          status?: Database["public"]["Enums"]["shop_order_status"]
          total?: number
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          customer_address?: string | null
          customer_mobile?: string
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_number?: number
          status?: Database["public"]["Enums"]["shop_order_status"]
          total?: number
          updated_at?: string
        }
        Relationships: []
      }
      shop_popup_ads: {
        Row: {
          auto_minimize_seconds: number
          button_link: string | null
          button_text: string | null
          created_at: string
          id: string
          image_url: string | null
          is_active: boolean
          link_type: string
          link_value: string | null
          sort_order: number
          subtitle: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          auto_minimize_seconds?: number
          button_link?: string | null
          button_text?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          link_type?: string
          link_value?: string | null
          sort_order?: number
          subtitle?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          auto_minimize_seconds?: number
          button_link?: string | null
          button_text?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          link_type?: string
          link_value?: string | null
          sort_order?: number
          subtitle?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      shop_products: {
        Row: {
          is_active: boolean
          barcode: string | null
          category_id: string | null
          category_ids: string[]
          compare_price: number | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          gallery_image_urls: string[]
          id: string
          image_url: string | null
          is_deleted: boolean
          is_featured: boolean
          is_visible: boolean
          item_code: string | null
          location: string | null
          min_stock: number
          name: string
          name_ar: string | null
          name_bn: string | null
          price: number
          purchase_price: number
          search_keywords: string[]
          show_stock: boolean
          sort_order: number
          stock: number
          tax_inclusive: boolean
          tax_rate: number
          updated_at: string
          warehouse_item_id: string | null
        }
        Insert: {
          is_active?: boolean
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[]
          compare_price?: number | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          gallery_image_urls?: string[]
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_featured?: boolean
          is_visible?: boolean
          item_code?: string | null
          location?: string | null
          min_stock?: number
          name: string
          name_ar?: string | null
          name_bn?: string | null
          price?: number
          purchase_price?: number
          search_keywords?: string[]
          show_stock?: boolean
          sort_order?: number
          stock?: number
          tax_inclusive?: boolean
          tax_rate?: number
          updated_at?: string
          warehouse_item_id?: string | null
        }
        Update: {
          is_active?: boolean
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[]
          compare_price?: number | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          gallery_image_urls?: string[]
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_featured?: boolean
          is_visible?: boolean
          item_code?: string | null
          location?: string | null
          min_stock?: number
          name?: string
          name_ar?: string | null
          name_bn?: string | null
          price?: number
          purchase_price?: number
          search_keywords?: string[]
          show_stock?: boolean
          sort_order?: number
          stock?: number
          tax_inclusive?: boolean
          tax_rate?: number
          updated_at?: string
          warehouse_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "shop_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_products_warehouse_item_id_fkey"
            columns: ["warehouse_item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_purchases: {
        Row: {
          attachment_url: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          invoice_number: number
          is_deleted: boolean
          items: Json
          memo_date: string | null
          notes: string | null
          status: string
          subtotal: number
          supplier_mobile: string | null
          supplier_name: string
          tax: number
          total: number
          txn_date: string
          updated_at: string
        }
        Insert: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          memo_date?: string | null
          notes?: string | null
          status?: string
          subtotal?: number
          supplier_mobile?: string | null
          supplier_name: string
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          memo_date?: string | null
          notes?: string | null
          status?: string
          subtotal?: number
          supplier_mobile?: string | null
          supplier_name?: string
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      shop_sales: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_mobile: string | null
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          discount: number
          due_amount: number
          edit_count: number
          id: string
          invoice_number: number
          is_deleted: boolean
          items: Json
          notes: string | null
          order_id: string | null
          paid_amount: number
          payment_breakdown: Json
          payment_method: string
          status: string
          subtotal: number
          tax: number
          total: number
          txn_date: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          discount?: number
          due_amount?: number
          edit_count?: number
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_id?: string | null
          paid_amount?: number
          payment_breakdown?: Json
          payment_method?: string
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          discount?: number
          due_amount?: number
          edit_count?: number
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_id?: string | null
          paid_amount?: number
          payment_breakdown?: Json
          payment_method?: string
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pos_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_visit_v2_records: {
        Row: {
          bank_amount: number
          captured_address: string | null
          cash_amount: number
          company_id: string | null
          created_at: string
          credit_amount: number
          customer_id: string | null
          customer_name: string
          device_time: string | null
          gps_accuracy: number | null
          id: string
          is_zero_sale: boolean
          lat: number | null
          lng: number | null
          location_status: string
          notes: string | null
          payment_type: string
          photo_captured_at: string
          photo_url: string
          sale_amount: number
          salesman_id: string
          shop_name: string | null
          submitted_at: string
          updated_at: string
        }
        Insert: {
          bank_amount?: number
          captured_address?: string | null
          cash_amount?: number
          company_id?: string | null
          created_at?: string
          credit_amount?: number
          customer_id?: string | null
          customer_name: string
          device_time?: string | null
          gps_accuracy?: number | null
          id?: string
          is_zero_sale?: boolean
          lat?: number | null
          lng?: number | null
          location_status?: string
          notes?: string | null
          payment_type?: string
          photo_captured_at?: string
          photo_url: string
          sale_amount?: number
          salesman_id: string
          shop_name?: string | null
          submitted_at?: string
          updated_at?: string
        }
        Update: {
          bank_amount?: number
          captured_address?: string | null
          cash_amount?: number
          company_id?: string | null
          created_at?: string
          credit_amount?: number
          customer_id?: string | null
          customer_name?: string
          device_time?: string | null
          gps_accuracy?: number | null
          id?: string
          is_zero_sale?: boolean
          lat?: number | null
          lng?: number | null
          location_status?: string
          notes?: string | null
          payment_type?: string
          photo_captured_at?: string
          photo_url?: string
          sale_amount?: number
          salesman_id?: string
          shop_name?: string | null
          submitted_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      shop_visits: {
        Row: {
          address: string | null
          battery_pct: number | null
          created_at: string
          customer_id: string | null
          customer_name: string
          device_time: string | null
          distance_from_customer_m: number | null
          gps_accuracy: number | null
          id: string
          is_new_shop: boolean
          lat: number
          lng: number
          network_status: string | null
          notes: string | null
          photo_url: string
          salesman_id: string
          status: string
          suspicious_reasons: string[] | null
          updated_at: string
          visited_at: string
        }
        Insert: {
          address?: string | null
          battery_pct?: number | null
          created_at?: string
          customer_id?: string | null
          customer_name: string
          device_time?: string | null
          distance_from_customer_m?: number | null
          gps_accuracy?: number | null
          id?: string
          is_new_shop?: boolean
          lat: number
          lng: number
          network_status?: string | null
          notes?: string | null
          photo_url: string
          salesman_id: string
          status?: string
          suspicious_reasons?: string[] | null
          updated_at?: string
          visited_at?: string
        }
        Update: {
          address?: string | null
          battery_pct?: number | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string
          device_time?: string | null
          distance_from_customer_m?: number | null
          gps_accuracy?: number | null
          id?: string
          is_new_shop?: boolean
          lat?: number
          lng?: number
          network_status?: string | null
          notes?: string | null
          photo_url?: string
          salesman_id?: string
          status?: string
          suspicious_reasons?: string[] | null
          updated_at?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_visits_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
        ]
      }
      shops: {
        Row: {
          additional_number: string | null
          address: string | null
          address_ar: string | null
          alt_mobile: string | null
          building_number: string | null
          city: string | null
          country: string | null
          cr_number: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          display_name: string | null
          district: string | null
          email: string | null
          id: string
          internal_notes: string | null
          invoice_address_ar: string | null
          invoice_address_en: string | null
          invoice_contact: string | null
          invoice_name_ar: string | null
          invoice_name_en: string | null
          invoice_notes: string | null
          is_deleted: boolean
          landline: string | null
          legal_name: string | null
          legal_name_ar: string | null
          license_number: string | null
          logo_url: string | null
          mobile: string | null
          name: string
          name_ar: string | null
          name_en: string | null
          opening_cash: number
          opening_credit: number
          postal_code: string | null
          reg_expiry: string | null
          reg_identifier: string | null
          region: string | null
          shop_code: string
          shop_type: Database["public"]["Enums"]["shop_type"]
          short_address: string | null
          status: string
          street_ar: string | null
          street_en: string | null
          unified_number: string | null
          updated_at: string
          vat_number: string | null
          website: string | null
          whatsapp: string | null
        }
        Insert: {
          additional_number?: string | null
          address?: string | null
          address_ar?: string | null
          alt_mobile?: string | null
          building_number?: string | null
          city?: string | null
          country?: string | null
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          display_name?: string | null
          district?: string | null
          email?: string | null
          id?: string
          internal_notes?: string | null
          invoice_address_ar?: string | null
          invoice_address_en?: string | null
          invoice_contact?: string | null
          invoice_name_ar?: string | null
          invoice_name_en?: string | null
          invoice_notes?: string | null
          is_deleted?: boolean
          landline?: string | null
          legal_name?: string | null
          legal_name_ar?: string | null
          license_number?: string | null
          logo_url?: string | null
          mobile?: string | null
          name: string
          name_ar?: string | null
          name_en?: string | null
          opening_cash?: number
          opening_credit?: number
          postal_code?: string | null
          reg_expiry?: string | null
          reg_identifier?: string | null
          region?: string | null
          shop_code?: string
          shop_type?: Database["public"]["Enums"]["shop_type"]
          short_address?: string | null
          status?: string
          street_ar?: string | null
          street_en?: string | null
          unified_number?: string | null
          updated_at?: string
          vat_number?: string | null
          website?: string | null
          whatsapp?: string | null
        }
        Update: {
          additional_number?: string | null
          address?: string | null
          address_ar?: string | null
          alt_mobile?: string | null
          building_number?: string | null
          city?: string | null
          country?: string | null
          cr_number?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          display_name?: string | null
          district?: string | null
          email?: string | null
          id?: string
          internal_notes?: string | null
          invoice_address_ar?: string | null
          invoice_address_en?: string | null
          invoice_contact?: string | null
          invoice_name_ar?: string | null
          invoice_name_en?: string | null
          invoice_notes?: string | null
          is_deleted?: boolean
          landline?: string | null
          legal_name?: string | null
          legal_name_ar?: string | null
          license_number?: string | null
          logo_url?: string | null
          mobile?: string | null
          name?: string
          name_ar?: string | null
          name_en?: string | null
          opening_cash?: number
          opening_credit?: number
          postal_code?: string | null
          reg_expiry?: string | null
          reg_identifier?: string | null
          region?: string | null
          shop_code?: string
          shop_type?: Database["public"]["Enums"]["shop_type"]
          short_address?: string | null
          status?: string
          street_ar?: string | null
          street_en?: string | null
          unified_number?: string | null
          updated_at?: string
          vat_number?: string | null
          website?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      stock_count_adjustments: {
        Row: {
          created_at: string
          created_by: string | null
          diff_qty: number
          diff_value: number
          id: string
          note: string | null
          physical_qty: number
          product_id: string
          product_name: string
          reason: string | null
          session_id: string
          system_qty: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          diff_qty: number
          diff_value?: number
          id?: string
          note?: string | null
          physical_qty: number
          product_id: string
          product_name: string
          reason?: string | null
          session_id: string
          system_qty: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          diff_qty?: number
          diff_value?: number
          id?: string
          note?: string | null
          physical_qty?: number
          product_id?: string
          product_name?: string
          reason?: string | null
          session_id?: string
          system_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_count_adjustments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_adjustments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_adjustments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_adjustments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "stock_count_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_count_items: {
        Row: {
          barcode: string | null
          category: string | null
          counted_at: string | null
          counted_by: string | null
          created_at: string
          frozen_qty: number
          id: string
          name: string
          physical_qty: number | null
          product_id: string
          purchase_price: number
          session_id: string
          updated_at: string
        }
        Insert: {
          barcode?: string | null
          category?: string | null
          counted_at?: string | null
          counted_by?: string | null
          created_at?: string
          frozen_qty?: number
          id?: string
          name: string
          physical_qty?: number | null
          product_id: string
          purchase_price?: number
          session_id: string
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          category?: string | null
          counted_at?: string | null
          counted_by?: string | null
          created_at?: string
          frozen_qty?: number
          id?: string
          name?: string
          physical_qty?: number | null
          product_id?: string
          purchase_price?: number
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_count_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "stock_count_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_count_sessions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          blind_count: boolean
          count_date: string
          counted_products: number
          created_at: string
          created_by: string | null
          diff_qty: number
          diff_value: number
          id: string
          is_deleted: boolean
          name: string
          scan_mode: string
          shop_id: string | null
          status: string
          stock_applied: boolean
          stock_applied_at: string | null
          stock_applied_by: string | null
          total_products: number
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          blind_count?: boolean
          count_date?: string
          counted_products?: number
          created_at?: string
          created_by?: string | null
          diff_qty?: number
          diff_value?: number
          id?: string
          is_deleted?: boolean
          name: string
          scan_mode?: string
          shop_id?: string | null
          status?: string
          stock_applied?: boolean
          stock_applied_at?: string | null
          stock_applied_by?: string | null
          total_products?: number
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          blind_count?: boolean
          count_date?: string
          counted_products?: number
          created_at?: string
          created_by?: string | null
          diff_qty?: number
          diff_value?: number
          id?: string
          is_deleted?: boolean
          name?: string
          scan_mode?: string
          shop_id?: string | null
          status?: string
          stock_applied?: boolean
          stock_applied_at?: string | null
          stock_applied_by?: string | null
          total_products?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_count_sessions_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_audit: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          created_at: string
          id: string
          meta: Json | null
          transfer_id: string
        }
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          meta?: Json | null
          transfer_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          meta?: Json | null
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_audit_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          barcode: string | null
          created_at: string
          id: string
          line_value: number
          product_id: string
          product_name: string
          purchase_price: number
          qty: number
          sale_price: number
          transfer_id: string
          unit: string | null
          warehouse_stock_snapshot: number | null
        }
        Insert: {
          barcode?: string | null
          created_at?: string
          id?: string
          line_value?: number
          product_id: string
          product_name: string
          purchase_price?: number
          qty: number
          sale_price?: number
          transfer_id: string
          unit?: string | null
          warehouse_stock_snapshot?: number | null
        }
        Update: {
          barcode?: string | null
          created_at?: string
          id?: string
          line_value?: number
          product_id?: string
          product_name?: string
          purchase_price?: number
          qty?: number
          sale_price?: number
          transfer_id?: string
          unit?: string | null
          warehouse_stock_snapshot?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          allow_negative: boolean
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          id: string
          reference_no: string | null
          reject_reason: string | null
          rejected_at: string | null
          rejected_by: string | null
          remarks: string | null
          salesman_id: string
          sent_at: string | null
          sent_by: string | null
          status: string
          total_products: number
          total_qty: number
          total_value: number
          transfer_date: string
          transfer_no: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          allow_negative?: boolean
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          reference_no?: string | null
          reject_reason?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          remarks?: string | null
          salesman_id: string
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          total_products?: number
          total_qty?: number
          total_value?: number
          transfer_date?: string
          transfer_no: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          allow_negative?: boolean
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          reference_no?: string | null
          reject_reason?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          remarks?: string | null
          salesman_id?: string
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          total_products?: number
          total_qty?: number
          total_value?: number
          transfer_date?: string
          transfer_no?: string
          updated_at?: string
        }
        Relationships: []
      }
      sub_categories: {
        Row: {
          category_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          name: string
        }
        Insert: {
          category_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          name: string
        }
        Update: {
          category_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          attachment_url: string | null
          cashier: string | null
          category: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          notes: string | null
          payment_method: Database["public"]["Enums"]["pay_method"]
          shop_id: string | null
          source: string | null
          source_ref_id: string | null
          subcategory: string | null
          txn_date: string
          type: Database["public"]["Enums"]["txn_type"]
        }
        Insert: {
          amount: number
          attachment_url?: string | null
          cashier?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          payment_method?: Database["public"]["Enums"]["pay_method"]
          shop_id?: string | null
          source?: string | null
          source_ref_id?: string | null
          subcategory?: string | null
          txn_date?: string
          type: Database["public"]["Enums"]["txn_type"]
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          cashier?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          payment_method?: Database["public"]["Enums"]["pay_method"]
          shop_id?: string | null
          source?: string | null
          source_ref_id?: string | null
          subcategory?: string | null
          txn_date?: string
          type?: Database["public"]["Enums"]["txn_type"]
        }
        Relationships: [
          {
            foreignKeyName: "transactions_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      user_page_access: {
        Row: {
          created_at: string
          page_key: string
          user_id: string
        }
        Insert: {
          created_at?: string
          page_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          page_key?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_shop_access: {
        Row: {
          created_at: string
          id: string
          shop_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          shop_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          shop_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_shop_access_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_actions: {
        Row: {
          action_type: string
          created_at: string
          created_by: string | null
          document_id: string
          done_at: string | null
          done_by: string | null
          due_date: string | null
          id: string
          is_done: boolean
          notes: string | null
          responsible_user_id: string | null
        }
        Insert: {
          action_type: string
          created_at?: string
          created_by?: string | null
          document_id: string
          done_at?: string | null
          done_by?: string | null
          due_date?: string | null
          id?: string
          is_done?: boolean
          notes?: string | null
          responsible_user_id?: string | null
        }
        Update: {
          action_type?: string
          created_at?: string
          created_by?: string | null
          document_id?: string
          done_at?: string | null
          done_by?: string | null
          due_date?: string | null
          id?: string
          is_done?: boolean
          notes?: string | null
          responsible_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vault_actions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "vault_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_categories: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          parent_id: string | null
          sort_order: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          parent_id?: string | null
          sort_order?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          parent_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "vault_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "vault_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_document_versions: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string
          expiry_date: string | null
          file_name: string | null
          file_path: string | null
          id: string
          is_current: boolean
          issue_date: string | null
          kind: string
          mime: string | null
          notes: string | null
          renewal_cost: number | null
          version_label: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id: string
          expiry_date?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          issue_date?: string | null
          kind?: string
          mime?: string | null
          notes?: string | null
          renewal_cost?: number | null
          version_label?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string
          expiry_date?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          issue_date?: string | null
          kind?: string
          mime?: string | null
          notes?: string | null
          renewal_cost?: number | null
          version_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vault_document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "vault_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_documents: {
        Row: {
          allowed_roles: string[]
          allowed_users: string[]
          archived_at: string | null
          archived_by: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          custom_reminders: string[]
          deleted_at: string | null
          deleted_by: string | null
          doc_number: string | null
          expiry_date: string | null
          folder_id: string | null
          id: string
          is_archived: boolean
          is_deleted: boolean
          is_sensitive: boolean
          issue_date: string | null
          issued_by: string | null
          name: string
          notes: string | null
          reminder_days: number[]
          renewal_date: string | null
          renewal_fee_pending: boolean
          responsible_user_id: string | null
          shop_id: string | null
          tags: string[]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          allowed_roles?: string[]
          allowed_users?: string[]
          archived_at?: string | null
          archived_by?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_reminders?: string[]
          deleted_at?: string | null
          deleted_by?: string | null
          doc_number?: string | null
          expiry_date?: string | null
          folder_id?: string | null
          id?: string
          is_archived?: boolean
          is_deleted?: boolean
          is_sensitive?: boolean
          issue_date?: string | null
          issued_by?: string | null
          name: string
          notes?: string | null
          reminder_days?: number[]
          renewal_date?: string | null
          renewal_fee_pending?: boolean
          responsible_user_id?: string | null
          shop_id?: string | null
          tags?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allowed_roles?: string[]
          allowed_users?: string[]
          archived_at?: string | null
          archived_by?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_reminders?: string[]
          deleted_at?: string | null
          deleted_by?: string | null
          doc_number?: string | null
          expiry_date?: string | null
          folder_id?: string | null
          id?: string
          is_archived?: boolean
          is_deleted?: boolean
          is_sensitive?: boolean
          issue_date?: string | null
          issued_by?: string | null
          name?: string
          notes?: string | null
          reminder_days?: number[]
          renewal_date?: string | null
          renewal_fee_pending?: boolean
          responsible_user_id?: string | null
          shop_id?: string | null
          tags?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vault_documents_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "vault_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vault_documents_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "vault_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vault_documents_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_favorites: {
        Row: {
          created_at: string
          document_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          document_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          document_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vault_favorites_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "vault_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_folders: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      vault_transactions: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          document_id: string | null
          id: string
          is_deleted: boolean
          notes: string | null
          party: string | null
          payment_method: string
          receipt_mime: string | null
          receipt_path: string | null
          reference: string | null
          shop_id: string | null
          title: string
          txn_date: string
          txn_type: string
          updated_at: string
          updated_by: string | null
          version_id: string | null
        }
        Insert: {
          amount: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          document_id?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          party?: string | null
          payment_method?: string
          receipt_mime?: string | null
          receipt_path?: string | null
          reference?: string | null
          shop_id?: string | null
          title: string
          txn_date?: string
          txn_type?: string
          updated_at?: string
          updated_by?: string | null
          version_id?: string | null
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          document_id?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          party?: string | null
          payment_method?: string
          receipt_mime?: string | null
          receipt_path?: string | null
          reference?: string | null
          shop_id?: string | null
          title?: string
          txn_date?: string
          txn_type?: string
          updated_at?: string
          updated_by?: string | null
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vault_transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "vault_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vault_transactions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "vault_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vault_transactions_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vault_transactions_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "vault_document_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_items: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          product_name: string
          purchase_price: number
          quantity: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          product_name: string
          purchase_price?: number
          quantity?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          product_name?: string
          purchase_price?: number
          quantity?: number
          updated_at?: string
        }
        Relationships: []
      }
      warehouse_ledger: {
        Row: {
          amount: number
          attachment_url: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          entry_type: Database["public"]["Enums"]["wh_entry_type"]
          id: string
          is_deleted: boolean
          notes: string | null
          paid_amount: number
          party_id: string | null
          party_name: string
          payment_status: Database["public"]["Enums"]["wh_pay_status"]
          remaining_due: number
          txn_date: string
        }
        Insert: {
          amount?: number
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          entry_type: Database["public"]["Enums"]["wh_entry_type"]
          id?: string
          is_deleted?: boolean
          notes?: string | null
          paid_amount?: number
          party_id?: string | null
          party_name: string
          payment_status?: Database["public"]["Enums"]["wh_pay_status"]
          remaining_due?: number
          txn_date?: string
        }
        Update: {
          amount?: number
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          entry_type?: Database["public"]["Enums"]["wh_entry_type"]
          id?: string
          is_deleted?: boolean
          notes?: string | null
          paid_amount?: number
          party_id?: string | null
          party_name?: string
          payment_status?: Database["public"]["Enums"]["wh_pay_status"]
          remaining_due?: number
          txn_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_ledger_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock_adjustments: {
        Row: {
          created_at: string
          created_by: string | null
          diff_qty: number
          id: string
          new_qty: number
          note: string | null
          old_qty: number
          product_id: string
          product_name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          diff_qty: number
          id?: string
          new_qty: number
          note?: string | null
          old_qty: number
          product_id: string
          product_name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          diff_qty?: number
          id?: string
          new_qty?: number
          note?: string | null
          old_qty?: number
          product_id?: string
          product_name?: string
        }
        Relationships: []
      }
      website_activity_logs: {
        Row: {
          action: string
          amount: number | null
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          meta: Json
          subtitle: string | null
          title: string
        }
        Insert: {
          action: string
          amount?: number | null
          created_at?: string
          created_by?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          meta?: Json
          subtitle?: string | null
          title: string
        }
        Update: {
          action?: string
          amount?: number | null
          created_at?: string
          created_by?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          meta?: Json
          subtitle?: string | null
          title?: string
        }
        Relationships: []
      }
      website_categories: {
        Row: {
          created_at: string
          created_by: string | null
          icon: string | null
          id: string
          is_active: boolean
          name: string
          name_ar: string | null
          name_bn: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name: string
          name_ar?: string | null
          name_bn?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name?: string
          name_ar?: string | null
          name_bn?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      website_customers: {
        Row: {
          address: string | null
          alias: string | null
          created_at: string
          created_by: string | null
          credit_limit: number
          customer_type: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_active: boolean
          is_deleted: boolean
          name: string
          notes: string | null
          opening_due: number
          phone: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          alias?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          customer_type?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_active?: boolean
          is_deleted?: boolean
          name: string
          notes?: string | null
          opening_due?: number
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          alias?: string | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number
          customer_type?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_active?: boolean
          is_deleted?: boolean
          name?: string
          notes?: string | null
          opening_due?: number
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      website_orders: {
        Row: {
          admin_notes: string | null
          created_at: string
          customer_address: string | null
          customer_mobile: string | null
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          is_deleted: boolean
          items: Json
          notes: string | null
          order_number: number
          status: string
          total: number
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string
          customer_address?: string | null
          customer_mobile?: string | null
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_number?: number
          status?: string
          total?: number
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          customer_address?: string | null
          customer_mobile?: string | null
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_number?: number
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: []
      }
      website_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          kind: string
          method: string
          notes: string | null
          sale_id: string | null
          txn_date: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          kind?: string
          method?: string
          notes?: string | null
          sale_id?: string | null
          txn_date?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          kind?: string
          method?: string
          notes?: string | null
          sale_id?: string | null
          txn_date?: string
        }
        Relationships: []
      }
      website_products: {
        Row: {
          barcode: string | null
          category_id: string | null
          category_ids: string[] | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          gallery_image_urls: string[]
          id: string
          image_url: string | null
          is_deleted: boolean
          is_featured: boolean
          is_visible: boolean
          item_code: string | null
          min_stock: number
          name: string
          name_ar: string | null
          name_bn: string | null
          price: number
          purchase_price: number
          show_stock: boolean
          sort_order: number
          stock: number
          tax_rate: number
          updated_at: string
        }
        Insert: {
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[] | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          gallery_image_urls?: string[]
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_featured?: boolean
          is_visible?: boolean
          item_code?: string | null
          min_stock?: number
          name: string
          name_ar?: string | null
          name_bn?: string | null
          price?: number
          purchase_price?: number
          show_stock?: boolean
          sort_order?: number
          stock?: number
          tax_rate?: number
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[] | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          gallery_image_urls?: string[]
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_featured?: boolean
          is_visible?: boolean
          item_code?: string | null
          min_stock?: number
          name?: string
          name_ar?: string | null
          name_bn?: string | null
          price?: number
          purchase_price?: number
          show_stock?: boolean
          sort_order?: number
          stock?: number
          tax_rate?: number
          updated_at?: string
        }
        Relationships: []
      }
      website_purchases: {
        Row: {
          attachment_url: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          invoice_number: number
          is_deleted: boolean
          items: Json
          notes: string | null
          status: string
          subtotal: number
          supplier_mobile: string | null
          supplier_name: string
          tax: number
          total: number
          txn_date: string
          updated_at: string
        }
        Insert: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          status?: string
          subtotal?: number
          supplier_mobile?: string | null
          supplier_name: string
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          status?: string
          subtotal?: number
          supplier_mobile?: string | null
          supplier_name?: string
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      website_sales: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_mobile: string | null
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          discount: number
          due_amount: number
          id: string
          invoice_number: number
          is_deleted: boolean
          items: Json
          notes: string | null
          order_id: string | null
          paid_amount: number
          payment_breakdown: Json
          payment_method: string
          status: string
          subtotal: number
          tax: number
          total: number
          txn_date: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          discount?: number
          due_amount?: number
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_id?: string | null
          paid_amount?: number
          payment_breakdown?: Json
          payment_method?: string
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_mobile?: string | null
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          discount?: number
          due_amount?: number
          id?: string
          invoice_number?: number
          is_deleted?: boolean
          items?: Json
          notes?: string | null
          order_id?: string | null
          paid_amount?: number
          payment_breakdown?: Json
          payment_method?: string
          status?: string
          subtotal?: number
          tax?: number
          total?: number
          txn_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      website_settings: {
        Row: {
          id: number
          settings: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          settings?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          settings?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      wholesale_expense_categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      wholesale_expenses: {
        Row: {
          amount: number
          bank_account: string | null
          category: string
          category_id: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          expense_date: string
          id: string
          is_deleted: boolean
          notes: string | null
          paid_from: string
          payment_method: Database["public"]["Enums"]["pay_method"]
          reference_no: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          bank_account?: string | null
          category: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          expense_date?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          paid_from?: string
          payment_method?: Database["public"]["Enums"]["pay_method"]
          reference_no?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          bank_account?: string | null
          category?: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          expense_date?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          paid_from?: string
          payment_method?: Database["public"]["Enums"]["pay_method"]
          reference_no?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wholesale_expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "wholesale_expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wholesale_expenses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pos_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      wholesale_stock_checks: {
        Row: {
          checked_at: string
          checked_by: string | null
          product_id: string
        }
        Insert: {
          checked_at?: string
          checked_by?: string | null
          product_id: string
        }
        Update: {
          checked_at?: string
          checked_by?: string | null
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wholesale_stock_checks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "shop_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wholesale_stock_checks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "shop_products_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wholesale_stock_checks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "shop_products_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      zatca_egs: {
        Row: {
          branch_name: string
          certificate_expires_at: string | null
          compliance_checks: Json | null
          compliance_csid_at: string | null
          csr_generated_at: string | null
          egs_name: string
          egs_serial: string
          environment: string
          id: number
          industry: string
          invoice_types: string
          last_error: string | null
          last_test_at: string | null
          last_test_ok: boolean | null
          onboarding_status: string
          production_csid_at: string | null
          updated_at: string
        }
        Insert: {
          branch_name?: string
          certificate_expires_at?: string | null
          compliance_checks?: Json | null
          compliance_csid_at?: string | null
          csr_generated_at?: string | null
          egs_name?: string
          egs_serial?: string
          environment?: string
          id?: number
          industry?: string
          invoice_types?: string
          last_error?: string | null
          last_test_at?: string | null
          last_test_ok?: boolean | null
          onboarding_status?: string
          production_csid_at?: string | null
          updated_at?: string
        }
        Update: {
          branch_name?: string
          certificate_expires_at?: string | null
          compliance_checks?: Json | null
          compliance_csid_at?: string | null
          csr_generated_at?: string | null
          egs_name?: string
          egs_serial?: string
          environment?: string
          id?: number
          industry?: string
          invoice_types?: string
          last_error?: string | null
          last_test_at?: string | null
          last_test_ok?: boolean | null
          onboarding_status?: string
          production_csid_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      zatca_egs_secrets: {
        Row: {
          compliance_request_id: string | null
          compliance_secret: string | null
          compliance_token: string | null
          csr_b64: string | null
          id: number
          private_key_hex: string | null
          production_secret: string | null
          production_token: string | null
          public_key_der_b64: string | null
          updated_at: string
        }
        Insert: {
          compliance_request_id?: string | null
          compliance_secret?: string | null
          compliance_token?: string | null
          csr_b64?: string | null
          id?: number
          private_key_hex?: string | null
          production_secret?: string | null
          production_token?: string | null
          public_key_der_b64?: string | null
          updated_at?: string
        }
        Update: {
          compliance_request_id?: string | null
          compliance_secret?: string | null
          compliance_token?: string | null
          csr_b64?: string | null
          id?: number
          private_key_hex?: string | null
          production_secret?: string | null
          production_token?: string | null
          public_key_der_b64?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      zatca_events: {
        Row: {
          created_at: string
          created_by: string | null
          detail: Json | null
          event: string
          id: string
          invoice_id: string | null
          status: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          detail?: Json | null
          event: string
          id?: string
          invoice_id?: string | null
          status?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          detail?: Json | null
          event?: string
          id?: string
          invoice_id?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "zatca_events_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "zatca_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      zatca_invoices: {
        Row: {
          buyer: Json
          created_at: string
          created_by: string | null
          currency: string
          display: Json | null
          doc_type: string
          environment: string | null
          icv: number
          id: string
          invoice_hash: string | null
          invoice_number: string | null
          invoice_type: string
          issued_at: string
          lines: Json
          note_reason: string | null
          note_reason_code: string | null
          original_invoice_id: string | null
          payment_means: string | null
          previous_hash: string | null
          qr_tlv: string | null
          sale_id: string | null
          seller: Json
          signed_xml: string | null
          submitted_at: string | null
          supply_date: string | null
          totals: Json
          uuid: string
          validation: Json | null
          zatca_response: Json | null
          zatca_status: string
        }
        Insert: {
          buyer: Json
          created_at?: string
          created_by?: string | null
          currency?: string
          display?: Json | null
          doc_type?: string
          environment?: string | null
          icv?: number
          id?: string
          invoice_hash?: string | null
          invoice_number?: string | null
          invoice_type: string
          issued_at?: string
          lines: Json
          note_reason?: string | null
          note_reason_code?: string | null
          original_invoice_id?: string | null
          payment_means?: string | null
          previous_hash?: string | null
          qr_tlv?: string | null
          sale_id?: string | null
          seller: Json
          signed_xml?: string | null
          submitted_at?: string | null
          supply_date?: string | null
          totals: Json
          uuid?: string
          validation?: Json | null
          zatca_response?: Json | null
          zatca_status?: string
        }
        Update: {
          buyer?: Json
          created_at?: string
          created_by?: string | null
          currency?: string
          display?: Json | null
          doc_type?: string
          environment?: string | null
          icv?: number
          id?: string
          invoice_hash?: string | null
          invoice_number?: string | null
          invoice_type?: string
          issued_at?: string
          lines?: Json
          note_reason?: string | null
          note_reason_code?: string | null
          original_invoice_id?: string | null
          payment_means?: string | null
          previous_hash?: string | null
          qr_tlv?: string | null
          sale_id?: string | null
          seller?: Json
          signed_xml?: string | null
          submitted_at?: string | null
          supply_date?: string | null
          totals?: Json
          uuid?: string
          validation?: Json | null
          zatca_response?: Json | null
          zatca_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "zatca_invoices_original_invoice_id_fkey"
            columns: ["original_invoice_id"]
            isOneToOne: false
            referencedRelation: "zatca_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zatca_invoices_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "shop_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      zatca_seller_profile: {
        Row: {
          additional_address: string | null
          building_no: string | null
          city: string | null
          country: string
          country_subdivision: string | null
          cr_number: string | null
          district: string | null
          email: string | null
          id: number
          legal_name: string
          legal_name_ar: string
          logo_url: string | null
          phone: string | null
          postal_code: string | null
          street: string | null
          updated_at: string
          updated_by: string | null
          vat_number: string
          website: string | null
        }
        Insert: {
          additional_address?: string | null
          building_no?: string | null
          city?: string | null
          country?: string
          country_subdivision?: string | null
          cr_number?: string | null
          district?: string | null
          email?: string | null
          id?: number
          legal_name?: string
          legal_name_ar?: string
          logo_url?: string | null
          phone?: string | null
          postal_code?: string | null
          street?: string | null
          updated_at?: string
          updated_by?: string | null
          vat_number?: string
          website?: string | null
        }
        Update: {
          additional_address?: string | null
          building_no?: string | null
          city?: string | null
          country?: string
          country_subdivision?: string | null
          cr_number?: string | null
          district?: string | null
          email?: string | null
          id?: number
          legal_name?: string
          legal_name_ar?: string
          logo_url?: string | null
          phone?: string | null
          postal_code?: string | null
          street?: string | null
          updated_at?: string
          updated_by?: string | null
          vat_number?: string
          website?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      sale_returned_qty_v: {
        Row: {
          item_key: string | null
          returned_qty: number | null
          returned_value: number | null
          sale_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_returns_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "shop_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      salesman_personal_stock_view: {
        Row: {
          current_stock: number | null
          product_id: string | null
          salesman_id: string | null
        }
        Relationships: []
      }
      shop_products_public: {
        Row: {
          barcode: string | null
          category_id: string | null
          category_ids: string[] | null
          compare_price: number | null
          created_at: string | null
          description: string | null
          gallery_image_urls: string[] | null
          id: string | null
          image_url: string | null
          is_featured: boolean | null
          is_visible: boolean | null
          item_code: string | null
          location: string | null
          min_stock: number | null
          name: string | null
          name_ar: string | null
          name_bn: string | null
          price: number | null
          search_keywords: string[] | null
          show_stock: boolean | null
          sort_order: number | null
          stock: number | null
          tax_inclusive: boolean | null
          tax_rate: number | null
          updated_at: string | null
          warehouse_item_id: string | null
        }
        Insert: {
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[] | null
          compare_price?: number | null
          created_at?: string | null
          description?: string | null
          gallery_image_urls?: string[] | null
          id?: string | null
          image_url?: string | null
          is_featured?: boolean | null
          is_visible?: boolean | null
          item_code?: string | null
          location?: string | null
          min_stock?: number | null
          name?: string | null
          name_ar?: string | null
          name_bn?: string | null
          price?: number | null
          search_keywords?: string[] | null
          show_stock?: boolean | null
          sort_order?: number | null
          stock?: number | null
          tax_inclusive?: boolean | null
          tax_rate?: number | null
          updated_at?: string | null
          warehouse_item_id?: string | null
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[] | null
          compare_price?: number | null
          created_at?: string | null
          description?: string | null
          gallery_image_urls?: string[] | null
          id?: string | null
          image_url?: string | null
          is_featured?: boolean | null
          is_visible?: boolean | null
          item_code?: string | null
          location?: string | null
          min_stock?: number | null
          name?: string | null
          name_ar?: string | null
          name_bn?: string | null
          price?: number | null
          search_keywords?: string[] | null
          show_stock?: boolean | null
          sort_order?: number | null
          stock?: number | null
          tax_inclusive?: boolean | null
          tax_rate?: number | null
          updated_at?: string | null
          warehouse_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "shop_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_products_warehouse_item_id_fkey"
            columns: ["warehouse_item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_products_safe: {
        Row: {
          is_active: boolean | null
          barcode: string | null
          category_id: string | null
          category_ids: string[] | null
          compare_price: number | null
          created_at: string | null
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          gallery_image_urls: string[] | null
          id: string | null
          image_url: string | null
          is_deleted: boolean | null
          is_featured: boolean | null
          is_visible: boolean | null
          item_code: string | null
          location: string | null
          min_stock: number | null
          name: string | null
          name_ar: string | null
          name_bn: string | null
          price: number | null
          purchase_price: number | null
          search_keywords: string[] | null
          show_stock: boolean | null
          sort_order: number | null
          stock: number | null
          tax_inclusive: boolean | null
          tax_rate: number | null
          updated_at: string | null
          warehouse_item_id: string | null
        }
        Insert: {
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[] | null
          compare_price?: number | null
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          gallery_image_urls?: string[] | null
          id?: string | null
          image_url?: string | null
          is_deleted?: boolean | null
          is_featured?: boolean | null
          is_visible?: boolean | null
          item_code?: string | null
          location?: string | null
          min_stock?: number | null
          name?: string | null
          name_ar?: string | null
          name_bn?: string | null
          price?: number | null
          purchase_price?: never
          search_keywords?: string[] | null
          show_stock?: boolean | null
          sort_order?: number | null
          stock?: number | null
          tax_inclusive?: boolean | null
          tax_rate?: number | null
          updated_at?: string | null
          warehouse_item_id?: string | null
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          category_ids?: string[] | null
          compare_price?: number | null
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          gallery_image_urls?: string[] | null
          id?: string | null
          image_url?: string | null
          is_deleted?: boolean | null
          is_featured?: boolean | null
          is_visible?: boolean | null
          item_code?: string | null
          location?: string | null
          min_stock?: number | null
          name?: string | null
          name_ar?: string | null
          name_bn?: string | null
          price?: number | null
          purchase_price?: never
          search_keywords?: string[] | null
          show_stock?: boolean | null
          sort_order?: number | null
          stock?: number | null
          tax_inclusive?: boolean | null
          tax_rate?: number | null
          updated_at?: string | null
          warehouse_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "shop_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_products_warehouse_item_id_fkey"
            columns: ["warehouse_item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      v_cash_holders: {
        Row: {
          balance: number | null
          display_name: string | null
          total_given: number | null
          total_received: number | null
          total_returned: number | null
          total_spent: number | null
          user_id: string | null
        }
        Relationships: []
      }
      v_cash_reconciliation: {
        Row: {
          cash_in: number | null
          day_date: string | null
          distributed: number | null
          purchases: number | null
          returns: number | null
          shop_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      pc_save_product: {
        Args: { _request: string; _id: string | null; _product: Json; _changes: Json }
        Returns: Database["public"]["Tables"]["price_compare_products"]["Row"]
      }
      accept_stock_transfer: { Args: { _transfer_id: string }; Returns: Json }
      adjust_warehouse_stock: {
        Args: { _new_qty: number; _note?: string; _product_id: string }
        Returns: Json
      }
      approve_stock_count: {
        Args: { _reason_map?: Json; _session_id: string }
        Returns: Json
      }
      archive_all_previous_day: { Args: never; Returns: number }
      archive_salesman_day: {
        Args: { _date: string; _user_id: string }
        Returns: {
          avg_speed_kmh: number
          created_at: string
          end_time: string | null
          first_lat: number | null
          first_lng: number | null
          id: string
          idle_time_ms: number
          is_locked: boolean
          last_lat: number | null
          last_lng: number | null
          locked_at: string | null
          max_speed_kmh: number
          moving_time_ms: number
          route_date: string
          route_points: Json
          start_time: string | null
          total_distance_m: number
          total_pings: number
          total_stops: number
          total_visit_duration_ms: number
          total_visits: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "salesman_daily_routes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      bump_failed_login: { Args: { _identifier: string }; Returns: undefined }
      can_manage_invoice_settings: { Args: { _uid: string }; Returns: boolean }
      can_view_cost: { Args: never; Returns: boolean }
      cancel_public_shop_order: {
        Args: { _customer_mobile: string; _order_id: string }
        Returns: Database["public"]["Enums"]["shop_order_status"]
      }
      cancel_stock_transfer: { Args: { _transfer_id: string }; Returns: Json }
      cf_can_verify: { Args: { _user: string }; Returns: boolean }
      cf_is_locked: {
        Args: { _day: string; _shop_id: string }
        Returns: boolean
      }
      cleanup_entity_history: { Args: { _days: number }; Returns: number }
      cleanup_recycle_bin: { Args: { _days: number }; Returns: number }
      cleanup_salesman_daily_routes: {
        Args: { _days: number; _user_id: string }
        Returns: number
      }
      create_public_shop_order: {
        Args: {
          _customer_address: string
          _customer_mobile: string
          _customer_name: string
          _items: Json
          _notes: string
          _total: number
        }
        Returns: {
          id: string
          order_number: number
        }[]
      }
      delete_entity_history: { Args: { _ids: string[] }; Returns: number }
      end_stock_count_session: { Args: { _session_id: string }; Returns: Json }
      ensure_app_settings: { Args: never; Returns: undefined }
      fifo_add_layer: {
        Args: {
          _owner_id: string
          _owner_type: string
          _product: string
          _qty: number
          _source_ref: string
          _source_type: string
          _unit_cost: number
        }
        Returns: string
      }
      fifo_consume: {
        Args: {
          _allow_negative?: boolean
          _line_key: string
          _owner_id: string
          _owner_type: string
          _product: string
          _qty: number
          _ref_id: string
          _ref_type: string
        }
        Returns: Json
      }
      fifo_restore_return: {
        Args: {
          _name: string
          _product_id: string
          _qty: number
          _ref_id: string
          _ref_type: string
          _sale_id: string
          _sale_table: string
        }
        Returns: undefined
      }
      fifo_reverse_ref: {
        Args: { _ref_id: string; _ref_type: string }
        Returns: undefined
      }
      find_login_email: { Args: { _identifier: string }; Returns: string }
      gs_claim: { Args: { _lease: string }; Returns: Json }
      gs_claim_extra_report: {
        Args: { _lease: string; _user?: string }
        Returns: Json
      }
      gs_claim_shop_report: {
        Args: { _lease: string; _user: string }
        Returns: Json
      }
      gs_claim_stock_inventory: {
        Args: { _lease: string; _user?: string }
        Returns: Json
      }
      gs_claim_wholesale_summary: {
        Args: { _lease: string; _user?: string }
        Returns: Json
      }
      gs_consume_report_ticket: { Args: { _token: string }; Returns: string }
      gs_control: {
        Args: { _action: string; _job?: number; _user: string }
        Returns: undefined
      }
      gs_dispatch_extra_report: { Args: never; Returns: undefined }
      gs_dispatch_shop_report: { Args: never; Returns: undefined }
      gs_dispatch_stock_inventory: { Args: never; Returns: undefined }
      gs_dispatch_wholesale_summary: { Args: never; Returns: undefined }
      gs_finish: {
        Args: {
          _code?: string
          _error: string
          _lease: string
          _next: string
          _ok: boolean
          _reconnect: boolean
          _retry: boolean
          _status?: number
          _user: string
          _worksheet?: string
        }
        Returns: undefined
      }
      gs_purchase_tax_meta: { Args: never; Returns: Json }
      gs_queue_shop_report: { Args: { _user: string }; Returns: undefined }
      gs_extra_snapshot: { Args: { _key: string }; Returns: Json }
      gs_queue_extra_report: { Args: { _key: string; _user: string }; Returns: undefined }
      gs_queue_stock_inventory: { Args: { _user: string }; Returns: undefined }
      gs_queue_wholesale_summary: {
        Args: { _operation?: string; _record?: string; _user: string }
        Returns: undefined
      }
      gs_read_records: {
        Args: { _ids: string[]; _source: string }
        Returns: Json
      }
      gs_seed_next_page: {
        Args: { _lease: string; _user: string }
        Returns: number
      }
      gs_shop_report_snapshot: { Args: never; Returns: Json }
      gs_stock_inventory_snapshot: { Args: never; Returns: Json }
      gs_wholesale_summary_snapshot: { Args: never; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_sales_delivery_role: { Args: { _user: string }; Returns: boolean }
      inspect_module_deletion_scope: {
        Args: { _tables: string[] }
        Returns: Json
      }
      invoice_next_numbers: { Args: never; Returns: Json }
      is_month_closed: { Args: { _d: string }; Returns: boolean }
      is_public_shop_order_backorder: {
        Args: { _items: Json }
        Returns: boolean
      }
      is_soft_deletable_table: {
        Args: { _table_name: string }
        Returns: boolean
      }
      is_valid_public_shop_order: {
        Args: {
          _admin_notes: string
          _customer_address: string
          _customer_mobile: string
          _customer_name: string
          _is_deleted: boolean
          _items: Json
          _notes: string
          _status: Database["public"]["Enums"]["shop_order_status"]
          _total: number
        }
        Returns: boolean
      }
      next_salesman_invoice_number: {
        Args: { _salesman_id: string }
        Returns: string
      }
      next_stock_transfer_no: { Args: never; Returns: string }
      pc_can_access: { Args: { _user: string }; Returns: boolean }
      pm_add_purchase: {
        Args: {
          _amount: number
          _company: string
          _idem: string
          _invoice_number: string
          _invoice_path: string
          _notes: string
          _shop: string
        }
        Returns: string
      }
      pm_add_purchase_for: {
        Args: {
          _amount: number
          _company: string
          _idem: string
          _invoice_number: string
          _invoice_path: string
          _notes: string
          _purchaser: string
          _shop: string
        }
        Returns: string
      }
      pm_add_purchase_v2: {
        Args: {
          _amount: number
          _bank_ref: string
          _company: string
          _date: string
          _idem: string
          _invoice_number: string
          _invoice_path: string
          _notes: string
          _payment: string
          _purchaser: string
          _shop: string
        }
        Returns: string
      }
      pm_admin_confirm_transfer: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      pm_admin_own_fund: {
        Args: {
          _amount: number
          _idem: string
          _reference: string
          _shop: string
          _source: string
        }
        Returns: string
      }
      pm_admin_own_ledger: {
        Args: { _create: boolean; _date: string; _shop: string }
        Returns: string
      }
      pm_admin_own_return: {
        Args: {
          _amount: number
          _date: string
          _destination: string
          _idem: string
          _reference: string
          _shop: string
        }
        Returns: string
      }
      pm_admin_record_return: {
        Args: {
          _amount: number
          _date: string
          _idem: string
          _purchaser: string
          _reason: string
          _shop: string
        }
        Returns: string
      }
      pm_admin_resolve_return: {
        Args: { _action: string; _id: string; _reason: string }
        Returns: string
      }
      pm_all_keys: { Args: never; Returns: string[] }
      pm_audit: {
        Args: {
          _action: string
          _entity: string
          _id: string
          _new: Json
          _old: Json
          _p: string
          _reason: string
          _shop: string
        }
        Returns: undefined
      }
      pm_balance: {
        Args: { _date: string; _purchaser: string; _shop: string }
        Returns: Json
      }
      pm_bulk_verify: {
        Args: { _ids: string[]; _override_reason: string }
        Returns: Json
      }
      pm_can_see_user: {
        Args: { _subject: string; _viewer: string }
        Returns: boolean
      }
      pm_can_verify: {
        Args: { _p: string; _shop: string; _uid: string }
        Returns: boolean
      }
      pm_can_view_ledger: {
        Args: { _p: string; _shop: string; _uid: string }
        Returns: boolean
      }
      pm_can_view_ledger_base: {
        Args: { _p: string; _shop: string; _uid: string }
        Returns: boolean
      }
      pm_cancel_return: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      pm_cancel_transfer: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      pm_cash_own_shops: { Args: never; Returns: string[] }
      pm_check_overdue: {
        Args: { _entity: string; _ledger: string; _p: string; _shop: string }
        Returns: undefined
      }
      pm_close_day: {
        Args: { _ledger: string; _note: string }
        Returns: undefined
      }
      pm_close_request: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      pm_day_counts: { Args: { _date: string; _shop: string }; Returns: Json }
      pm_day_ok: {
        Args: { _key: string; _shop: string; _uid: string }
        Returns: boolean
      }
      pm_day_verification: {
        Args: { _date: string; _shop: string }
        Returns: Json
      }
      pm_edit_purchase: {
        Args: {
          _amount: number
          _company: string
          _id: string
          _invoice_number: string
          _invoice_path: string
          _notes: string
          _reason: string
        }
        Returns: undefined
      }
      pm_edit_purchase_v2: {
        Args: {
          _amount: number
          _bank_ref: string
          _company: string
          _id: string
          _invoice_number: string
          _invoice_path: string
          _notes: string
          _payment: string
          _reason: string
        }
        Returns: undefined
      }
      pm_final_verify_day: {
        Args: { _date: string; _image: string; _shop: string }
        Returns: string
      }
      pm_give_cash: {
        Args: {
          _amount: number
          _idem: string
          _note: string
          _purchaser: string
          _reference: string
          _shop: string
        }
        Returns: string
      }
      pm_has: { Args: { _key: string; _uid: string }; Returns: boolean }
      pm_has_resp: { Args: { _resp: string; _uid: string }; Returns: boolean }
      pm_is_admin: { Args: { _uid: string }; Returns: boolean }
      pm_ledger_close_check: { Args: { _ledger: string }; Returns: Json }
      pm_ledger_has_movements: { Args: { _ledger: string }; Returns: boolean }
      pm_ledger_status: { Args: { _ledger: string }; Returns: Json }
      pm_ledger_totals: { Args: { _ledger: string }; Returns: Json }
      pm_list_shops: {
        Args: never
        Returns: {
          id: string
          name: string
        }[]
      }
      pm_list_users: {
        Args: never
        Returns: {
          email: string
          full_name: string
          id: string
          is_disabled: boolean
          username: string
        }[]
      }
      pm_lock_ledger: {
        Args: { _create: boolean; _date: string; _p: string; _shop: string }
        Returns: string
      }
      pm_my_access: { Args: never; Returns: Json }
      pm_overdue_date: {
        Args: { _date: string; _p: string; _shop: string }
        Returns: string
      }
      pm_purchaser_shop_ok: {
        Args: { _p: string; _shop: string }
        Returns: boolean
      }
      pm_reopen_day: {
        Args: { _ledger: string; _reason: string }
        Returns: undefined
      }
      pm_reopen_day_verification: {
        Args: { _date: string; _reason: string; _shop: string }
        Returns: undefined
      }
      pm_request_cash: {
        Args: {
          _amount: number
          _idem: string
          _manager: string
          _note: string
          _shop: string
        }
        Returns: string
      }
      pm_respond_transfer: {
        Args: { _action: string; _id: string; _reason: string }
        Returns: undefined
      }
      pm_review_return: {
        Args: { _counted: number; _id: string; _note: string }
        Returns: string
      }
      pm_role_shop_ok: {
        Args: { _key: string; _kind: string; _shop: string; _uid: string }
        Returns: boolean
      }
      pm_role_shops: {
        Args: { _key: string; _kind: string; _uid: string }
        Returns: string[]
      }
      pm_self_receive: {
        Args: {
          _amount: number
          _date: string
          _from_user: string
          _idem: string
          _notes: string
          _purchaser: string
          _reference: string
          _shop: string
          _source: string
          _source_note: string
        }
        Returns: string
      }
      pm_set_shop_ledger_mode: {
        Args: { _shared: boolean; _shop: string }
        Returns: string
      }
      pm_set_shop_verifier: {
        Args: { _on: boolean; _shop: string; _user: string }
        Returns: undefined
      }
      pm_shared_ledger_visible: {
        Args: { _ledger: string; _uid: string }
        Returns: boolean
      }
      pm_shared_member: {
        Args: { _shop: string; _uid: string }
        Returns: boolean
      }
      pm_shop_shared: {
        Args: { _date: string; _shop: string }
        Returns: boolean
      }
      pm_shop_verifier: {
        Args: { _shop: string; _uid: string }
        Returns: boolean
      }
      pm_submit_return: {
        Args: {
          _amount: number
          _date: string
          _idem: string
          _manager: string
          _note: string
          _reference: string
          _replaces: string
          _shop: string
        }
        Returns: string
      }
      pm_today: { Args: never; Returns: string }
      pm_typed_create: { Args: { _uid: string }; Returns: boolean }
      pm_user_shop_ok: {
        Args: { _shop: string; _user: string }
        Returns: boolean
      }
      pm_verify_cash: {
        Args: { _approve: boolean; _id: string; _note: string }
        Returns: undefined
      }
      pm_verify_one: {
        Args: {
          _action: string
          _id: string
          _override: boolean
          _reason: string
        }
        Returns: string
      }
      pm_verify_scope: {
        Args: { _shop: string; _uid: string }
        Returns: boolean
      }
      pm_void_purchase: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      pos_allocate_advance: {
        Args: {
          _amount: number
          _note: string
          _payment: string
          _request: string
          _sale: string
        }
        Returns: string
      }
      pos_allocation_authorized: {
        Args: {
          _payment: Database["public"]["Tables"]["pos_payments"]["Row"]
          _sale: Database["public"]["Tables"]["shop_sales"]["Row"]
        }
        Returns: boolean
      }
      pos_customer_balance: {
        Args: { _customer_id: string }
        Returns: {
          current_due: number
          opening: number
          total_paid: number
          total_sales: number
        }[]
      }
      pos_reverse_advance: {
        Args: { _allocation: string; _note: string }
        Returns: undefined
      }
      process_sales_return:
        | {
            Args: {
              _items: Json
              _notes?: string
              _refund_type?: string
              _sale_id: string
            }
            Returns: string
          }
        | {
            Args: {
              _items: Json
              _notes?: string
              _reason?: string
              _refund_type?: string
              _sale_id: string
            }
            Returns: string
          }
      pt_balance: { Args: { _date: string; _shop: string }; Returns: Json }
      pt_bulk_verify: { Args: { _ids: string[] }; Returns: Json }
      pt_close_day: {
        Args: { _ledger: string; _note: string }
        Returns: undefined
      }
      pt_day_counts: { Args: { _date: string; _shop: string }; Returns: Json }
      pt_day_verification: {
        Args: { _date: string; _shop: string }
        Returns: Json
      }
      pt_final_verify_day: {
        Args: { _date: string; _image: string; _shop: string }
        Returns: string
      }
      pt_get_ledger: { Args: { _date: string; _shop: string }; Returns: string }
      pt_is_admin: { Args: never; Returns: boolean }
      pt_list_shops: {
        Args: never
        Returns: {
          id: string
          name: string
        }[]
      }
      pt_payment_bank: {
        Args: { e: Database["public"]["Tables"]["pt_entries"]["Row"] }
        Returns: number
      }
      pt_payment_cash: {
        Args: { e: Database["public"]["Tables"]["pt_entries"]["Row"] }
        Returns: number
      }
      pt_reopen_day: {
        Args: { _ledger: string; _reason: string }
        Returns: undefined
      }
      pt_reopen_day_verification: {
        Args: { _date: string; _reason: string; _shop: string }
        Returns: undefined
      }
      pt_set_default_report_template: {
        Args: { template_id: string }
        Returns: undefined
      }
      pt_verify_one: {
        Args: { _action: string; _id: string; _reason?: string }
        Returns: undefined
      }
      rba_access_of: { Args: { _uid: string }; Returns: Json }
      rba_allows: { Args: { _key: string; _uid: string }; Returns: boolean }
      rba_allows_shop: {
        Args: { _key: string; _shop: string; _uid: string }
        Returns: boolean
      }
      rba_can_manage: { Args: never; Returns: boolean }
      rba_can_read_entry: {
        Args: {
          _created_by: string
          _shop: string
          _type: string
          _uid: string
        }
        Returns: boolean
      }
      rba_can_read_entry2: {
        Args: {
          _cashier: string
          _created_by: string
          _shop: string
          _type: string
          _uid: string
        }
        Returns: boolean
      }
      rba_controlled: { Args: { _uid: string }; Returns: boolean }
      rba_entry_ok: {
        Args: {
          _cashier: string
          _created_by: string
          _section: string
          _shop: string
          _uid: string
          _verb: string
        }
        Returns: boolean
      }
      rba_entry_section: { Args: { _t: string }; Returns: string }
      rba_has: { Args: { _key: string; _uid: string }; Returns: boolean }
      rba_has_any_shop_perm: { Args: { _uid: string }; Returns: boolean }
      rba_has_scoped: {
        Args: { _cashier: string; _key: string; _shop: string; _uid: string }
        Returns: boolean
      }
      rba_read_ok: {
        Args: { _created_by: string; _prefix: string }
        Returns: boolean
      }
      rba_shop_ok: { Args: { _shop: string; _uid: string }; Returns: boolean }
      rba_ur_cashier_ok: {
        Args: { _cashier: string; _ur: string }
        Returns: boolean
      }
      rba_ur_shop_ok: {
        Args: { _all: boolean; _shop: string; _ur: string }
        Returns: boolean
      }
      rba_vault_key: { Args: { _cap: string }; Returns: string }
      reapply_stock_count: { Args: { _session_id: string }; Returns: Json }
      refresh_stock_count_progress: {
        Args: { _session_id: string }
        Returns: undefined
      }
      reject_stock_transfer: {
        Args: { _reason: string; _transfer_id: string }
        Returns: Json
      }
      reset_failed_login: { Args: never; Returns: undefined }
      reset_stock_count_session: {
        Args: { _session_id: string }
        Returns: number
      }
      restore_record: {
        Args: { _record_id: string; _table_name: string }
        Returns: undefined
      }
      sd_can: { Args: { _key: string }; Returns: boolean }
      sd_is_restricted: { Args: { _u: string }; Returns: boolean }
      sd_perm: { Args: { _key: string }; Returns: Json }
      selected_attachment_matches: {
        Args: { _bucket: string; _name: string; _url: string }
        Returns: boolean
      }
      selected_attachment_parent_read: {
        Args: { _name: string }
        Returns: boolean
      }
      selected_module_read: {
        Args: { _keys: string[]; _page: string }
        Returns: boolean
      }
      send_stock_transfer: { Args: { _transfer_id: string }; Returns: Json }
      set_erp_user_password: {
        Args: { _password: string; _user_id: string }
        Returns: undefined
      }
      shop_ad_track: {
        Args: { _ad_id: string; _kind: string }
        Returns: undefined
      }
      soft_delete_record: {
        Args: { _record_id: string; _table_name: string }
        Returns: undefined
      }
      start_stock_count_session: {
        Args: { _session_id: string }
        Returns: number
      }
      stock_count_items_page: {
        Args: {
          _filter?: string
          _limit?: number
          _offset?: number
          _search?: string
          _session_id: string
        }
        Returns: {
          barcode: string
          category: string
          counted_at: string
          counted_by: string
          frozen_qty: number
          id: string
          name: string
          physical_qty: number
          product_id: string
          purchase_price: number
          session_id: string
          total_count: number
        }[]
      }
      stock_count_summary: {
        Args: { _session_id: string }
        Returns: {
          counted: number
          curr_total_qty: number
          curr_total_value: number
          diff_count: number
          diff_value: number
          extra_products: number
          extra_qty: number
          extra_value: number
          missing_products: number
          missing_qty: number
          missing_value: number
          nodiff_products: number
          prev_total_qty: number
          prev_total_value: number
          total: number
        }[]
      }
      trace_cash: {
        Args: { _handover_id: string }
        Returns: {
          amount: number
          day_date: string
          from_user: string
          id: string
          level: number
          parent_handover_id: string
          status: Database["public"]["Enums"]["cash_handover_status"]
          to_user: string
        }[]
      }
      update_public_shop_order: {
        Args: {
          _customer_mobile: string
          _items: Json
          _notes: string
          _order_id: string
          _total: number
        }
        Returns: undefined
      }
      user_can_access_shop: {
        Args: { _shop_id: string; _user: string }
        Returns: boolean
      }
      user_has_any_shop: { Args: { _uid: string }; Returns: boolean }
      vault_add_version: {
        Args: {
          _cost: number
          _create_txn: boolean
          _doc: string
          _expiry: string
          _file_name: string
          _file_path: string
          _issue: string
          _kind: string
          _label: string
          _mime: string
          _notes: string
          _txn_method: string
        }
        Returns: string
      }
      vault_can: { Args: { _cap: string }; Returns: boolean }
      vault_doc_visible: { Args: { _doc: string }; Returns: boolean }
      vault_is_admin: { Args: never; Returns: boolean }
      vault_log_event: {
        Args: { _action: string; _doc: string; _info?: Json }
        Returns: undefined
      }
      vault_rba_doc_ok: {
        Args: {
          _created_by: string
          _key: string
          _ownable?: boolean
          _shop: string
        }
        Returns: boolean
      }
      vault_row_visible: {
        Args: {
          _created_by: string
          _roles: string[]
          _sensitive: boolean
          _users: string[]
        }
        Returns: boolean
      }
      verify_erp_login: {
        Args: { _identifier: string; _password: string }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      wh_customer_due: {
        Args: { _customer: string; _exclude_expense?: string }
        Returns: number
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "manager"
        | "staff"
        | "viewer"
        | "accountant"
        | "purchaser"
        | "verifier"
        | "super_admin"
        | "cashier"
        | "deliveryman"
        | "sales_delivery"
        | "salesman"
      cash_handover_status:
        | "pending"
        | "accepted"
        | "rejected"
        | "returned"
        | "closed"
      cf_verify_status: "pending" | "verified" | "rejected"
      employee_entry_type: "given" | "received"
      overview_entry_type: "income" | "cost"
      party_type: "customer" | "supplier" | "mixed"
      pay_method: "cash" | "bank" | "card" | "other"
      shop_notification_type: "offer" | "stock" | "new_product" | "important"
      shop_order_status:
        | "pending"
        | "confirmed"
        | "preparing"
        | "delivered"
        | "cancelled"
        | "backorder"
      shop_type: "full_erp" | "simple_cash"
      txn_type:
        | "cash_in"
        | "cash_out"
        | "bank_withdraw"
        | "purchase"
        | "expense"
        | "supervisor_payment"
        | "adjustment"
      wh_entry_type:
        | "warehouse_sale"
        | "warehouse_purchase"
        | "payment_received"
        | "supplier_payment"
        | "adjustment"
      wh_pay_status: "cash" | "credit" | "partial"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "manager",
        "staff",
        "viewer",
        "accountant",
        "purchaser",
        "verifier",
        "super_admin",
        "cashier",
        "deliveryman",
        "sales_delivery",
        "salesman",
      ],
      cash_handover_status: [
        "pending",
        "accepted",
        "rejected",
        "returned",
        "closed",
      ],
      cf_verify_status: ["pending", "verified", "rejected"],
      employee_entry_type: ["given", "received"],
      overview_entry_type: ["income", "cost"],
      party_type: ["customer", "supplier", "mixed"],
      pay_method: ["cash", "bank", "card", "other"],
      shop_notification_type: ["offer", "stock", "new_product", "important"],
      shop_order_status: [
        "pending",
        "confirmed",
        "preparing",
        "delivered",
        "cancelled",
        "backorder",
      ],
      shop_type: ["full_erp", "simple_cash"],
      txn_type: [
        "cash_in",
        "cash_out",
        "bank_withdraw",
        "purchase",
        "expense",
        "supervisor_payment",
        "adjustment",
      ],
      wh_entry_type: [
        "warehouse_sale",
        "warehouse_purchase",
        "payment_received",
        "supplier_payment",
        "adjustment",
      ],
      wh_pay_status: ["cash", "credit", "partial"],
    },
  },
} as const
