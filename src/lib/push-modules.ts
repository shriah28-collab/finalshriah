// Entry types that can send a push notification (labels match the DB function push_module_label).
type PushModule = { label: string; bn: string; only?: readonly string[] };
export const PUSH_MODULES: readonly PushModule[] = [
  { label: 'Shop Entry', bn: 'শপ এন্ট্রি' },
  { label: 'Shop Delivery', bn: 'শপ ডেলিভারি' },
  { label: 'Review Needed', bn: 'রিভিউ দরকার', only: ['Created'] },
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
  // Smart alerts: one kind of message each, OFF until selected.
  { label: 'Old Entry Change', bn: 'পুরনো এন্ট্রি বদল', only: ['Created'] },
  { label: 'Closing Pending', bn: 'ক্লোজিং বাকি', only: ['Created'] },
  { label: 'Document Expiry', bn: 'ডকুমেন্ট মেয়াদ', only: ['Created'] },
  { label: 'Daily Summary', bn: 'রাতের সারাংশ', only: ['Created'] },
  { label: 'No Entry', bn: 'এন্ট্রি নেই', only: ['Created'] },
  { label: 'Sheet Sync Failed', bn: 'শিট সিঙ্ক ফেইল', only: ['Created'] },
  { label: 'New Device', bn: 'নতুন ডিভাইস', only: ['Created'] },
];
export const PUSH_ACTIONS = [
  { key: 'Created', bn: 'নতুন' },
  { key: 'Edited', bn: 'এডিট' },
  { key: 'Deleted', bn: 'ডিলিট' },
  { key: 'Restored', bn: 'ফেরত' },
] as const;
export type PushRules = Record<string, Record<string, boolean>>;
// Same default the database uses: only new entries notify until Settings say otherwise.
export const pushRuleOn = (rules: PushRules, module: string, action: string): boolean => rules[module]?.[action] ?? (action === 'Created' && (module === 'Review Needed' || !PUSH_MODULES.find(m => m.label === module)?.only));
