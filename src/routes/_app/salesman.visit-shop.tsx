import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/salesman/visit-shop")({
  component: VisitShopLayout,
});

function VisitShopLayout() {
  return <Outlet />;
}