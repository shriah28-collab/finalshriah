// What Ask AI understands, page by page. Shown in AI Center; each example is tap-to-try.
export type GuideSection = { page: string; to: string; examples: string[] };

export const AI_GUIDE: GuideSection[] = [
  { page: "Shop", to: "/shop", examples: ["Today Azzouz Total Sale", "Today Azzouz Cash Sale", "Yesterday Nujum Expense", "Last Month Azzouz Purchase", "This week Azzouz Withdraw", "Azzouz plus minus today", "Imran cash sale today", "How much did Azzouz sell today", "Today Azzouz Delivery", "Azzouz 1000", "Today Imran Expense 100 SAR Note Fuel", "Compare Azzouz vs Nujum", "Compare this month vs last month", "Azzouz sale on 20 may"] },
  { page: "Shop in Bengali / Arabic", to: "/shop", examples: ["আজ azzouz এর বিক্রি কত", "গতকাল nujum খরচ", "আজকের ডেলিভারি", "مبيعات عزوز اليوم", "مصروفات نجوم أمس", "توصيل اليوم"] },
  { page: "Amount search (all pages)", to: "/summary", examples: ["7000", "1500", "Azzouz 5000"] },
  { page: "Wholesale", to: "/store-admin", examples: ["Total Stock", "Pepsi stock", "Out of stock", "Wholesale sale this month", "Wholesale expense this month", "Khaled Dua statement", "Who owes me", "Total receivable", "Best selling products this month", "Supplier payment this month", "Warehouse purchase", "Wholesale Returns"] },
  { page: "Wholesale in Bengali / Arabic", to: "/store-admin", examples: ["আজকের হোলসেল বিক্রি", "হোলসেল খরচ এই মাস", "স্টক আছে পেপসি", "কার কাছে বাকি আছে", "مبيعات الجملة اليوم", "ديون العملاء", "المخزون"] },
  { page: "Daily Report", to: "/daily-report", examples: ["Today Azzouz Report", "Yesterday Nujum Report"] },
  { page: "Purchase Tax Management", to: "/purchase-tax", examples: ["Supplier VAT this month", "Purchase tax invoices this month", "Supplier outstanding due", "Al Noor Trading vat", "total vat", "ভ্যাট রিপোর্ট", "ضريبة الشراء"] },
  { page: "Company Vault", to: "/company-vault", examples: ["Ruqsa", "Documents expiring", "baladiya"] },
  { page: "Price Compare", to: "/price-compare", examples: ["lowest price Pepsi", "Almarai milk price", "cheapest supplier", "Pepsi dam koto", "পেপসি এর দাম কত", "سعر بيبسي"] },
  { page: "Employees", to: "/employees", examples: ["Employee salary", "Saiful mobile"] },
  { page: "Open any page", to: "/settings", examples: ["Settings Backup", "settings", "Open Daily Closing", "Company Vault", "Purchase Tax Management"] },
  { page: "Shop name alone", to: "/ai-insights", examples: ["Azzouz", "Nujum"] },
  { page: "Compare, rank & explain", to: "/reports", examples: ["Which shop has highest sale this month", "Shop wise expense last month", "Azzouz or Nujum who sold more", "Why is sale low this month", "Why Azzouz expense high", "Why cash short today"] },
  { page: "VAT & overdue", to: "/purchase-tax", examples: ["VAT by month", "Monthly VAT this year", "Overdue invoices", "Overdue invoices over 60 days"] },
  { page: "Two questions at once", to: "/ai-insights", examples: ["Today Azzouz sale and Nujum expense", "Stock of Pepsi and price of Pepsi", "Azzouz statement and Nujum statement"] },
  { page: "Fix a wrong answer", to: "/ai-insights", examples: ["Tap Wrong answer? under any answer", "Teach tab: today sale = Today Azzouz Total Sale"] },
  { page: "Sales Return", to: "/sales-return", examples: ["Sales return this month", "How many returns", "Return amount today"] },
  { page: "Website orders", to: "/store-admin", examples: ["Pending orders", "Today orders", "How many orders this month"] },
  { page: "Employees list", to: "/employees", examples: ["How many employees", "Employees list"] },
  { page: "Company Transactions", to: "/company-transactions", examples: ["Company transactions this month", "Company balance"] },
  { page: "Activity", to: "/activity", examples: ["Recent changes", "Who edited today", "Activity today"] },
  { page: "Price history", to: "/price-compare", examples: ["Pepsi price history", "Pepsi price last 3 months", "which supplier raised prices", "prices that went down", "price changes this month", "পেপসির দামের ইতিহাস"] },
  { page: "AI memory", to: "/ai-insights", examples: ["remember: Jashim means Imran", "what do you remember", "forget all"] },
];
