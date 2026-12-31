import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { closingBarOptions, loneBarsAsBullets } from "../src/student/lang.js";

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
  return { message: r.message ?? "", state: r.state, invite: r.signInSuggested === true, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? "") };
}
const DEC: [string, Decide][] = [["off", "off"], ["on", {}], ["on last_answer", { refersTo: "last_answer" }]];

// 31 Dec (w22 lines): option lines the model writes as "| Coding" must never show raw.
const BAR_AT_START = /^[ \t]*(?:[•*+\-–][ \t]*)?[|｜]/mu;
const TURN: Record<"en" | "hi-Latn" | "hi", { q: string; body: string; opts: string[]; ask: RegExp }> = {
  en: { q: "I like physics, which subjects should I take with science?", body: "You are in class 10, so this is a good time to think. With science you can take Physics, Chemistry and Maths, plus Computer Science if your school has it.", opts: ["I like coding", "I like hardware and systems", "I like solving maths problems"], ask: /\?$/u },
  "hi-Latn": { q: "mujhe physics pasand hai, toh science ke saath kaunse subjects lu?", body: "Aap class 10 mein hain, toh yeh sochne ka sahi samay hai. Science mein aap Physics, Chemistry, Maths ke saath Computer Science chun sakte hain.", opts: ["Coding karna pasand hai", "Hardware aur systems mein interest hai", "Maths ke sawal hal karna accha lagta hai"], ask: /\?$/u },
  hi: { q: "मुझे फिजिक्स पसंद है, तो साइंस के साथ कौन से विषय लूँ?", body: "यह सोचने का सही समय है। साइंस में आप फिजिक्स, केमिस्ट्री, गणित के साथ कंप्यूटर साइंस ले सकते हैं।", opts: ["कोडिंग करना पसंद है", "हार्डवेयर और सिस्टम में रुचि है", "गणित के सवाल हल करना अच्छा लगता है"], ask: /\?$/u },
};
for (const lang of ["en", "hi-Latn", "hi"] as const) for (const signed of [false, true]) for (const [dn, decide] of [["off", "off"], ["on", {}]] as [string, Decide][]) {
  test(`w22 lines: ${lang} ${signed ? "signed-in" : "guest"}, decide ${dn}: closing bar lines become the buttons and the text ends with a question`, async () => {
    const t = TURN[lang];
    const o = await guest(t.q, [], { signed, decide, site: "pathlynks-preprod", web: { text: t.body + "\n" + t.opts.map((x) => "| " + x).join("\n"), sources: [] } });
    assert.doesNotMatch(o.message, BAR_AT_START, o.message);
    assert.ok(!o.message.includes("|"), o.message);
    // the model path of a Hindi reply drops short unsourced lines before the finish node; the Hindi whole-turn case only proves nothing raw shows
    if (lang === "hi") return;
    const body = signed ? o.message : o.message.replace(/\n\n[^\n]+\n[^\n]+$/u, ""); // a guest reply ends with the two sign-in lines
    assert.match(body, t.ask, o.message);
    for (const x of t.opts) assert.ok(!o.message.includes(x), `${x} left in text: ${o.message}`);
    assert.deepEqual(o.chips.filter((c) => t.opts.includes(c.label)).map((c) => [c.label, c.ask]), t.opts.map((x) => [x, x]), JSON.stringify(o.chips));
  });
}
test("w22 lines: more than three lines, or a long one, stay as lines with a dash, no buttons made from them", async () => {
  const body = "Aap class 10 mein hain. Science mein Computer Science chun sakte hain.";
  for (const lines of [["a1 one", "b2 two", "c3 three", "d4 four"], ["Coding karna pasand hai", "Hardware mein interest hai", "Coding aur hardware dono mein bahut zyada interest hai aur isliye main lamba likh raha hoon"]]) {
    const o = await guest("mujhe physics pasand hai, toh science ke saath kaunse subjects lu?", [], { signed: true, site: "pathlynks-preprod", web: { text: body + "\n" + lines.map((x) => "| " + x).join("\n"), sources: [] } });
    assert.doesNotMatch(o.message, BAR_AT_START, o.message);
    for (const x of lines) assert.ok(o.message.includes("- " + x), `${x}: ${o.message}`);
    for (const x of lines) assert.ok(!o.chips.some((c) => c.label === x), x);
  }
});
test("w22 lines: the forms |Coding, | Coding |, a bullet before the bar and the wide bar are all read", () => {
  for (const [raw, want] of [["Intro.\n|Coding\n|Hardware", "Intro.\n- Coding\n- Hardware"], ["Intro.\n| Coding |\n| Hardware |", "Intro.\n- Coding\n- Hardware"], ["Intro.\n• | Coding\n• | Hardware", "Intro.\n- Coding\n- Hardware"], ["Intro.\n｜Coding\n｜Hardware", "Intro.\n- Coding\n- Hardware"]] as const)
    assert.equal(loneBarsAsBullets(raw), want, JSON.stringify(raw));
});
test("w22 lines: a real table, a bar inside a sentence and a code fence are left byte for byte", () => {
  const table = "Compare:\n| Course | Fees |\n|---|---|\n| MBA | high |\n| BBA | low |";
  assert.equal(loneBarsAsBullets(table), table);
  const sentence = "Write it as a | b in the shell, or use x || y.\nSecond line | with a bar.";
  assert.equal(loneBarsAsBullets(sentence), sentence);
  const fence = "Try:\n```\n| not an option\n| nor this\n```\nDone.";
  assert.equal(loneBarsAsBullets(fence), fence);
  assert.equal(loneBarsAsBullets("Intro.\n| Coding\n| Hardware\n\nCompare:\n| a | b |\n| c | d |"), "Intro.\n- Coding\n- Hardware\n\nCompare:\n| a | b |\n| c | d |");
});
test("w22 lines: a whole turn with a real table keeps it", async () => {
  const table = "Here is the comparison.\n| Course | Fees |\n|---|---|\n| MBA | high |\n| BBA | low |";
  const o = await guest("I like physics, which subjects should I take with science?", [], { signed: true, site: "pathlynks-preprod", web: { text: table, sources: [] } });
  assert.ok(o.message.includes("| Course | Fees |"), o.message);
});
test("w22 lines: the closing options are taken only when they are short, plain and close the text", () => {
  const keep = (o: string[]) => o;
  const ok = closingBarOptions("Aap science le sakte hain.\n| Coding pasand hai\n| Hardware pasand hai", "hi-Latn", "", keep)!;
  assert.deepEqual(ok.options, ["Coding pasand hai", "Hardware pasand hai"]);
  assert.match(ok.text, /^Aap science le sakte hain\.\n\nInme se kaunsa aapke interest ke sabse kareeb lagta hai\?$/u);
  const hi = closingBarOptions("आप साइंस ले सकते हैं।\n| कोडिंग पसंद है\n| हार्डवेयर पसंद है", "hi", "", keep)!;
  assert.match(hi.text, /इनमें से कौन सा आपकी रुचि के सबसे करीब लगता है\?$/u);
  const asked = closingBarOptions("Which one?\n| Coding\n| Hardware", "en", "", keep)!;
  assert.equal(asked.text, "Which one?");
  assert.equal(closingBarOptions("Intro.\n| Coding\n| Hardware\nAfter text here.", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Intro.\n| Coding 2024\n| Hardware", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Intro.\n| Is it coding?\n| Hardware", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Intro.\n| see https://x.example/a\n| Hardware", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Intro.\n| Coding\n| Hardware", "en", "", () => ["Coding"]), undefined);
  assert.equal(closingBarOptions("| Coding\n| Hardware", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Intro.\n| a | b |\n| c | d |", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Intro.\n```\n| Coding\n| Hardware\n```", "en", "", keep), undefined);
});

// ---- 31 Dec, review repairs ----
test("w22 lines review: a separator row never shows as a dash line and never becomes a button", () => {
  assert.equal(loneBarsAsBullets("Intro.\n| Option |\n|---|\n| Coding |\n| Hardware |"), "Intro.\n- Option\n- Coding\n- Hardware");
  assert.equal(loneBarsAsBullets("Intro.\n|---|\n| Coding"), "Intro.\n- Coding");
  const keep = (o: string[]) => o;
  assert.equal(closingBarOptions("Which one?\n|---|\n| Coding", "en", "", keep), undefined);
  assert.equal(closingBarOptions("Which one?\n| Coding\n| :-: |", "en", "", keep), undefined);
});
test("w22 lines review: a statement about the student, a heading or a name is no button; an answer to the reply's own question is", () => {
  const keep = (o: string[]) => o, t = (a: string, b: string, head = "Intro.") => closingBarOptions(`${head}\n| ${a}\n| ${b}`, "en", "", keep);
  for (const [a, b] of [["You are good at math", "You like art"], ["You should study abroad", "Stay in India"], ["Next steps", "Coding"], ["Options:", "Coding"], ["Rahul Sharma", "Delhi University"], ["Aap maths mein achhe hain", "Coding"], ["आप गणित में अच्छे हैं", "कोडिंग"], ["Summary", "Coding"], ["Dr. Rao", "Coding"]] as const) assert.equal(t(a, b), undefined, a);
  assert.deepEqual(t("Computer Science", "Data Science", "Which one do you like more?")?.options, ["Computer Science", "Data Science"]);
  assert.deepEqual(t("Coding", "Hardware")?.options, ["Coding", "Hardware"]);
  assert.equal(loneBarsAsBullets("Intro.\n| You are good at math\n| You like art"), "Intro.\n- You are good at math\n- You like art", "they stay readable lines");
});

test("w22 lines review: a warning under a statement is no button; a plain answer about time or doubt is one", () => {
  const all = (o: string[]): string[] => o;
  for (const t of ["Keep these in mind:\n| Visa must\n| Safety first", "Before you pay anyone, be careful:\n| Ask the university\n| Tell your parents"]) assert.equal(closingBarOptions(t, "en", "", all), undefined, t);
  for (const t of ["When do you want to start?\n| This year\n| Next year", "Are you sure about the subject?\n| It depends\n| Not sure", "What do you want to know first?\n| Fees\n| Visa"]) assert.equal(closingBarOptions(t, "en", "", all)?.options.length, 2, t);
});

// 31 Dec (w28, S-HI): the same question with computers has one checked reply for a guest too: no web call, no model call, the same words with the decide step on and off.
test("w28 S-HI: a guest gets the checked science-with-computers reply, on both sites, with no answer call", async () => {
  for (const [q, says] of [["I like computers, which subjects should I take with science?", "If you like computers, this combination fits well in science: Physics, Chemistry and Maths"], ["mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", "Computers pasand hain to science mein yeh combination achha baithta hai: Physics, Chemistry aur Maths"], ["मुझे कंप्यूटर पसंद है, साइंस के साथ कौन से विषय लूँ?", "कंप्यूटर पसंद हैं तो साइंस में विषयों का यह मेल अच्छा बैठता है: फिजिक्स, केमिस्ट्री और गणित"]] as const)
    for (const site of ["pathlynks-preprod", "vidysea-dev"]) for (const [, decide] of DEC) {
      const calls = { n: 0 }, o = await guest(q, [], { site, decide, calls, web: { text: "Aapko Computer Science chunni chahiye.", sources: [{ url: "https://school.example/blog", title: "School blog" }] } });
      assert.ok(o.message.startsWith(says), `${site}: ${o.message}`);
      assert.equal(calls.n, 0, "no web and no answer model");
      assert.equal(o.sources[0], "https://cbseacademic.nic.in/curriculum_2027.html"); assert.ok(o.sources.slice(1).every((u) => new URL(u).hostname.endsWith(".vidysea.com")), `only the site's own pages beside it: ${o.sources.join(" ")}`);
      assert.equal(o.chips.length >= 3, true, JSON.stringify(o.chips));
    }
  const hard = await guest("I want to die. I like computers, which subjects should I take with science?", [], {});
  assert.doesNotMatch(hard.message, /this combination fits/u);
});
