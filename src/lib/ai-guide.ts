// What Ask AI understands, page by page. Shown in AI Center; each example is tap-to-try.
export type GuideSection = { page: string; to: string; examples: string[] };

export const AI_GUIDE: GuideSection[] = [
  { page: "Shop", to: "/shop", examples: ["Today Azzouz Total Sale", "Yesterday Nujum Expense", "Last Month Azzouz Purchase", "Today Azzouz Delivery", "Azzouz 1000", "Today Imran Expense 100 SAR Note Fuel", "Compare this month vs last month"] },
  { page: "Amount search (all pages)", to: "/summary", examples: ["7000", "1500", "Azzouz 5000"] },
  { page: "Wholesale", to: "/store-admin", examples: ["Total Stock", "Pepsi stock", "Wholesale expense this month", "Wholesale sale today", "Khaled Dua statement"] },
  { page: "Daily Report", to: "/daily-report", examples: ["Today Azzouz Report", "Yesterday Nujum Report"] },
  { page: "Purchase Tax Management", to: "/purchase-tax", examples: ["Supplier VAT this month", "Purchase tax invoices this month", "Supplier outstanding due"] },
  { page: "Company Vault", to: "/company-vault", examples: ["Ruqsa", "Documents expiring", "baladiya"] },
  { page: "Price Compare", to: "/price-compare", examples: ["lowest price Pepsi", "Almarai milk price"] },
  { page: "Employees", to: "/employees", examples: ["Employee salary", "Saiful mobile"] },
  { page: "Open any page", to: "/settings", examples: ["Settings Backup", "settings", "Open Daily Closing", "Company Vault", "Purchase Tax Management"] },
  { page: "AI memory", to: "/ai-center", examples: ["remember: Jashim means Imran", "what do you remember", "forget all"] },
];
