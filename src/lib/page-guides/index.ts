import type { PageGuide } from "./types";
import { EMPLOYEE_GUIDES } from "./employees";

const ALL: PageGuide[] = [...EMPLOYEE_GUIDES];

/** Page Feature Guides keyed by route id (without "/_app"). */
export const PAGE_GUIDES: Record<string, PageGuide> = Object.fromEntries(ALL.map(g => [g.route, g]));
