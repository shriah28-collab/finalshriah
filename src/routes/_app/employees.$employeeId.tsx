import { createFileRoute } from "@tanstack/react-router";
import { EmployeeProfile } from "@/components/employee-profile";
const validTabs = ["overview", "transactions", "wallet", "access", "documents", "activity"];
export const Route = createFileRoute("/_app/employees/$employeeId")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({ tab: typeof search.tab === "string" && validTabs.includes(search.tab) ? search.tab : undefined }),
  head: () => ({ meta: [
    { title: "Employee Profile — Shriah ERP" }, { name: "description", content: "Employee profile, transactions, wallet, documents and account access." },
    { property: "og:title", content: "Employee Profile — Shriah ERP" }, { property: "og:description", content: "Review employee information, financial activity and assigned access." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: EmployeeDetail,
});
function EmployeeDetail() {
  const { employeeId } = Route.useParams();
  const { tab } = Route.useSearch();
  return <EmployeeProfile key={`${employeeId}-${tab ?? "overview"}`} employeeId={employeeId} initialTab={tab} />;
}
