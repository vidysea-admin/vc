// 30 Dec 2026 (w21, price): a Vidysea guest who ASKS the price gets the Packages page beside the chat, and the reply states the site's public package prices with their tax words (Umesh, 30 Dec). Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { pathlynksSiteHelp, priceAskOpensPage, vidyseaFreeFollowUp, vidyseaSiteHelp } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Decide = Record<string, unknown> | "off" | "fails";
type Opt = { decide?: Decide; judgeFailsFor?: string; judgeSiteHelpFor?: string; judgeMask?: (q: string) => string; screen?: "critical"; modelFails?: boolean; calls?: { n: number }; site?: string; signed?: boolean; page?: unknown; web?: { text: string; sources: { url: string; title: string }[] } };
const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const out: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const o = v as Record<string, unknown>; if (typeof o.label === "string" && typeof o.ask === "string") out.push({ label: o.label, ask: o.ask }); else Object.values(o).forEach(walk); } };
  walk(ui); return out;
};
async function guest(text: string, context: { q: string; a: string }[], o: Opt = {}) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("down"); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    if (o.judgeFailsFor !== undefined && q.includes(o.judgeFailsFor)) throw new Error("judge down");
    return { verdict: o.judgeSiteHelpFor !== undefined && q.includes(o.judgeSiteHelpFor) ? "site_help" : "general", masked: o.judgeMask?.(q) ?? q, reason: "test" } as T;
  } };
  const decide = o.decide ?? "off";
  const out = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...(typeof decide === "string" ? {} : decide) };
  const understand = { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(): Promise<T> => { if (decide === "fails") throw new Error("decide down"); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { if (o.calls) o.calls.n++; if (o.modelFails) throw new Error("web down"); return o.web ?? { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen }, ...(decide === "off" ? {} : { understand }) } as unknown as StudentGraphDeps;
  const input = o.signed ? { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: o.site ?? "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text, memory: { revision: "r1", messages: context.flatMap((c) => [{ role: "user", text: c.q }, { role: "assistant", text: c.a }]), facts: [] } }
    : { mode: "anonymous", text, publicPartner: o.site ?? "vidysea-dev", context, ...(o.page === undefined ? {} : { page: o.page }) };
  const res = await runStudentTurn(d, input as never), r = res.response;
  return { message: r.message ?? "", state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? ""), action: (r as { hostAction?: { type: string; url: string } }).hostAction, ui: r.ui };
}
const DEC: [string, Decide][] = [["off", "off"], ["on", {}], ["on last_answer", { refersTo: "last_answer" }]];

const ABOUT = [{ q: "What is Vidysea?", a: "Vidysea is a study abroad platform where you can search universities and programmes." }];
// The three public study-abroad packages, as the Packages & Pricing page showed them on 30 Dec 2026: name, price, how it is paid, taxes. Nothing else may carry a figure of money.
const PRICES = ["₹6,999", "₹1,50,000", "₹2,00,000"];
const pricesIn = (m: string): string[] => m.match(/₹\s?[\d,]*\d/gu) ?? [];
function statesPublicPrices(m: string, q: string): void {
  assert.deepEqual(pricesIn(m), PRICES, `${q}: ${m}`);
  const rows = m.split("\n").filter((l) => l.startsWith("• "));
  assert.deepEqual(rows.map((l) => l.slice(2).split(":")[0]), ["Assist", "Accelerate", "Foundation"], q);
  for (const l of rows) assert.match(l, /\+ (?:applicable taxes|लागू टैक्स),/u, `every price says that tax is extra: ${l}`);
  assert.match(rows[0]!, /one-time|ek baar|एक बार/u); assert.match(rows[1]!, /one-time|ek baar|एक बार/u); assert.match(rows[2]!, /per year|har saal|हर साल/u);
  assert.doesNotMatch(m, /discount|offer|scholarship|refund|\boff\b|[$€£]|छूट/iu, q);
}
const ASKS: [string, { q: string; a: string }[]][] = [
  ["is it free?", ABOUT], ["Is it free", ABOUT], ["how much does it cost?", ABOUT],
  ["how much does Vidysea charge", []], ["Vidysea packages price", []], ["what are Vidysea's packages", []], ["Vidysea pricing", []], ["how much is the Accelerate package?", []], ["Assist package price", []],
  ["kya ye free hai", ABOUT], ["kya yeh free hai?", ABOUT], ["kitne paise lagte hain Vidysea ke", []],
  ["Vidysea के पैकेज की कीमत क्या है?", []], ["Vidysea के प्लान की कीमत क्या है", []], ["Vidysea के पैकेज कितने के हैं?", []], ["Vidysea की कीमत क्या है", []], ["Vidysea कितने पैसे लेता है?", []], ["क्या यह मुफ़्त है?", ABOUT], ["क्या यह मुफ्त है", ABOUT],
];
for (const [name, decide] of DEC) {
  test(`w21 price (decide ${name}): an ask for Vidysea's price is answered here with the public prices and the Packages page's button; the page does not move by itself`, async () => {
    for (const [q, ctx] of ASKS) {
      const r = await guest(q, ctx, { decide });
      assert.equal(r.state, "ok", q);
      assert.equal(r.action, undefined, `live 30 Dec: moving the page took 8 s for an answer that is ready in 1 s: ${q}`);
      statesPublicPrices(r.message, q);
      // Review: the whole answer (free to search, packages paid, the page) in ONE language, and nothing that is false when the widget keeps the page (typed text, a call, a phone).
      const hindi = /[\u0900-\u097F]/u.test(q), hinglish = /^k(?:ya|itne)/u.test(q);
      assert.match(r.message, hindi ? /खोजना मुफ़्त है.*पैकेज के पैसे लगते हैं[\s\S]*पैकेज के पेज \(https:\S+\/packages\) से हैं/u : hinglish ? /khojna free hai.*packages paid hain[\s\S]*Pricing page \(https:\S+\/packages\) se hain/u : /is free and needs no account\. The counselling packages are paid\.[\s\S]*from the Packages & Pricing page \(https:\S+\/packages\);/u, `${q}: ${r.message}`);
      assert.doesNotMatch(r.message, /beside|is open|khul gaya|खुल गया|बगल/u, q);
      if (hindi || hinglish) assert.doesNotMatch(r.message, /Not sure|is free and needs|are paid/u, `no English line: ${q}`);
      assert.match(JSON.stringify(r.ui ?? {}), /\/packages/u, `the card's button opens the page: ${q}`);
    }
  });
  test(`w21 price (decide ${name}): the site_help route has the same answer and button`, async () => {
    const r = await guest("tell me what Vidysea costs please", [], { decide, judgeSiteHelpFor: "Vidysea costs" });
    assert.equal(r.action, undefined, r.message);
    assert.match(JSON.stringify(r.ui ?? {}), /\/packages/u, r.message);
    statesPublicPrices(r.message, "site_help");
  });
  test(`w21 price (decide ${name}): a price ask that also says to open or show the page opens it, with the prices`, async () => {
    for (const q of ["open the Vidysea packages page", "show me Vidysea's packages and prices", "Vidysea ke packages dikhao", "Vidysea packages page kholo", "Vidysea के पैकेज दिखाओ"]) {
      const r = await guest(q, [], { decide });
      assert.match(r.action?.url ?? "", /\/packages$/u, `${q}: ${r.message}`);
      statesPublicPrices(r.message, q);
    }
  });
  test(`w21 price (decide ${name}): close misses do not open the page`, async () => {
    const misses: [string, { q: string; a: string }[], string?][] = [
      ["What is Vidysea?", []], ["is it free to study in Germany?", ABOUT], ["how much does it cost to study in Canada", ABOUT],
      ["fees kitni hai", ABOUT], ["Germany mein padhai free hai kya", ABOUT], ["क्या जर्मनी में पढ़ाई मुफ़्त है?", ABOUT], ["Vidysea पर जर्मनी के कोर्स की फीस कितनी है", []],
      ["is it free?", [{ q: "Tell me about studying in Germany", a: "Germany has many public universities." }]], ["is it free?", []], ["Vidysea fees for studying in Germany", []], ["Vidysea fee for MBA", []], ["how much is a foundation course in the UK?", ABOUT], ["foundation year fees", ABOUT], ["Vidysea cost for nursing", []],
      ["kya ye free hai", [{ q: "mujhe engineering ke baare mein batao", a: "Engineering has many branches." }]],
      ["is it free?", ABOUT, "pathlynks-preprod"], ["Vidysea packages price", [], "pathlynks-preprod"],
    ];
    for (const [q, ctx, site] of misses) {
      const r = await guest(q, ctx, { decide, ...(site ? { site } : {}) });
      assert.ok(!r.action || !/\/packages$/u.test(r.action.url), `${q}: ${r.message}`);
    }
  });
}
test("w21 price: a judged site question that only carries a price word gets the page, never the package figures", () => {
  for (const q of ["How much does the Foundation course in Germany cost?", "How do I use College Compare to see course fees?", "University Finder kitna time lagta hai?", "Is there a plan to add more universities to University Finder?",
    "What do your credits do in College Compare?", "Does Vidysea charge for College Compare?", "Does Vidysea plan to add Japan?", "What are Vidysea's plans for next year?"]) {
    const { message } = vidyseaSiteHelp(q);
    assert.deepEqual(pricesIn(message), [], q + ": " + message); assert.match(message, /\/packages\).*price is shown there/u, q);
  }
  for (const q of ["Does Vidysea have plans to add colleges?", "Vidysea packages for studying in Germany kya hain?"]) assert.deepEqual(pricesIn(pathlynksSiteHelp(q).message), [], q);
  for (const q of ["tell me what Vidysea costs please", "Vidysea ke packages ka price batao", "Vidysea pricing"]) { assert.deepEqual(pricesIn(vidyseaSiteHelp(q).message), PRICES, q); if (!/costs/u.test(q)) assert.deepEqual(pricesIn(pathlynksSiteHelp(q).message), PRICES, q); }
});
test("w21 price: the free follow-up reads whole asks only", () => {
  for (const q of ["is it free?", "kya ye free hai", "क्या यह मुफ़्त है?", "iske kitne paise lagte hain"]) assert.ok(vidyseaFreeFollowUp(q), q);
  for (const q of ["is it free to study in Germany?", "is it free for Indian students to work", "यह मुफ़्त है और मैं जर्मनी जाना चाहता हूँ"]) assert.ok(!vidyseaFreeFollowUp(q), q);
});
test("w21 price: only a verb about the page itself opens it; see, view, show or open elsewhere in a price ask does not", () => {
  for (const q of ["Is it free to open an account on Vidysea?", "what does Vidysea cost, I see ads saying it is free", "how much does Vidysea charge to view my report", "how much does Vidysea cost to show my profile to universities",
    "How much is Vidysea? Open to any country?", "Vidysea packages ka price kya hai, dekhna hai", "Vidysea ki fees kitni hai? khol ke batao", "Vidysea के पैकेज की कीमत खोलकर बताओ", "Vidysea के पैकेज दिखाई नहीं दे रहे, कीमत क्या है?",
    'Vidysea price? (follow-up to: "open the Vidysea packages page")', "is it free?"]) assert.equal(priceAskOpensPage(q), false, q);
  for (const q of ["open the Vidysea packages page", "I want to see your plans", "take me to Vidysea's pricing", "packages page kholo", "Vidysea ke packages dikha do", "Vidysea के पैकेज का पेज खोलो", 'show me the packages (follow-up to: "What is Vidysea?")']) assert.equal(priceAskOpensPage(q), true, q);
});
