/** Unit C1 (3 Dec): the closed A2UI v0.9 surface VC may send. Anything outside it fails, so no hidden or free-form action can ride along. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { A2UI_BASIC_CATALOG_V09, TurnResponseSchema, AnonymousTurnResponseSchema, UiSurfaceSchema } from "../src/index.js";

type Comp = Record<string, unknown> & { id: string };
function surface(extra: Comp[] = []): unknown[] {
  const comps: Comp[] = [
    { id: "root", component: "Column", children: ["card0"] },
    { id: "card0", component: "Card", child: "col0" },
    { id: "col0", component: "Column", children: ["title0", "open0"] },
    { id: "title0", component: "Text", text: "University Search", variant: "h5" },
    { id: "open0", component: "Button", child: "label0", variant: "primary", action: { event: { name: "vc_open", context: { url: "https://dev-new.vidysea.com/search" } } } },
    { id: "label0", component: "Text", text: "Open" },
    ...extra,
  ];
  return [
    { version: "v0.9", createSurface: { surfaceId: "vc_tools", catalogId: A2UI_BASIC_CATALOG_V09 } },
    { version: "v0.9", updateComponents: { surfaceId: "vc_tools", components: comps } },
  ];
}
function mut(fn: (comps: Comp[], s: any[]) => void): unknown[] {
  const s = JSON.parse(JSON.stringify(surface()));
  fn(s[1].updateComponents.components, s);
  return s;
}
const find = (c: Comp[], id: string) => c.find((x) => x.id === id) as any;

test("C1: a tool card surface parses, also inside both turn responses", () => {
  assert.ok(UiSurfaceSchema.safeParse(surface()).success);
  assert.ok(TurnResponseSchema.safeParse({ turnId: "t1", state: "ok", message: "m", claims: [], sources: [], profileFactsUsed: [], ui: surface() }).success);
  assert.ok(AnonymousTurnResponseSchema.safeParse({ state: "ok", message: "m", claims: [], sources: [], ui: surface() }).success);
  const ask = mut((c) => { find(c, "open0").action = { event: { name: "vc_ask", context: { text: "Which exam for Canada?" } } }; });
  assert.ok(UiSurfaceSchema.safeParse(ask).success);
});

test("C1: anything outside the closed shape is rejected", () => {
  const bad: Record<string, unknown> = {
    "unknown event": mut((c) => { find(c, "open0").action.event = { name: "shortlist_add", context: { url: "https://x.example/" } }; }),
    "http url": mut((c) => { find(c, "open0").action.event.context.url = "http://dev-new.vidysea.com/"; }),
    "javascript url": mut((c) => { find(c, "open0").action.event.context.url = "javascript:alert(1)"; }),
    "extra context key": mut((c) => { find(c, "open0").action.event.context.method = "POST"; }),
    "unknown component": mut((c) => { find(c, "col0").children.push("img"); c.push({ id: "img", component: "Image", url: "https://x.example/a.png" }); }),
    "unreachable hidden button": mut((c) => { c.push({ id: "hid", component: "Button", child: "label0", action: { event: { name: "vc_ask", context: { text: "hi" } } } }); }),
    "unknown child": mut((c) => { find(c, "col0").children.push("ghost"); }),
    "duplicate id": mut((c) => { c.push({ id: "title0", component: "Text", text: "again" }); }),
    "reused child": mut((c) => { find(c, "col0").children.push("title0"); }),
    "button label not Text": mut((c) => { find(c, "open0").child = "col0"; }),
    "extra component key": mut((c) => { find(c, "title0").onClick = "x"; }),
    "no root": mut((c) => { find(c, "root").id = "top"; }),
    "surface id mismatch": mut((_c, s) => { s[1].updateComponents.surfaceId = "other"; }),
    "other catalog": mut((_c, s) => { s[0].createSurface.catalogId = "https://evil.example/catalog.json"; }),
    "other version": mut((_c, s) => { s[0].version = "v1.0"; }),
    "too many": mut((c) => { for (let i = 0; i < 48; i += 1) c.push({ id: "x" + i, component: "Text", text: "t" }); }),
    "blank ask text": mut((c) => { find(c, "open0").action = { event: { name: "vc_ask", context: { text: "   " } } }; }),
    "three messages": [...surface(), surface()[0]],
  };
  for (const [name, ui] of Object.entries(bad)) assert.equal(UiSurfaceSchema.safeParse(ui).success, false, name);
});
