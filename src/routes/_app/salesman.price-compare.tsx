import { createFileRoute } from "@tanstack/react-router";
import { PriceComparePage } from "./price-compare";

export const Route = createFileRoute("/_app/salesman/price-compare")({
  head: () => ({
    meta: [{ title: "Price Compare — Salesman" }],
  }),
  component: PriceComparePage,
});
