/**
 * 9 Dec (VY-S-030, Vidysea signed-in, page /student/u/profile/favourites): "How many universities have I saved?" went to the library search and
 * came back "I don't have a sourced answer for this yet". A count ask about the student's own saved universities now reaches the favourites list
 * the site sends in the signed profile, and the reply leads with the count. With no list sent, the reply names the Favourites page with a link;
 * it never invents a number.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent } from "../src/student/classify.js";
import { dataPageLang, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const DEV = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
type Fact = { key: string; value: string; source: string };
function deps(extra: Record<string, unknown> = {}): StudentGraphDeps {
  return { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100, ...extra } as unknown as StudentGraphDeps;
}
function ask(text: string, facts: Fact[], extra: Record<string, unknown> = {}) {
  return runStudentTurn(deps(extra), { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
}
const FAVS: Fact = { key: "favourites", source: "vidysea", value: "university (item: Example University, at: Example University); programme (item: MSc Data Science, at: Synthetic Institute); university (item: Sample College)" };

const COUNT_ASKS = [
  "How many universities have I saved?", "how many universities did i save", "how many universities have i saved so far", "How many colleges have I saved on Vidysea?",
  "how many universities do i have in my favourites",
  "how many universities I have saved", "how many universities have I saved in total", "how many unis have i saved", "how many universities are in my favourites",
  "pls tell how many universities I saved", "please tell me how many universities I have saved", "how many favourites do I have", "number of universities I saved",
  "mere favourites kitne hain", "meri favourites me kitni universities hai",
  "मैंने कितने विश्वविद्यालय सेव किए हैं?", "कितने कॉलेज सेव किए हैं", "कितनी यूनिवर्सिटी सेव की हैं please",
  "kitni universities save ki hain maine", "maine kitni universities save ki hai", "मैंने कितनी यूनिवर्सिटी सेव की हैं?", "कितनी यूनिवर्सिटी सेव की हैं मैंने",
];

test("VY-S-030: own saved-university count asks reach the favourites list", () => {
  for (const q of COUNT_ASKS) assert.equal(classifyIntent(q), "vidysea_favourites", q);
});

test("VY-S-030: general count questions about universities stay with the library", () => {
  for (const q of ["how many universities are there in Germany", "how many universities should I apply to", "how many universities accept IELTS 6",
    "kitni universities Germany me hain", "जर्मनी में कितनी यूनिवर्सिटी हैं?", "how many universities did Harvard save from closing", "how many universities are in Germany"]) {
    assert.notEqual(classifyIntent(q), "vidysea_favourites", q);
  }
});

test("VY-S-030: the reply leads with the count from the site's own list, then the rows and the page link", async () => {
  for (const [text, head] of [["How many universities have I saved?", "You have 3 favourites saved on Vidysea, 2 of them universities."],
    ["kitni universities save ki hain maine", "Vidysea par aapke 3 favourites saved hain, jinmein 2 universities hain."],
    ["मैंने कितनी यूनिवर्सिटी सेव की हैं?", "Vidysea पर आपके 3 पसंदीदा सेव हैं, जिनमें 2 यूनिवर्सिटी हैं।"]] as const) {
    const out = await ask(text, [FAVS]);
    const m = out.response.message;
    assert.ok(m.startsWith(`${head}\n`), `${text}: ${m}`);
    assert.match(m, /Example University/, m);
    assert.match(m, /Sample College/, m);
    assert.ok(out.response.sources.some((s) => /favourites/.test(s.url ?? "")), `the favourites page is linked: ${JSON.stringify(out.response.sources)}`);
  }
});

test("VY-S-030: a list the site cut is counted as 'at least', never as an exact number", async () => {
  const out = await ask("How many universities have I saved?", [{ ...FAVS, value: `${FAVS.value}; +4 more` }]);
  assert.ok(out.response.message.startsWith("You have 7 favourites saved on Vidysea.\n"), out.response.message);
  const cut = await ask("How many universities have I saved?", [{ ...FAVS, value: `${FAVS.value}; more not shown` }]);
  assert.ok(cut.response.message.startsWith("You have at least 3 favourites saved on Vidysea.\n"), cut.response.message);
});

test("VY-S-030: with no list from the site, the reply names the Favourites page with a link and gives no number", async () => {
  for (const facts of [[], [{ ...FAVS, source: "student-confirmed" }]]) {
    const out = await ask("How many universities have I saved?", facts, { navCatalogue: async () => ({ routes: [{ path: "/student/journey-details", file: "x" }] }) });
    const m = out.response.message;
    assert.doesNotMatch(m, /\b\d+\s+(?:favourites|universities)\b/i, m);
    assert.doesNotMatch(m, /sourced answer/i, m);
    assert.ok(/favourites/i.test(m) || out.response.sources.some((s) => /favourites/.test(s.url ?? "")), m);
  }
});

test("VY-S-030: a plain list ask keeps the list with no count line", async () => {
  const out = await ask("show my favourite universities", [FAVS]);
  assert.ok(out.response.message.startsWith("Your favourites on Vidysea:\n"), out.response.message);
});

test("VY-S-030: with a database reader the count comes from the rows read; a cut read says 'at least'", async () => {
  const rows = [{ item_type: "university", item_name: "Example University" }, { item_type: "university", item_name: "Sample College" }];
  const reader = (truncated: boolean) => ({ vidysea: { getStudentProfile: async () => ({ ok: true, rows: [] }), getShortlistedProgrammes: async () => ({ ok: true, rows: [] }), getFavourites: async () => ({ ok: true, rows, truncated }) } });
  const full = await ask("How many universities have I saved?", [], reader(false));
  assert.ok(full.response.message.startsWith("You have 2 favourites saved on Vidysea, 2 of them universities.\n"), full.response.message);
  const cut = await ask("How many universities have I saved?", [], reader(true));
  assert.ok(cut.response.message.startsWith("You have at least 2 favourites saved on Vidysea.\n"), cut.response.message);
});

const READER = (rows: unknown[], truncated = false) => ({ vidysea: { getStudentProfile: async () => ({ ok: true, rows: [] }), getShortlistedProgrammes: async () => ({ ok: true, rows: [] }), getFavourites: async () => ({ ok: true, rows, truncated }) } });

test("VY-S-030 review: a count ask that does not name universities keeps the plain favourites wording", async () => {
  const out = await ask("how many favourites do I have", [FAVS]);
  assert.ok(out.response.message.startsWith("You have 3 favourites saved on Vidysea.\n"), out.response.message);
});

test("VY-S-030 review: more than 10 rows from the reader are all counted; the list shows 10 and the rest as 'more'", async () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ item_type: i < 9 ? "university" : "programme", item_name: `Example Place ${i + 1}` }));
  const out = await ask("How many universities have I saved?", [], READER(rows));
  const m = out.response.message;
  assert.ok(m.startsWith("You have 12 favourites saved on Vidysea, 9 of them universities.\n"), m);
  assert.match(m, /\.\.\.and 2 more\./, m);
  assert.doesNotMatch(m, /Example Place 11\b/, m);
});

test("VY-S-030 review: more than 10 rows in the site's list give the full count and no university split (the extra rows' types are unknown)", async () => {
  const value = Array.from({ length: 12 }, (_, i) => `university (item: Example Place ${i + 1})`).join("; ");
  const out = await ask("How many universities have I saved?", [{ ...FAVS, value }]);
  assert.ok(out.response.message.startsWith("You have 12 favourites saved on Vidysea.\n"), out.response.message);
});

test("VY-S-030 review: a reader row with no name is not shown, so the count is 'at least' the rows shown and has no split", async () => {
  const out = await ask("How many universities have I saved?", [], READER([{ item_type: "university", item_name: "Example University" }, { item_type: "university" }, { item_type: "university", item_name: "Sample College" }]));
  assert.ok(out.response.message.startsWith("You have at least 2 favourites saved on Vidysea.\n"), out.response.message);
});

test("VY-S-030 review: the reader's list title is in the student's language", async () => {
  const rows = [{ item_type: "university", item_name: "Example University" }];
  const hi = await ask("मैंने कितनी यूनिवर्सिटी सेव की हैं?", [], READER(rows));
  assert.ok(hi.response.message.startsWith("Vidysea पर आपके 1 पसंदीदा सेव हैं, जिनमें 1 यूनिवर्सिटी हैं।\nVidysea पर आपके पसंदीदा:\n"), hi.response.message);
  const hl = await ask("kitni universities save ki hain maine", [], READER(rows));
  assert.ok(hl.response.message.startsWith("Vidysea par aapke 1 favourites saved hain, jinmein 1 universities hain.\nVidysea par aapke favourites:\n"), hl.response.message);
});

test("VY-S-030 review: the US state Maine does not turn an English reply into Hinglish", () => {
  assert.equal(dataPageLang("show my applications for Maine"), "en");
  assert.equal(dataPageLang("kitni universities save ki hain"), "hi-Latn");
});

test("VY-S-030 review: a guest or a PathLynks student never gets a Vidysea favourites count", async () => {
  const guest = await runStudentTurn(deps(), { mode: "anonymous", text: "How many universities have I saved?", publicPartner: "vidysea-dev" } as never);
  assert.doesNotMatch(guest.response.message, /\b\d+ favourites\b|favourites saved on Vidysea/, guest.response.message);
  const pl = await runStudentTurn(deps(), { mode: "authenticated", auth: { ...DEV, tenantId: "pathlynks-preprod" }, threadId: "th-p", turnId: "tu-p", text: "How many universities have I saved?", memory: { messages: [], facts: [FAVS], revision: "r1" } } as never);
  assert.doesNotMatch(pl.response.message, /\b3 favourites\b|Example University/, pl.response.message);
});

test("VY-S-030 review: the new count patterns stay fast on long hostile input", () => {
  for (const q of ["how many universities " + "i ".repeat(20000) + "!", "how many " + "unis ".repeat(20000), "mere favourites " + "me ".repeat(20000) + "kitne", "tell ".repeat(20000)]) {
    const t = performance.now();
    classifyIntent(q);
    assert.ok(performance.now() - t < 500, `slow on ${q.slice(0, 30)}`);
  }
});

test("VY-S-030 review 2: the university split is shown only when every row's type is a known one", async () => {
  const q = "How many universities have I saved?";
  const untyped = await ask(q, [], READER([{ item_type: "university", item_name: "Example University" }, { item_name: "Sample College" }]));
  assert.ok(untyped.response.message.startsWith("You have 2 favourites saved on Vidysea.\n"), untyped.response.message);
  const odd = await ask(q, [], READER([{ item_type: "university", item_name: "Example University" }, { item_type: "institute", item_name: "Synthetic Institute" }]));
  assert.ok(odd.response.message.startsWith("You have 2 favourites saved on Vidysea.\n"), odd.response.message);
  const factUntyped = await ask(q, [{ ...FAVS, value: "university (item: Example University); Sample College (at: Example City)" }]);
  assert.ok(factUntyped.response.message.startsWith("You have 2 favourites saved on Vidysea.\n"), factUntyped.response.message);
  const typed = await ask(q, [], READER([{ item_type: "University", item_name: "Example University" }, { item_type: "programme", item_name: "MSc Data Science" }]));
  assert.ok(typed.response.message.startsWith("You have 2 favourites saved on Vidysea, 1 of them universities.\n"), typed.response.message);
});

// 28 Dec (admin report): the engine says "the portal record was read" itself, only where a read succeeded, also for an empty list, never from a display flag.
test("28 Dec recordRead: set when the reader answered (also an empty list), absent when it failed or only the signed profile was used", async () => {
  const some = await ask("show my favourite universities", [], READER([{ item_type: "university", item_name: "Example University" }]));
  assert.equal((some as { recordRead?: true }).recordRead, true);
  const empty = await ask("show my favourite universities", [], READER([]));
  assert.equal((empty as { recordRead?: true }).recordRead, true);
  const failed = await ask("show my favourite universities", [], { vidysea: { getStudentProfile: async () => ({ ok: true, rows: [] }), getShortlistedProgrammes: async () => ({ ok: true, rows: [] }), getFavourites: async () => ({ ok: false }) } });
  assert.equal((failed as { recordRead?: true }).recordRead, undefined);
  const shortlistEmpty = await ask("show my shortlisted programmes", [], READER([]));
  assert.equal((shortlistEmpty as { recordRead?: true }).recordRead, true);
  const fromProfile = await ask("show my favourite universities", [FAVS]);
  assert.equal((fromProfile as { recordRead?: true }).recordRead, undefined);
});
