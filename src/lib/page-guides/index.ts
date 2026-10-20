import type { GuideEntry, PageGuide } from "./types";
import { EMPLOYEE_GUIDES } from "./employees";
import { WHOLESALE_GUIDES } from "./wholesale";
import { FINANCE_GUIDES } from "./finance";
import { ADMIN_GUIDES } from "./admin";
import { GUIDE_DETAILS } from "./details";
import { PURCHASER_GUIDES } from "./purchaser";

const ALL: PageGuide[] = [...EMPLOYEE_GUIDES, ...WHOLESALE_GUIDES, ...FINANCE_GUIDES, ...ADMIN_GUIDES, ...PURCHASER_GUIDES].map(g => ({
  ...g,
  sections: g.sections.map(s => ({ ...s, entries: s.entries.map(e => ({ ...GUIDE_DETAILS[`${g.route}|${e.name}`], ...e })) })),
}));

/** Page Feature Guides keyed by route id (without "/_app"). */
export const PAGE_GUIDES: Record<string, PageGuide> = Object.fromEntries(ALL.map(g => [g.route, g]));

/** Look up a guide entry for a tooltip: "route|Entry name". */
export function findGuideEntry(ref: string): { entry: GuideEntry; path?: string } | undefined {
  const [route, name] = ref.split("|");
  const e = PAGE_GUIDES[route]?.sections.flatMap(s => s.entries).find(x => x.name === name);
  return e ? { entry: e } : undefined;
}
