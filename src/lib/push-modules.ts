// Entry types that can send a push notification (labels match the DB function push_module_label).
export const PUSH_MODULES = [
  { label: 'Shop Entry', bn: 'শপ এন্ট্রি' },
  { label: 'Shop Delivery', bn: 'শপ ডেলিভারি' },
  { label: 'Purchase Tax', bn: 'পারচেজ ট্যাক্স' },
  { label: 'Daily Closing', bn: 'ডেইলি ক্লোজিং' },
  { label: 'Employee', bn: 'এমপ্লয়ি এন্ট্রি' },
  { label: 'My Wallet', bn: 'মাই ওয়ালেট' },
  { label: 'Company Transaction', bn: 'কোম্পানি ট্রানজেকশন' },
  { label: 'Wholesale Invoice', bn: 'হোলসেল ইনভয়েস' },
  { label: 'Customer Payment', bn: 'কাস্টমার পেমেন্ট' },
  { label: 'Sales Return', bn: 'সেলস রিটার্ন' },
  { label: 'Wholesale Expense', bn: 'হোলসেল খরচ' },
  { label: 'Website Order', bn: 'ওয়েবসাইট অর্ডার' },
  { label: 'Wholesale Purchase', bn: 'হোলসেল পারচেজ' },
] as const;
export const PUSH_ACTIONS = [
  { key: 'Created', bn: 'নতুন' },
  { key: 'Edited', bn: 'এডিট' },
  { key: 'Deleted', bn: 'ডিলিট' },
  { key: 'Restored', bn: 'ফেরত' },
] as const;
export type PushRules = Record<string, Record<string, boolean>>;
// Same default the database uses: only new entries notify until Settings say otherwise.
export const pushRuleOn = (rules: PushRules, module: string, action: string): boolean => rules[module]?.[action] ?? action === 'Created';
