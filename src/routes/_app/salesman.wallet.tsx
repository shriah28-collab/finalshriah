import { createFileRoute } from "@tanstack/react-router";
import { MyWalletPage } from "./my-expenses";

export const Route = createFileRoute("/_app/salesman/wallet")({
  head: () => ({
    meta: [{ title: "My Wallet — Salesman" }],
  }),
  component: MyWalletPage,
});
