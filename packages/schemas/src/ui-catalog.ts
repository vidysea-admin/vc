/**
 * Unit C1 (plan 2 Dec, Umesh: "naa button aa rha hai, naa koi google library ui"): cards and buttons in the chat, sent as Google's A2UI
 * messages. Protocol v0.9 (v0.9.1 is the current stable release; v1.0 is a release candidate, checked 3 Dec 2026 against
 * a2ui-project/a2ui docs). Ordinary cards use Card, Column, Row, Text and Button. The signed switch surface has one CheckBox.
 *
 * The server builds these messages from tool results (never the model). A button can only raise one of a closed list of events:
 * - `vc_open` {url}: open an https page (the widget opens it in the same tab on the host's own site, else a new tab);
 * - `vc_ask` {text}: send a follow-up question as if the student typed it;
 * - `vc_switch` {destination}: offer an explicitly confirmed handoff to a known destination.
 * Anything else fails validation and is dropped.
 */
import { z } from "zod";

export const A2UI_VERSION = "v0.9" as const;
export const A2UI_BASIC_CATALOG_V09 = "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json" as const;
export const UI_MAX_COMPONENTS = 48;

const Id = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);
const ShortText = z.string().min(1).max(300);
const HttpsUrl = z.string().max(2048).regex(/^https:\/\/[^\s<>"'\\]+$/);

const CardComponent = z.object({ id: Id, component: z.literal("Card"), child: Id }).strict();
const ColumnComponent = z.object({ id: Id, component: z.literal("Column"), children: z.array(Id).min(1).max(12) }).strict();
const RowComponent = z.object({ id: Id, component: z.literal("Row"), children: z.array(Id).min(1).max(6) }).strict();
const TextComponent = z.object({ id: Id, component: z.literal("Text"), text: ShortText, variant: z.enum(["h5", "body", "caption"]).optional() }).strict();
const OpenEvent = z.object({ name: z.literal("vc_open"), context: z.object({ url: HttpsUrl }).strict() }).strict();
const AskEvent = z.object({ name: z.literal("vc_ask"), context: z.object({ text: z.string().min(1).max(200).regex(/\S/) }).strict() }).strict();
const ButtonComponent = z.object({
  id: Id, component: z.literal("Button"), child: Id, variant: z.literal("primary").optional(),
  action: z.object({ event: z.discriminatedUnion("name", [OpenEvent, AskEvent]) }).strict(),
}).strict();

export const UiComponentSchema = z.discriminatedUnion("component", [CardComponent, ColumnComponent, RowComponent, TextComponent, ButtonComponent]);
export type UiComponent = z.infer<typeof UiComponentSchema>;

const CreateSurface = z.object({
  version: z.literal(A2UI_VERSION),
  createSurface: z.object({ surfaceId: Id, catalogId: z.literal(A2UI_BASIC_CATALOG_V09) }).strict(),
}).strict();
const UpdateComponents = z.object({
  version: z.literal(A2UI_VERSION),
  updateComponents: z.object({ surfaceId: Id, components: z.array(UiComponentSchema).min(1).max(UI_MAX_COMPONENTS) }).strict(),
}).strict();

/**
 * One surface: exactly a createSurface then an updateComponents for the same surface id. Every child reference points at a component in the
 * list, ids are unique, there is one `root`, and nothing is unreachable from it (so no hidden button rides along).
 */
export const BasicUiSurfaceSchema = z.tuple([CreateSurface, UpdateComponents]).superRefine((msgs, ctx) => {
  const [create, update] = msgs;
  if (create.createSurface.surfaceId === "vc_switch") ctx.addIssue({ code: z.ZodIssueCode.custom, message: "reserved switch surface" });
  if (create.createSurface.surfaceId !== update.updateComponents.surfaceId) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "surface id mismatch" });
  const byId = new Map<string, UiComponent>();
  for (const c of update.updateComponents.components) {
    if (byId.has(c.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `duplicate id ${c.id}` });
    byId.set(c.id, c);
  }
  if (!byId.has("root")) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "no root" }); return; }
  const seen = new Set<string>();
  const walk = (id: string, depth: number): void => {
    const c = byId.get(id);
    if (!c) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: `unknown child ${id}` }); return; }
    if (seen.has(id) || depth > 8) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: `cycle or reuse at ${id}` }); return; }
    seen.add(id);
    const kids = c.component === "Card" || c.component === "Button" ? [c.child] : c.component === "Column" || c.component === "Row" ? c.children : [];
    if (c.component === "Button" && byId.get(c.child)?.component !== "Text") ctx.addIssue({ code: z.ZodIssueCode.custom, message: `button ${id} label must be Text` });
    for (const k of kids) walk(k, depth + 1);
  };
  walk("root", 0);
  if (seen.size !== byId.size) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "unreachable component" });
});
// T-055.9. A handoff has one fixed layout. A destination is a public tool
// identifier. The native portal owns the session and its redirect.
export const SwitchDestinationSchema = z.enum([
  "vy_shortlist", "vy_journey", "vy_applications", "vy_scholarships", "vy_search", "vy_dashboard",
  "pl_assessments", "pl_activities", "pl_subjects", "pl_matches", "pl_dashboard",
]);
export type SwitchDestination = z.infer<typeof SwitchDestinationSchema>;

const SwitchCopy = (limit: number) => z.string().min(1).max(limit).regex(/\S/).refine(
  value => !/[<>\\\p{C}\u2028\u2029]|\/\/|[\p{L}\p{N}]\.[\p{L}\p{N}]|[a-z][a-z\d+.-]*:\S/iu.test(value),
  "expected plain switch text",
);
const SwitchEvent = z.object({
  name: z.literal("vc_switch"),
  context: z.object({ destination: SwitchDestinationSchema }).strict(),
}).strict();
const SwitchComponents = z.tuple([
  z.object({ id: z.literal("root"), component: z.literal("Card"), child: z.literal("actions") }).strict(),
  z.object({ id: z.literal("actions"), component: z.literal("Column"), children: z.tuple([z.literal("ack"), z.literal("go")]) }).strict(),
  z.object({ id: z.literal("ack"), component: z.literal("CheckBox"), label: SwitchCopy(140), value: z.literal(false) }).strict(),
  z.object({
    id: z.literal("go"), component: z.literal("Button"), child: z.literal("caption"), variant: z.literal("primary"),
    action: z.object({ event: SwitchEvent }).strict(),
  }).strict(),
  z.object({ id: z.literal("caption"), component: z.literal("Text"), text: SwitchCopy(60) }).strict(),
]);
export const SwitchCardSurfaceSchema = z.tuple([
  z.object({
    version: z.literal(A2UI_VERSION),
    createSurface: z.object({ surfaceId: z.literal("vc_switch"), catalogId: z.literal(A2UI_BASIC_CATALOG_V09) }).strict(),
  }).strict(),
  z.object({
    version: z.literal(A2UI_VERSION),
    updateComponents: z.object({ surfaceId: z.literal("vc_switch"), components: SwitchComponents }).strict(),
  }).strict(),
]);
export const UiSurfaceSchema = z.union([BasicUiSurfaceSchema, SwitchCardSurfaceSchema]);
export type UiSurface = z.infer<typeof UiSurfaceSchema>;
