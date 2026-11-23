import { createFileRoute, redirect } from "@tanstack/react-router";

// Old address kept so bookmarks and links keep working. The wallet now lives at /my-expenses.
export const Route = createFileRoute("/_app/employees/expenses")({
  beforeLoad: () => { throw redirect({ to: "/my-expenses", replace: true }); },
});
