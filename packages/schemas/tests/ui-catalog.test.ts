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

// ---- Unit C1 (13 Dec): the VC catalog: ToolCard, Chips, StepList, ConfirmCard ----
import { A2UI_VC_CATALOG_V1 } from "../src/index.js";
const IDH = "0123456789abcdef01234567";
function vcSurface(comps: Comp[]): unknown[] {
  return [
    { version: "v0.9", createSurface: { surfaceId: "vc_cards", catalogId: A2UI_VC_CATALOG_V1 } },
    { version: "v0.9", updateComponents: { surfaceId: "vc_cards", components: [{ id: "root", component: "Column", children: comps.map((c) => c.id) }, ...comps] } },
  ];
}
const vcOk = (): Comp[] => [
  { id: "t0", component: "ToolCard", label: "University Search", purpose: "Find programmes.", open: { href: "https://dev-new.vidysea.com/search" } },
  { id: "ch", component: "Chips", items: [{ label: "Costs", ask: "How much will it cost?" }, { label: "Scholarships", ask: "Which scholarships can I get?" }] },
  { id: "st", component: "StepList", steps: ["Pick a country", "Shortlist three programmes"] },
  { id: "cf", component: "ConfirmCard", title: "Shortlist this programme?", fields: [{ label: "Programme", value: "MSc Data Science" }], tickBox: "Yes, add it", button: { label: "Shortlist", action: { type: "act", id: "shortlist.add", inputs: { programme_id: IDH, university_id: IDH, programme_name: "MSc Data Science", university_name: "Example University" } } } },
];
test("C1 VC catalog: the four components parse, also inside both turn responses", () => {
  assert.ok(UiSurfaceSchema.safeParse(vcSurface(vcOk())).success);
  assert.ok(TurnResponseSchema.safeParse({ turnId: "t1", state: "ok", message: "m", claims: [], sources: [], profileFactsUsed: [], ui: vcSurface(vcOk()) }).success);
  assert.ok(AnonymousTurnResponseSchema.safeParse({ state: "ok", message: "m", claims: [], sources: [], ui: vcSurface(vcOk()) }).success);
  const open = vcOk(); (open[3] as any).button.action = { type: "open", href: "https://dev-new.vidysea.com/shortlist" };
  assert.ok(UiSurfaceSchema.safeParse(vcSurface(open)).success);
  const ask = vcOk(); (ask[3] as any).button.action = { type: "ask", text: "Compare them" };
  assert.ok(UiSurfaceSchema.safeParse(vcSurface(ask)).success);
});
test("C1 VC catalog: unknown types, extra fields, unknown actions and bad values are rejected", () => {
  const edit = (fn: (c: Comp[]) => void): unknown[] => { const c = JSON.parse(JSON.stringify(vcOk())) as Comp[]; fn(c); return vcSurface(c); };
  const bad: Record<string, unknown> = {
    "unknown component": edit((c) => { c.push({ id: "z", component: "Carousel", items: [] }); }),
    "toolcard extra field": edit((c) => { (c[0] as any).onClick = "x"; }),
    "toolcard http": edit((c) => { (c[0] as any).open.href = "http://dev-new.vidysea.com/"; }),
    "toolcard javascript": edit((c) => { (c[0] as any).open.href = "javascript:alert(1)"; }),
    "chips four": edit((c) => { (c[1] as any).items = [1, 2, 3, 4].map((n) => ({ label: "l" + n, ask: "q" + n })); }),
    "chips none": edit((c) => { (c[1] as any).items = []; }),
    "chips extra key": edit((c) => { (c[1] as any).items[0].url = "https://x.example/"; }),
    "steplist extra": edit((c) => { (c[2] as any).title = "x"; }),
    "steplist empty": edit((c) => { (c[2] as any).steps = []; }),
    "confirm unknown act id": edit((c) => { (c[3] as any).button.action.id = "shortlist.remove"; }),
    "confirm extra input": edit((c) => { (c[3] as any).button.action.inputs.token = "abc"; }),
    "confirm missing input": edit((c) => { delete (c[3] as any).button.action.inputs.university_id; }),
    "confirm non-hex id": edit((c) => { (c[3] as any).button.action.inputs.programme_id = "../../x"; }),
    "confirm unknown action type": edit((c) => { (c[3] as any).button.action = { type: "post", href: "https://x.example/" }; }),
    "confirm extra button key": edit((c) => { (c[3] as any).button.method = "POST"; }),
    "vc component under the basic catalog": (() => { const s = vcSurface(vcOk()) as any[]; s[0].createSurface.catalogId = A2UI_BASIC_CATALOG_V09; return s; })(),
    "unreachable toolcard": (() => { const s = vcSurface(vcOk()) as any[]; s[1].updateComponents.components[0].children.pop(); return s; })(),
  };
  for (const [name, ui] of Object.entries(bad)) assert.equal(UiSurfaceSchema.safeParse(ui).success, false, name);
});

// ---- Unit C1 review follow-ups (13 Dec) ----
test("C1 VC catalog: an act needs its tick box; links go only to the platform's own hosts; blank or control-character text is rejected", () => {
  const edit = (fn: (c: Comp[]) => void): unknown[] => { const c = JSON.parse(JSON.stringify(vcOk())) as Comp[]; fn(c); return vcSurface(c); };
  const bad: Record<string, unknown> = {
    "act without a tick box": edit((c) => { delete (c[3] as any).tickBox; }),
    "userinfo href": edit((c) => { (c[0] as any).open.href = "https://dev-new.vidysea.com@evil.example/search"; }),
    "lookalike host": edit((c) => { (c[0] as any).open.href = "https://dev-new.vidysea.com.evil.example/search"; }),
    "other host": edit((c) => { (c[0] as any).open.href = "https://evil.example/search"; }),
    "port": edit((c) => { (c[0] as any).open.href = "https://dev-new.vidysea.com:8443/search"; }),
    "confirm open to another host": edit((c) => { (c[3] as any).button.action = { type: "open", href: "https://evil.example/" }; }),
    "blank name": edit((c) => { (c[3] as any).button.action.inputs.programme_name = "   "; }),
    "control char in name": edit((c) => { (c[3] as any).button.action.inputs.university_name = "Uni\u0007versity"; }),
    "newline in chip ask": edit((c) => { (c[1] as any).items[0].ask = "line one\nline two"; }),
    "blank label": edit((c) => { (c[0] as any).label = "   "; }),
  };
  for (const [name, ui] of Object.entries(bad)) assert.equal(UiSurfaceSchema.safeParse(ui).success, false, name);
  for (const host of ["www.vidysea.com", "preprodpathlynks.vidysea.com", "pathlynks.vidysea.com"]) {
    const c = JSON.parse(JSON.stringify(vcOk())) as Comp[]; (c[0] as any).open.href = `https://${host}/x`;
    assert.ok(UiSurfaceSchema.safeParse(vcSurface(c)).success, host);
  }
});

test("C1 review: invisible and direction-control characters are refused, and a label of only those is blank", () => {
  const edit = (fn: (c: Comp[]) => void) => { const c = JSON.parse(JSON.stringify(vcOk())) as Comp[]; fn(c); return vcSurface(c); };
  const bad: Record<string, unknown[]> = {
    "right-to-left override in label": edit((c) => { (c[0] as any).label = "Open \u202Ereversed"; }),
    "zero-width-only label": edit((c) => { (c[0] as any).label = "\u200b\u200b"; }),
    "zero-width plus space label": edit((c) => { (c[0] as any).purpose = " \u200b \ufeff "; }),
    "C1 control in chip": edit((c) => { (c[1] as any).items[0].label = "a\u0085b"; }),
    "isolate in name": edit((c) => { (c[3] as any).button.action.inputs.programme_name = "Prog\u2066ramme"; }),
    "BOM in chip ask": edit((c) => { (c[1] as any).items[0].ask = "\ufeffhello"; }),
  };
  for (const [name, ui] of Object.entries(bad)) assert.equal(UiSurfaceSchema.safeParse(ui).success, false, name);
  assert.ok(UiSurfaceSchema.safeParse(vcSurface(vcOk())).success, "plain text still passes");
});

test("C1 review 2: Hindi with ZWJ/ZWNJ passes; ZWJ-only, soft hyphen, word joiner and Arabic letter mark are refused", () => {
  const edit = (fn: (c: Comp[]) => void) => { const c = JSON.parse(JSON.stringify(vcOk())) as Comp[]; fn(c); return vcSurface(c); };
  assert.ok(UiSurfaceSchema.safeParse(edit((c) => { (c[0] as any).label = "\u0915\u094d\u200d\u0937"; (c[0] as any).purpose = "\u0936\u094d\u0930\u0940\u200c\u0932\u0902\u0915\u093e"; })).success, "ZWJ/ZWNJ Hindi");
  const bad: Record<string, unknown[]> = {
    "ZWJ-only label": edit((c) => { (c[0] as any).label = "\u200d\u200c"; }),
    "soft hyphen": edit((c) => { (c[0] as any).label = "Op\u00aden"; }),
    "word joiner": edit((c) => { (c[0] as any).purpose = "a\u2060b"; }),
    "Arabic letter mark": edit((c) => { (c[0] as any).purpose = "a\u061cb"; }),
  };
  for (const [name, ui] of Object.entries(bad)) assert.equal(UiSurfaceSchema.safeParse(ui).success, false, name);
});

test("C1 review: the widget's UI_HOSTS equal the schema's UI_LINK_HOSTS", async () => {
  const { readFileSync } = await import("node:fs");
  const { UI_LINK_HOSTS } = await import("../src/index.js");
  const src = readFileSync(new URL("../../../apps/widget/src/vc-widget.js", import.meta.url), "utf8");
  const m = /var UI_HOSTS = (\[[^\]]*\]);/.exec(src);
  assert.ok(m, "UI_HOSTS found in the widget");
  assert.deepEqual(JSON.parse(m![1]), [...UI_LINK_HOSTS]);
});

test("adding a university on PathLynks is an act with one name and a tick box", () => {
  const card = (action: unknown, tickBox?: string): boolean => UiSurfaceSchema.safeParse(vcSurface([
    { id: "cf", component: "ConfirmCard", title: "Add this university?", fields: [{ label: "University", value: "Example University" }],
      ...(tickBox ? { tickBox } : {}), button: { label: "Add", action } },
  ])).success;
  const add = { type: "act", id: "pl.university.add", inputs: { university_name: "Example University" } };
  assert.equal(card(add, "I know my roadmap is built again"), true);
  assert.equal(card(add), false);
  for (const bad of [
    { ...add, inputs: { university_name: "Example University", programme_id: IDH } }, { ...add, inputs: {} }, { ...add, id: "shortlist.add" },
    { ...add, id: "pl.university.remove" }, { ...add, inputs: { university_name: "x".repeat(121) } },
  ]) assert.equal(card(bad, "Yes"), false, JSON.stringify(bad).slice(0, 80));
});
