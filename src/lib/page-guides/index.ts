import type { PageGuide } from "./types";
import { EMPLOYEE_GUIDES } from "./employees";
import { WHOLESALE_GUIDES } from "./wholesale";
import { FINANCE_GUIDES } from "./finance";
import { ADMIN_GUIDES } from "./admin";

const ALL: PageGuide[] = [...EMPLOYEE_GUIDES, ...WHOLESALE_GUIDES, ...FINANCE_GUIDES, ...ADMIN_GUIDES];

/** Page Feature Guides keyed by route id (without "/_app"). */
export const PAGE_GUIDES: Record<string, PageGuide> = Object.fromEntries(ALL.map(g => [g.route, g]));
