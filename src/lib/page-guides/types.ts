/** Page Feature Guide registry types. Entries may reference a FEATURE_HINTS id so tooltip and guide share one source. */
export type GuideDetails = {
  steps?: string[];
  how?: string;
  data?: string;
  conditions?: string;
  special?: string;
  warnings?: string;
  result?: string;
};
export type GuideEntry = GuideDetails & {
  name: string;
  /** Short plain-English description. Optional when `hint` supplies it. */
  text?: string;
  /** Verified navigation path, e.g. "Employees → Employee card → ⋮ → Edit Employee". */
  path?: string;
  /** Who can use it, in plain words. */
  perm?: string;
  /** Reuse a FEATURE_HINTS entry as the description source. */
  hint?: string;
  /** Extra search words. */
  keywords?: string;
};
export type GuideSection = { title: string; entries: GuideEntry[] };
export type PageGuide = {
  /** Route id without the "/_app" prefix, e.g. "/employees/$employeeId". */
  route: string;
  title: string;
  overview: string;
  sections: GuideSection[];
};
