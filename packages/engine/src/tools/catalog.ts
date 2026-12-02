/**
 * Product-first tool catalog (2 Dec 2026, unit B). A CLOSED list of the platform's own tools, built from `VIDYSEA_RECIPES` (navigate.ts).
 * The guest judge may name up to two ids; the engine renders fixed lines from this table (never model text). No link is invented: every
 * entry reads its label, purpose, auth and link from an existing recipe (see tests/tool-catalog.test.ts).
 */
import type { Source } from "@vc/schemas";
import { PATHLYNKS_PREPROD, VIDYSEA_PREPROD, VIDYSEA_RECIPES, recipeLink } from "./navigate.js";

export const CATALOG_INTENTS = ["find", "compare", "apply", "fund", "test-prep", "visa", "career", "stream"] as const;
export type CatalogIntent = (typeof CATALOG_INTENTS)[number];
export type CatalogPlatform = "vidysea" | "pathlynks";

export interface CatalogTool {
  readonly id: string;
  readonly label: string;
  readonly purpose: string;
  readonly auth: "guest" | "signed-in";
  /** The existing recipe path (with its `?section=` where the recipe has one). */
  readonly link: string;
  readonly intents: readonly CatalogIntent[];
  /** Id of the usual next tool. */
  readonly next?: string;
  readonly platform: CatalogPlatform;
  /** The `VIDYSEA_RECIPES` id this entry reads its label, purpose and link from. */
  readonly recipe: string;
}

// [catalog id, recipe id, platform, intents, next]. Label, purpose, auth and link come from the recipe, so nothing here can drift or invent a page.
const SPEC: readonly (readonly [string, string, CatalogPlatform, readonly CatalogIntent[], string?])[] = [
  ["ai_finder", "ai_finder", "vidysea", ["find"], "university_finder"],
  ["university_finder", "university_finder", "vidysea", ["find"], "college_compare"],
  ["college_compare", "college_compare", "vidysea", ["compare"], "course_compare"],
  ["course_compare", "course_compare", "vidysea", ["compare"], "applications"],
  ["mbbs_abroad", "mbbs_abroad", "vidysea", ["find"]],
  ["neet_predictor", "neet_predictor", "vidysea", ["find"], "mbbs_abroad"],
  ["shortlist", "shortlist", "vidysea", ["find", "apply"], "applications"],
  ["journey_map", "journey_map", "vidysea", ["apply"], "applications"],
  ["applications", "applications", "vidysea", ["apply"], "documents"],
  ["documents", "documents", "vidysea", ["apply"], "visa"],
  ["profile_strength", "profile_strength", "vidysea", ["apply"], "documents"],
  ["scholarships", "scholarships", "vidysea", ["fund"], "scholarship_finder"],
  ["scholarship_finder", "scholarship_finder", "vidysea", ["fund"], "loan_estimator"],
  ["cost_calculator", "cost_calculator", "vidysea", ["fund"], "loan_estimator"],
  ["loan_estimator", "loan_estimator", "vidysea", ["fund"]],
  ["test_requirements", "test_requirements", "vidysea", ["test-prep"], "applications"],
  ["visa", "visa", "vidysea", ["visa"]],
  ["visa_readiness", "visa_readiness", "vidysea", ["visa"], "visa"],
  ["vidysea_career_library", "career_library", "vidysea", ["career"], "vidysea_discover"],
  ["vidysea_discover", "discover", "vidysea", ["career"], "vidysea_career_library"],
  ["career_library", "career_library", "pathlynks", ["career"], "discover"],
  ["discover", "discover", "pathlynks", ["career", "stream"], "my_matches"],
  ["my_matches", "my_matches", "pathlynks", ["career", "stream"], "subject_selection"],
  ["subject_selection", "subject_selection", "pathlynks", ["stream"], "my_roadmap"],
  ["my_roadmap", "my_roadmap", "pathlynks", ["career"]],
];

function build(): readonly CatalogTool[] {
  const out: CatalogTool[] = [];
  for (const [id, recipeId, platform, intents, next] of SPEC) {
    const r = VIDYSEA_RECIPES.find((x) => x.id === recipeId);
    const link = r ? recipeLink(r) : undefined;
    if (!r || link === undefined) continue; // a recipe that is gone or unsafe takes its catalog entry with it
    out.push(Object.freeze({
      id, label: r.label, purpose: r.purpose, auth: r.auth === "public" ? "guest" : "signed-in", link,
      intents: Object.freeze([...intents]) as readonly CatalogIntent[], ...(next ? { next } : {}), platform, recipe: recipeId,
    }) as CatalogTool);
  }
  return Object.freeze(out);
}

export const TOOL_CATALOG: readonly CatalogTool[] = build();
const BY_ID: ReadonlyMap<string, CatalogTool> = new Map(TOOL_CATALOG.map((t) => [t.id, t]));

/** Only a known id resolves; anything else (including "__proto__" or a number) is undefined. */
export function catalogTool(id: unknown): CatalogTool | undefined {
  return typeof id === "string" ? BY_ID.get(id) : undefined;
}

/** The platform a partner key stands for; any other partner has no catalog. */
export function platformOfPartner(partner: string | undefined): CatalogPlatform | undefined {
  return partner === "vidysea-dev" ? "vidysea" : partner === "pathlynks-preprod" ? "pathlynks" : undefined;
}

/**
 * Strict parse of the judge's `tools` field: an array of strings, each a known id, de-duplicated, order kept. Anything that is not an array is
 * `undefined` (no tool verdict, so the old promo fallback applies); unknown ids and non-strings are dropped.
 */
export function parseJudgeTools(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids: string[] = [];
  for (const x of raw.slice(0, 20)) {
    const t = catalogTool(x);
    if (t && !ids.includes(t.id)) ids.push(t.id);
  }
  return ids;
}

/** The judge's ids narrowed to the current site, at most two. */
export function toolsForSite(ids: readonly string[], partner: string | undefined): CatalogTool[] {
  const platform = platformOfPartner(partner);
  if (!platform) return [];
  const out: CatalogTool[] = [];
  for (const id of ids) {
    const t = catalogTool(id);
    if (t && t.platform === platform && !out.includes(t)) out.push(t);
    if (out.length === 2) break;
  }
  return out;
}

/** No-model route: the closed intent an existing classifier tool name stands for (signed-in turns have no judge). */
const CLASSIFIER_INTENT: Readonly<Record<string, CatalogIntent>> = Object.freeze({
  vidysea_applications: "apply", vidysea_journey_maps: "apply", vidysea_shortlisted_programmes: "find",
  vidysea_visa: "visa", vidysea_saved_scholarships: "fund", vidysea_favourites: "find", pathlynks_quest_progress: "career",
});
export function toolsForClassifierTool(tool: string | undefined, partner: string | undefined): CatalogTool[] {
  const intent = tool ? CLASSIFIER_INTENT[tool] : undefined;
  const platform = platformOfPartner(partner);
  if (!intent || !platform) return [];
  return TOOL_CATALOG.filter((t) => t.platform === platform && t.intents.includes(intent)).slice(0, 2);
}

export function toolUrl(t: CatalogTool): string {
  return (t.platform === "vidysea" ? VIDYSEA_PREPROD : PATHLYNKS_PREPROD) + t.link;
}
export function toolSource(t: CatalogTool): Source {
  return { id: `catalog-${t.id}`, kind: "web", title: t.label, url: toolUrl(t) };
}

type Lang = "en" | "hi-Latn" | "hi";
const HEAD: Readonly<Record<CatalogPlatform, Readonly<Record<Lang, string>>>> = Object.freeze({
  vidysea: Object.freeze({ en: "You can also use these on Vidysea:", "hi-Latn": "Aap Vidysea par ye tools bhi use kar sakte hain:", hi: "आप Vidysea पर ये टूल भी इस्तेमाल कर सकते हैं:" }),
  pathlynks: Object.freeze({ en: "You can also use these on PathLynks:", "hi-Latn": "Aap PathLynks par ye tools bhi use kar sakte hain:", hi: "आप PathLynks पर ये टूल भी इस्तेमाल कर सकते हैं:" }),
});
/** Fixed lines from the catalog: a lead in the reply language, then "label: purpose url" per tool. Never model text. */
export function renderToolLines(tools: readonly CatalogTool[], lang: Lang): string | undefined {
  if (tools.length === 0) return undefined;
  const head = HEAD[tools[0]!.platform][lang];
  return [head, ...tools.map((t) => `${t.label}: ${t.purpose} ${toolUrl(t)}`)].join("\n");
}
