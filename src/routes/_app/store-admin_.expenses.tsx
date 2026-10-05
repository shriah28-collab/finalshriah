import { createFileRoute } from "@tanstack/react-router";
import { WholesaleExpensesView } from "@/components/wholesale-expenses-view";

export const Route = createFileRoute("/_app/store-admin_/expenses")({
  head: () => ({
    meta: [
      { title: "Wholesale Expenses" },
      { name: "description", content: "Record and review Wholesale operating expenses such as fuel, delivery and transport." },
      { property: "og:title", content: "Wholesale Expenses" },
      { property: "og:description", content: "Record and review Wholesale operating expenses." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <WholesaleExpensesView />,
});
