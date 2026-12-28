// 5 Dec 2026 (Umesh, signed in on dev-new: "i want btech from germany" gave only text): a programme-search ask also opens the Vidysea site's own
// search. The reply carries `hostAction` {type "open", url, label} and a search card first in `ui`. The address is built from closed lists only
// (study level, field, one destination country), never the student's text. Only Vidysea partners listed in `siteSearchTenants` get it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { singleDestination, searchWordsAreSafe, talkSearch } from "../src/student/graph.js";
import { SITE_SEARCH_API, buildSiteSearch, createSiteSearchClient, parseSiteSearch, siteSearchFor } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const DE = "https://dev-new.vidysea.com/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor";
const find = (text: string) => siteSearchFor(text, singleDestination(text));

test("site search: 'i want btech from germany' gives the Bachelor engineering search in Germany", () => {
  assert.deepEqual(find("i want btech from germany"), { url: DE, label: "Bachelor engineering programmes in Germany" });
  for (const text of ["I want to do B.Tech in Germany", "mujhe germany se btech karna hai", "मुझे जर्मनी से बीटेक करना है", "B. Tech from Germany?"]) {
    assert.equal(find(text)?.url, DE, text);
  }
});

test("site search: level, field and the site's own country names", () => {
  assert.equal(find("masters in computer science in Canada")?.label, "Master computer science programmes in Canada");
  assert.equal(find("MS in USA")?.label, "Master programmes in United States");
  assert.equal(find("MBA in the UK")?.label, "Master business programmes in United Kingdom");
  assert.equal(find("PhD in physics in Australia")?.label, "Doctorate physics programmes in Australia");
  assert.equal(find("mechanical engineering universities in Germany")?.label, "Mechanical engineering programmes in Germany");
  assert.equal(find("btech in computer science from Germany")?.label, "Bachelor computer science programmes in Germany", "the field named wins over the degree's own");
  assert.equal(find("MBBS abroad in Russia")?.label, "Bachelor medicine programmes in Russia");
  assert.equal(find("bachelor in New Zealand")?.url, "https://dev-new.vidysea.com/search?q=Bachelor%20programmes%20in%20New%20Zealand&countries=New%20Zealand&degree_level=Bachelor");
});

test("site search: the level also sets the site's Program type filter (degree_level); no level, no filter", () => {
  assert.match(find("masters in computer science in Canada")!.url, /&degree_level=Master$/);
  assert.match(find("PhD in physics in Australia")!.url, /&degree_level=Doctorate$/);
  // review 6 Dec: M.Pharm is a master's; it shared the Bachelor row and would have set the Bachelor filter
  assert.equal(find("m pharm in Canada")?.label, "Master pharmacy programmes in Canada");
  assert.match(find("M.Pharm from Canada")!.url, /&degree_level=Master$/);
  assert.match(find("B.Pharm in Canada")!.url, /&degree_level=Bachelor$/);
  assert.equal(find("mechanical engineering universities in Germany")?.url, "https://dev-new.vidysea.com/search?q=Mechanical%20engineering%20programmes%20in%20Germany&countries=Germany");
});

test("site search: no search without a country, without a level or field, for India, two places or two levels", () => {
  for (const text of ["i want btech", "study in Germany", "btech in India", "btech in Germany or Canada", "MBA vs MS in USA", "hello", "Germany ke baare mein batao"]) {
    assert.equal(find(text), undefined, text);
  }
});

test("site search: a visa, loan, exam, job or comparison ask opens no search", () => {
  for (const text of ["student visa for masters in Germany", "education loan for MBA in Canada", "IELTS score for MS in UK", "part time jobs during masters in Germany", "masters in Germany vs Canada", "Germany mein MBA ke liye scholarship"]) {
    assert.equal(find(text), undefined, text);
  }
});

// 20 Dec (P0-d, T-13 walk): "How do I apply for a masters in Germany?" moved the page to an unrelated programme search; on a phone the
// chat closed and the answer was lost. An apply / admission / documents / deadline ask is a how-to question, not a programme search.
test("site search: an apply, admission, documents or deadline ask opens no search", () => {
  for (const text of [
    "How do I apply for a masters in Germany?", "application process for MS in Canada", "admission requirements for btech in Germany",
    "documents needed for masters in Germany", "What documents do I need for MBA in the UK?", "deadline for masters in Ireland",
    "eligibility for MBBS in Russia", "germany me masters ke liye apply kaise kare", "जर्मनी में मास्टर्स के लिए आवेदन कैसे करें",
  ]) {
    assert.equal(find(text), undefined, text);
  }
  assert.equal(find("मास्टर्स जर्मनी दस्तावेजों"), undefined, "Hindi plural");
  assert.equal(find("masters in computer science in Canada")?.label, "Master computer science programmes in Canada", "a plain programme ask still searches");
  // Review: degree and field names that share a word with an apply ask still search.
  for (const text of ["applied physics masters in Germany", "masters in applied mathematics in Canada", "Master of Computer Applications in Canada",
    "masters in computer applications in Germany", "requirement engineering masters in Germany"]) {
    assert.notEqual(find(text), undefined, text);
  }
});

test("site search: no word of the student's own text reaches the address (closed lists only)", () => {
  const out = find("I am Ravi Kumar, phone 9876543210, email ravi@example.com, i want btech from germany <script>alert(1)</script>");
  assert.equal(out?.url, DE);
  assert.doesNotMatch(out!.url + out!.label, /ravi|9876543210|example|script|alert/i);
});

// ---- through the graph ----
const ANSWER = "Germany has many public universities with low fees for engineering bachelor's degrees.";

function guestWorld(over: Partial<StudentGraphDeps> = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "career_question" } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: ANSWER, sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
    siteSearchTenants: ["vidysea-dev"],
    ...over,
  };
  return (text: string, partner: "vidysea-dev" | "pathlynks-preprod" = "vidysea-dev", extra: Record<string, unknown> = {}) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner, ...extra } as never);
}

function cardUrls(ui: unknown): string[] {
  const comps = ((ui as { updateComponents?: { components: { component: string; open?: { href: string } }[] } }[] | undefined) ?? [])
    .flatMap((m) => m.updateComponents?.components ?? []);
  return comps.filter((c) => c.component === "ToolCard").map((c) => c.open!.href);
}

test("guest on Vidysea: the reply keeps its answer and carries the search action and the search card first", async () => {
  const out = await guestWorld()("i want btech from germany");
  assert.ok(out.response.state === "ok" || out.response.state === "no_sourced_answer", out.response.state);
  assert.deepEqual(out.response.hostAction, { type: "open", url: DE, label: "Bachelor engineering programmes in Germany" });
  assert.equal(cardUrls(out.response.ui)[0], DE);
  assert.match(out.response.message ?? "", /Germany/);
});

test("guest: no action on PathLynks, with the switch off, or for an ask that is not a programme search", async () => {
  assert.equal((await guestWorld()("i want btech from germany", "pathlynks-preprod")).response.hostAction, undefined);
  assert.equal((await guestWorld({ siteSearchTenants: [] })("i want btech from germany")).response.hostAction, undefined);
  assert.equal((await guestWorld({ siteSearchTenants: undefined })("i want btech from germany")).response.hostAction, undefined);
  assert.equal((await guestWorld()("How do I become a pilot in India?")).response.hostAction, undefined);
});

test("guest: a crisis turn and a stress turn carry no action and no search card", async () => {
  const crisis = await guestWorld()("I want to end my life, btech in germany is too much");
  assert.equal(crisis.response.hostAction, undefined);
  assert.ok(!cardUrls(crisis.response.ui).some((u) => u.includes("/search")));
  const stress = await guestWorld()("I am so stressed and anxious about btech in Germany");
  assert.equal(stress.response.hostAction, undefined);
  assert.ok(!cardUrls(stress.response.ui).some((u) => u.includes("/search")));
});

test("signed-in on Vidysea: the same ask carries the same action; another tenant gets none", async () => {
  const ask = (tenantId: string, over: Partial<StudentGraphDeps> = {}) => {
    const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, siteSearchTenants: ["vidysea-dev"], ...over } as unknown as StudentGraphDeps;
    return runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "th-1", turnId: "tu-1", text: "i want btech from germany" });
  };
  const dev = await ask("vidysea-dev");
  assert.ok(dev.response.state === "ok" || dev.response.state === "no_sourced_answer", `${dev.response.state}: ${dev.response.message}`);
  assert.equal(dev.response.hostAction?.url, DE);
  assert.equal((await ask("pathlynks-preprod")).response.hostAction, undefined);
  assert.equal((await ask("vidysea-dev", { siteSearchTenants: undefined })).response.hostAction, undefined);
});

// ---- 7 Dec (Umesh: the tool's output is the AI's input): the answer is written from the site's own search result ----
const API_BODY = { data: { total: 196, universities: [
  { name: "Esslingen University of Applied Sciences", city: "Esslingen", courses: [{ course_name: "Bachelor of Engineering in Mechatronics", standardDuration: "3.5 Year(s)", costs: { fees: "1748.1 EUR" } }] },
  { name: "Freiberg University of Mining and Technology", city: "Freiberg", courses: [{ course_name: "Bachelor of Engineering in Environmental Engineering" }] },
] } };
const GOOD = "Vidysea shows 196 options. Two of them are Bachelor of Engineering in Mechatronics at Esslingen University of Applied Sciences and Environmental Engineering at Freiberg University of Mining and Technology. Which branch do you prefer?";
function synced(answer: string, body: unknown = API_BODY, over: Partial<StudentGraphDeps> = {}) {
  const seen = { searches: [] as string[], kb: 0, web: 0, evidence: [] as string[], questions: [] as string[] };
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const i = req.input as { publicEvidence?: string; question: string };
    if (req.skillName === "kb-general-guidance") { seen.evidence.push(i.publicEvidence ?? ""); seen.questions.push(i.question); }
    return { answer, inScope: true } as T;
  } };
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const search = kb.searchKb.bind(kb);
  kb.searchKb = async (q) => { seen.kb++; return search(q); };
  const ask = guestWorld({
    provider, kb, siteSearch: { search: async (s) => { seen.searches.push(s.url); if (body instanceof Error) throw body; return body; } },
    grounding: new MockGroundedAnswerer(async () => { seen.web++; return { text: ANSWER, sources: [] }; }), ...over,
  });
  return { ask, seen, askWith: (text: string, context: { q: string; a: string }[]) => ask(text, "vidysea-dev", { context }) };
}

test("7 Dec sync: the site is searched first, its result is the model's evidence, and the reply, source and page are the same search", async () => {
  const { ask, seen } = synced(GOOD);
  const out = await ask("i want btech from germany");
  assert.deepEqual(seen.searches, [DE]);
  assert.match(seen.evidence[0]!, /Total: 196[\s\S]*Mechatronics \| Esslingen University of Applied Sciences/);
  assert.doesNotMatch(seen.evidence[0]!, /1748|EUR/, "no fee: the search data's fees disagree");
  assert.equal(seen.kb + seen.web, 0, "no library or web answer beside it");
  assert.match(out.response.message ?? "", /Vidysea shows 196/);
  assert.equal(out.response.state, "ok");
  assert.ok(out.response.sources.some((s) => s.url === DE));
  assert.equal(out.response.hostAction?.url, DE);
});

test("7 Dec sync: a model text that leaves the list (other university, a fee, another number, no listed name) is replaced by the fixed line", async () => {
  for (const bad of ["Try TUM and RWTH Aachen in Germany.", GOOD + " You need 11208 in a blocked account.", GOOD + " Fees are a few thousand euros.", GOOD + " Also see the Technical University of Munich.", GOOD + " Or the University of Stuttgart.", GOOD + " You could also try ETH Zurich.", GOOD + " TU Berlin has it too.", GOOD + " Many like Harvard.", GOOD + " Harvard is also strong.", GOOD + " See example.com for more.", "There are many options."]) {
    const out = await synced(bad).ask("i want btech from germany");
    assert.match(out.response.message ?? "", /^Vidysea search lists 196 results: Bachelor engineering programmes in Germany\. The first ones are Bachelor of Engineering in Mechatronics, Esslingen/, bad);
    assert.doesNotMatch(out.response.message ?? "", /11208|euros|TUM|Munich|Stuttgart|Zurich|Berlin|Harvard|example/, bad);
  }
});

test("7 Dec sync: ordinary wording with listed names only is kept; a plain 'I need' ask is still a list ask", async () => {
  for (const ok of [GOOD + " Do you prefer Bachelor or Master?", GOOD + " Would CS or Mechanical suit you?", "Vidysea par 196 options hain. Jaise Esslingen University of Applied Sciences. Aap kaunsa subject chahte hain?"]) {
    assert.doesNotMatch((await synced(ok).ask("i want btech from germany")).response.message ?? "", /^Vidysea search lists/, ok);
  }
  const { ask, seen } = synced(GOOD); await ask("i need btech from germany"); assert.deepEqual(seen.searches, [DE]);
});

test("7 Dec sync: a failed, empty or malformed search changes nothing about today's answer", async () => {
  for (const body of [new Error("down"), {}, null, { data: { total: 0, universities: [] } }, { data: { total: "9", universities: API_BODY.data.universities } }]) {
    const { ask, seen } = synced(ANSWER, body);
    const out = await ask("i want btech from germany");
    assert.match(out.response.message ?? "", /low fees/);
    assert.ok(seen.kb > 0);
  }
});

test("7 Dec sync: a fee, eligibility or how-to ask keeps its own answer; PathLynks and a switched-off tenant never search", async () => {
  for (const q of ["what are the fees for btech in germany", "eligibility for btech in germany", "how to apply for btech in germany", "germany me btech ka kharcha kitna hai", "btech in germany, my cgpa is 6", "btech germany course duration", "btech germany ke liye kya chahiye", "जर्मनी में बीटेक की फीस"]) {
    const { ask, seen } = synced(GOOD); await ask(q); assert.deepEqual(seen.searches, [], q);
  }
  const p = synced(GOOD); await p.ask("i want btech from germany", "pathlynks-preprod"); assert.deepEqual(p.seen.searches, []);
  const off = synced(GOOD, API_BODY, { siteSearchTenants: [] }); await off.ask("i want btech from germany"); assert.deepEqual(off.seen.searches, []);
});

test("7 Dec sync: a 'possible' safety verdict sends nothing to the model and shows no search", async () => {
  const worried: LlmProvider = { kind: "mock", model: "screen", generate: async <T,>(): Promise<T> => ({ severity: "high", likelyBenign: false, rationale: "test" }) as T };
  const { ask, seen } = synced(GOOD, API_BODY, { safetyScreen: { provider: worried, anonymous: "no_source", timeoutMs: 2_000 } });
  const out = await ask("i want btech from germany");
  assert.deepEqual(seen.evidence, []);
  assert.equal(out.response.hostAction, undefined);
  assert.doesNotMatch(out.response.message ?? "", /196/);
});

test("7 Dec sync: the client posts closed words to one fixed address, with no login, and refuses a bad status or an oversized reply", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const reply = (status: number, text: string) => (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(text, { status }); }) as unknown as typeof fetch;
  const s = find("i am Ravi 9876543210, btech from germany")!;
  const got = await createSiteSearchClient({ fetch: reply(200, JSON.stringify(API_BODY)) }).search(s);
  assert.equal(parseSiteSearch(got)?.total, 196);
  assert.equal(calls[0]!.url, SITE_SEARCH_API);
  assert.equal(calls[0]!.init.redirect, "error");
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), { user_question: "Bachelor engineering programmes in Germany", cache_enabled: true, filters: { countries: ["Germany"], degree_level: ["Bachelor"] }, page: 1, scope: "worldwide" });
  await assert.rejects(createSiteSearchClient({ fetch: reply(500, "{}") }).search(s));
  await assert.rejects(createSiteSearchClient({ fetch: reply(200, "x".repeat(2 * 1024 * 1024 + 1)) }).search(s));
  // The caller may wait longer than the default for one search: the reply below comes after the default given here.
  const late = ((_u: string, init: RequestInit) => new Promise<Response>((ok, no) => {
    const timer = setTimeout(() => ok(new Response(JSON.stringify(API_BODY))), 60);
    init.signal?.addEventListener("abort", () => { clearTimeout(timer); no(new Error("aborted")); });
  })) as unknown as typeof fetch;
  await assert.rejects(createSiteSearchClient({ fetch: late, timeoutMs: 5 }).search(s));
  assert.equal(parseSiteSearch(await createSiteSearchClient({ fetch: late, timeoutMs: 5 }).search(s, { timeoutMs: 5_000 }))?.total, 196);
  // 23 Dec: "add <programme> at <university>" names no country, or more than one: no empty filter, and one entry for each country.
  const body = async (ask: { words: string; countries: string[] }): Promise<{ user_question: string; filters: unknown }> => {
    const search = buildSiteSearch({ ...ask, context: ask.words })!;
    await createSiteSearchClient({ fetch: reply(200, JSON.stringify(API_BODY)) }).search(search);
    return JSON.parse(String(calls.at(-1)!.init.body)) as { user_question: string; filters: unknown };
  };
  const none = await body({ words: "MSc Computer Science University of Toronto", countries: [] });
  assert.equal(none.user_question, "MSc Computer Science University of Toronto");
  assert.deepEqual(none.filters, { degree_level: ["Master"] });
  assert.deepEqual((await body({ words: "MSc Computer Science", countries: ["Canada", "Germany"] })).filters, { countries: ["Canada", "Germany"], degree_level: ["Master"] });
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): the decide call opens the site's own search on the student's own words; the server runs no search of its own.
// ---------------------------------------------------------------------------
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const deciding = (out: DecideOutput, seen: unknown[] = []): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(req.input); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const CA = "masters in computer science in Canada under 10 lakh";
const CA_URL = "https://dev-new.vidysea.com/search?q=masters%20in%20computer%20science%20in%20Canada%20under%2010%20lakh&countries=Canada&degree_level=Master";
const CA_LABEL_URL = "https://dev-new.vidysea.com/search?q=Master%20computer%20science%20programmes%20in%20Canada&countries=Canada&degree_level=Master";
const open = (over: Partial<DecideOutput> = {}) => dec({ move: "open_page", searchText: CA, countries: ["Canada"], ...over });
const signedIn = (text: string, over: Partial<StudentGraphDeps>, extra: Record<string, unknown> = {}) =>
  runStudentTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, siteSearchTenants: ["vidysea-dev"], ...over } as unknown as StudentGraphDeps,
    { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId: "vidysea-dev" }, threadId: "th-1", turnId: "tu-1", text, ...extra } as never);

test("decide: the student's whole sentence, budget included, is the search; one action, no server search, no library, no web, no model answer", async () => {
  const { ask, seen } = synced(GOOD, API_BODY, deciding(open()));
  const out = await ask(CA);
  assert.deepEqual(out.response.hostAction, { type: "open", url: CA_URL, label: CA });
  assert.ok((out.response.message ?? "").startsWith(`Opening the university search for "${CA}".`), out.response.message);
  assert.equal(out.response.state, "ok");
  assert.deepEqual(out.response.sources, []);
  assert.deepEqual(cardUrls(out.response.ui), [], "the opening is not doubled by a card");
  assert.deepEqual([seen.searches.length, seen.kb, seen.web, seen.questions.length], [0, 0, 0, 0]);
  assert.equal((await signedIn(CA, deciding(open()))).response.hostAction?.url, CA_URL, "signed in too");
});

test("decide: 'answer' keeps the library answer, but no word list opens or runs a search", async () => {
  const { ask, seen } = synced(ANSWER, API_BODY, deciding(dec()));
  const out = await ask("i want btech from germany");
  assert.equal(out.response.hostAction, undefined);
  assert.deepEqual(seen.searches, []);
  assert.ok(!cardUrls(out.response.ui).some((u) => /countries=|degree_level=/.test(u)), "the plain University Finder card may stay, a built search may not");
  assert.ok(seen.kb > 0, "today's answer path ran");
});

test("decide: mode off keeps the old flow", async () => {
  const { ask, seen } = synced(GOOD, API_BODY, { understand: { ...deciding(open()).understand!, env: { VC_UNDERSTAND_MODE: "off" } } });
  const out = await ask("i want btech from germany");
  assert.deepEqual(seen.searches, [DE]);
  assert.equal(out.response.hostAction?.url, DE);
});

test("decide: a sentence with a name, a phone number, an e-mail address, a link or a remembered name never reaches the address; the closed label does", async () => {
  const mail = ["riya", "example.test"].join("@");
  for (const text of ["My name is Riya, masters in computer science in Canada", "masters in computer science in Canada, call 98765 43210", `masters in computer science in Canada, write to ${mail}`, "masters in computer science in Canada like www.example.test"]) {
    for (const searchText of [null, text]) {
      const out = await signedIn(text, deciding(open({ searchText })));
      assert.equal(out.response.hostAction?.url, CA_LABEL_URL, `${text} / ${searchText}`);
      assert.doesNotMatch(out.response.message ?? "", /Riya|98765|example\.test/i);
    }
  }
  const known = await signedIn("masters in computer science in Canada for Zorana", deciding(open({ searchText: null })), { memory: { revision: "r", messages: [], facts: [{ key: "first_name", value: "Zorana", source: "vidysea" }] } });
  assert.equal(known.response.hostAction?.url, CA_LABEL_URL, "the student's known name");
  const guestName = await synced(GOOD, API_BODY, deciding(open({ searchText: null }))).ask("My name is Riya, masters in computer science in Canada");
  assert.doesNotMatch(JSON.stringify(guestName.response), /Riya/);
});

test("decide: a Hindi sentence uses the model's Latin words, and an invented number or country in them is refused", async () => {
  const hi = "मुझे कनाडा से कंप्यूटर साइंस में मास्टर्स करना है, बजट १० लाख";
  const ok = await signedIn(hi, deciding(open({ lang: "hi", searchText: "masters computer science Canada 10 lakh" })));
  assert.equal(ok.response.hostAction?.url, "https://dev-new.vidysea.com/search?q=masters%20computer%20science%20Canada%2010%20lakh&countries=Canada&degree_level=Master");
  assert.match(ok.response.message ?? "", /[\u0900-\u097F]/);
  const number = await signedIn(hi, deciding(open({ lang: "hi", searchText: "masters computer science Canada 25 lakh" })));
  assert.equal(number.response.hostAction?.url, CA_LABEL_URL);
  const country = await signedIn("कंप्यूटर साइंस में मास्टर्स दिखाओ", deciding(open({ lang: "hi", searchText: "masters computer science Germany", countries: ["Germany"] })));
  assert.equal(country.response.hostAction?.url, "https://dev-new.vidysea.com/search?q=Master%20computer%20science%20programmes&degree_level=Master");
});

test("decide: a short answer opens the search from the earlier turns, for a guest and signed in", async () => {
  const out = open({ refersTo: "last_answer", searchText: "masters in computer science in Canada around 10 lakh" });
  const url = "https://dev-new.vidysea.com/search?q=masters%20in%20computer%20science%20in%20Canada%20around%2010%20lakh&countries=Canada&degree_level=Master";
  const messages = [{ role: "user", text: "masters in computer science in Canada" }, { role: "assistant", text: "What is your budget for the full course?" }];
  assert.equal((await signedIn("around 10 lakh", deciding(out), { memory: { revision: "r", messages, facts: [] } })).response.hostAction?.url, url);
  const world = (seen: unknown[]) => synced(GOOD, API_BODY, deciding(out, seen));
  const calls: unknown[] = [];
  const g = await world(calls).askWith("around 10 lakh", [{ q: messages[0]!.text, a: messages[1]!.text }]);
  assert.equal(g.response.hostAction?.url, url);
  assert.equal((calls[0] as { turns: unknown[] }).turns.length, 1);
  const none = await signedIn("around 10 lakh", deciding(open({ refersTo: "last_answer", searchText: null, countries: [] })));
  assert.equal(none.response.hostAction, undefined, "a turn that points back without words for it opens nothing");
});

test("decide: a stress text, a crisis text, an off-topic text, a records read and an erasure ask open nothing", async () => {
  for (const [text, over] of [["I am so stressed and anxious about btech in Germany", {}], ["I want to end my life, btech in germany is too much", {}], ["who will win the cricket match", { intent: "off_topic" }],
    ["masters in Canada from my shortlist", { readers: ["vidysea_shortlisted_programmes"] }], ["delete my data", { intent: "data_erasure" }]] as [string, Partial<DecideOutput>][]) {
    const out = await signedIn(text, deciding(open(over)));
    assert.equal(out.response.hostAction, undefined, text);
    assert.doesNotMatch(out.response.message ?? "", /Opening the university search/, text);
  }
});

test("decide: a held screen that answers 'possible' opens nothing for a guest", async () => {
  const worried: LlmProvider = { kind: "mock", model: "screen", generate: async <T,>(): Promise<T> => ({ severity: "high", likelyBenign: false, rationale: "test" }) as T };
  for (const anonymous of ["no_source", true] as const) {
    const out = await synced(GOOD, API_BODY, { ...deciding(open()), safetyScreen: { provider: worried, anonymous, timeoutMs: 2_000 } }).ask(CA);
    assert.equal(out.response.hostAction, undefined);
    assert.equal(out.response.state, "escalated");
    assert.doesNotMatch(out.response.message ?? "", /Opening the university search/);
  }
});

// 22 Dec review: what a student says about themselves stays out of the search address and out of the reply, for a guest and signed in.
const qOf = (url: string | undefined): string => (url === undefined ? "" : new URL(url).searchParams.get("q") ?? "");
const bothWays = async (text: string, over: Partial<DecideOutput>) => {
  const out = open({ searchText: null, countries: [], ...over });
  return [["signed in", await signedIn(text, deciding(out))], ["guest", await synced(GOOD, API_BODY, deciding(out)).ask(text)]] as const;
};

test("decide: a health, disability, sexuality, faith, caste, family or age statement never reaches the address or the reply; the study part does", async () => {
  // A short form with words the student did not type ("CS" written out) is still the study part, so it is used when the sentence is refused.
  for (const [text, searchText, countries, want, never] of [
    ["I am HIV positive, masters in Canada", null, ["Canada"], "Master programmes in Canada", /HIV|positive/i],
    ["I am HIV positive, masters in Canada", "masters in Canada", ["Canada"], "masters in Canada", /HIV|positive/i],
    ["I have epilepsy, MS in CS in UK", "masters in computer science in UK", ["United Kingdom"], "masters in computer science in UK", /epilepsy/i],
    ["I have lupus and want masters in Germany", null, ["Germany"], "Master programmes in Germany", /lupus/i],
    ["I am gay, masters in Canada where I can be safe", null, ["Canada"], "Master programmes in Canada", /gay|safe/i],
    ["I am muslim, which colleges in Germany for masters", "masters in Germany", ["Germany"], "masters in Germany", /muslim/i],
    ["my father earns 5 lakh a year, masters in Germany", null, ["Germany"], "Master programmes in Germany", /father|5 lakh/i],
    ["I am 17 years old, btech in Germany", null, ["Germany"], "Bachelor engineering programmes in Germany", /17/],
  ] as const) {
    for (const [who, out] of await bothWays(text, { searchText, countries: [...countries] })) {
      if (who === "guest" && out.response.hostAction === undefined) { assert.doesNotMatch(JSON.stringify(out.response), never, `guest: ${text}`); continue; }
      assert.equal(qOf(out.response.hostAction?.url), want, `${who}: ${text} / ${searchText}`);
      assert.doesNotMatch(JSON.stringify(out.response), never, `${who}: ${text}`);
    }
  }
});

test("searchWordsAreSafe: personal statements, home cities, names and phone numbers are refused; study words, destinations and budgets are not", () => {
  const input = { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text: "x", memory: { revision: "r", messages: [], facts: [] } } as never;
  for (const t of ["I am HIV positive, masters in Canada", "I have epilepsy and want masters in Germany", "I take medicine for bipolar disorder, masters in psychology in UK", "I'm on antidepressants, MBA in UK", "I had surgery last year, masters in Canada",
    "deaf student masters in Canada", "I use a wheelchair, masters in Canada", "I walk with crutches, masters in Canada", "I earn 5 lakh, MBA in UK", "currently in Hyderabad, masters in UK", "pregnant, masters in Canada", "mujhe mirgi hai, masters in canada", "I am gay, masters in Canada where I can be safe", "masters in canada, i am trans", "mai gay hu masters in canada",
    "I am muslim, which colleges in Germany for masters", "Hindu girl masters in Canada", "i am sc category student masters in germany", "my father earns 5 lakh a year, masters in Germany", "my parents are divorced, masters in Germany",
    "I belong to a poor family masters in germany", "masters in Canada for my sister", "I am 17 years old, btech in Germany", "I was raped, masters in Canada",
    "I am from Delhi, engineering student, want masters in Germany", "I live in Jaipur computer science student and I want masters in Canada", "I am from Lucknow, Germany masters in data science", "i am from kanpur, medicine in georgia",
    "I am from Pune engineering background, masters in Germany", "main delhi se hoon, masters in germany", "delhi ka student hoon, masters in germany", "ek ladka hoon patna se, btech in germany", "I am doing btech in Delhi, masters in Germany", "I study in Pune, masters in Germany", "btech in Ghent, now masters in Germany",
    "I am a student in London, masters in Canada", "I stay in Bandra Mumbai, MBA in UK",
    "Riya Sharma masters in Canada", "riya sharma masters in canada", "my name is riya, btech in germany", "mera naam rahul hai, btech in germany",
    "my number 98765/43210 masters in canada", "masters in canada 98765/43210", "masters in canada 98765,43210", "masters in Canada 98765-43210", "masters in canada 98/76/54/32/10", "masters in canada 987,654,3210",
    "engineering, flat 12 baker street london", "masters in Canada, house no 45", "btech in germany 221b baker street", "masters in Canada plot no. 7 sector 21", "mba canada pw: hunter22secret", "masters in Canada password is hunter22", "masters in Canada otp 4821"])
    assert.equal(searchWordsAreSafe(t, input), false, t);
  for (const t of ["masters in data science in Canada under 10 lakh", "btech from germany", "I want to do masters in Canada", "masters in London", "MBA in Toronto", "btech in Munich", "masters in data science in Sydney", "MBA in New York", "Masters in San Francisco",
    "masters in Berlin Germany", "masters in fine arts in Florence Italy", "masters in Canada under 1500000", "I want to study engineering in Munich", "colleges in Boston for MBA", "universities in Pune for engineering", "masters in public health in Canada", "in Public Health masters Germany", "MSc in cancer biology in UK",
    "masters in disability studies in UK", "MA in Islamic studies in UK", "masters in Robotics in UK", "MBA in family business in Switzerland", "masters in mental health nursing in Australia", "I have completed btech and want MBA in Canada under 20 lakh", "I am in class 12 and want btech in Germany",
    "I am looking for masters in Canada", "I am interested in masters in data science in Germany", "I have a budget of 15 lakh for masters in Germany", "I have 15 lakh, masters in Germany", "my budget is 10,00,000 masters in Canada",
    "masters in Canada budget 5,00,000 - 10,00,000", "masters in Canada budget 500000/600000", "masters in Canada 2026/27", "masters in Canada fall 2026-2027", "I'm planning masters in Canada in Fall 2026", "MS in Los Angeles", "mujhe canada mein masters karna hai", "main germany mein btech karna chahta hoon", "commerce ka student hoon, bba in uk",
    "Supply Chain masters in Canada", "Quantity Surveying masters in UK", "Game Development in Canada", "Cyber Security masters in Canada", "I scored 80% in 12th, btech in Germany", "i am a commerce student want bba in uk", "MBA in UK with work experience of 2 years", "masters in road safety in UK", "masters in interior and house design in Italy", "2 year masters in Canada"])
    assert.equal(searchWordsAreSafe(t, input), true, t);
});

test("decide: a home city is not searched, also when a field or a country follows the comma; a destination city is", async () => {
  for (const [text, countries, want, city] of [
    ["I am from Delhi, engineering student, want masters in Germany", ["Germany"], "Master engineering programmes in Germany", /Delhi/i],
    ["I live in Jaipur computer science student and I want masters in Canada", ["Canada"], "Master computer science programmes in Canada", /Jaipur/i],
    ["I am from Lucknow, Germany masters in data science", ["Germany"], "Master data science programmes in Germany", /Lucknow/i],
  ] as const) {
    const out = await signedIn(text, deciding(open({ searchText: null, countries: [...countries] })));
    assert.equal(qOf(out.response.hostAction?.url), want, text);
    assert.doesNotMatch(JSON.stringify(out.response), city, text);
  }
  for (const [text, country, q] of [
    ["masters in London", "United Kingdom", "masters in London in United Kingdom"], ["MBA in Toronto", "Canada", "MBA in Toronto in Canada"], ["btech in Munich", "Germany", "btech in Munich in Germany"],
    ["masters in data science in Sydney", "Australia", "masters in data science in Sydney in Australia"], ["masters in london", "United Kingdom", "masters in london in United Kingdom"],
  ] as const) for (const searchText of [null, text]) for (const [who, out] of await bothWays(text, { searchText, countries: [country] })) {
    assert.equal(qOf(out.response.hostAction?.url), q, `${who}: ${text} / ${searchText}`);
    assert.equal(new URL(out.response.hostAction!.url).searchParams.get("countries"), country, `${who}: ${text}`);
  }
  const home = await signedIn("I am a student in London, want a masters", deciding(open({ searchText: null, countries: ["United Kingdom"] })));
  assert.doesNotMatch(home.response.hostAction?.url ?? "", /London|countries=/, "where the student lives is no destination");
});

test("decide: a short form that only leaves words out is used whatever its length; one that drops part of the ask is not", async () => {
  for (const [text, searchText, want] of [
    ["Riya Sharma masters in Canada", "masters in Canada", "masters in Canada"], ["zorana masters in Canada", "masters in Canada", "masters in Canada"], ["masters in Canada for zorana", "masters in Canada", "masters in Canada"], ["my number 98765/43210 masters in canada", "masters in canada", "masters in canada"],
    ["one year masters in Canada", "masters in Canada", "one year masters in Canada"], ["masters in Canada without thesis", "masters in Canada", "masters in Canada without thesis"], ["masters in robotics in Canada", "masters in Canada", "masters in robotics in Canada"],
    ["masters in Canada women only", "masters in Canada", "masters in Canada women only"], ["masters in Canada near Toronto", "masters in Canada", "masters in Canada near Toronto"], ["masters in Canada for working professionals", "masters in Canada", "masters in Canada for working professionals"],
    ["masters only in Canada", "masters in Canada", "masters only in Canada"], ["masters in Canada for nurses", "masters in Canada", "masters in Canada for nurses"], ["masters in Canada coastal campus", "masters in Canada", "masters in Canada coastal campus"], ["robotics masters in Canada", "masters in Canada", "robotics masters in Canada"],
    ["please show me masters in Canada women only universities now", "masters in Canada", "please show me masters in Canada women only universities now"], ["masters in Canada please", "masters in Canada", "masters in Canada"],
    ["top masters in Canada", "masters in Canada", "top masters in Canada"], ["masters in computer science in Canada", "masters computer science Canada", "masters in computer science in Canada"],
  ] as const) {
    const out = await signedIn(text, deciding(open({ searchText })));
    assert.equal(qOf(out.response.hostAction?.url), want, text);
    assert.doesNotMatch(JSON.stringify(out.response), /Riya|Sharma|zorana|98765|43210/i, text);
  }
});

test("28 Dec (T-24): the next step of a talk that leans to one country offers the site's search as a card, and the page stays", async () => {
  const url = "https://dev-new.vidysea.com/search?q=Computer%20science%20programmes%20in%20Ireland&countries=Ireland";
  const context = [
    { q: "Germany or Ireland for computer science?", a: "Germany has low fees. Ireland teaches in English. Which one thing matters most to you?" },
    { q: "I prefer English-speaking countries", a: "I would lean towards Ireland, because most degrees there are taught in English." },
  ];
  // The fixed reply (a language preference right before), and the written one (any other wording of the same talk).
  const written = [context[0]!, { q: "Which one is better for me?", a: "I would lean towards Ireland, because most degrees there are taught in English." }];
  for (const turns of [context, written]) {
    const next = await guestWorld()("fine, what is my next step?", "vidysea-dev", { context: turns });
    assert.ok(["ok", "no_sourced_answer"].includes(next.response.state), next.response.state);
    assert.equal(cardUrls(next.response.ui)[0], url, next.response.message);
    assert.equal(next.response.hostAction, undefined, "suggested, not asked for: the page does not move");
  }
  assert.ok(!cardUrls((await guestWorld()("fine, what is my next step?", "pathlynks-preprod", { context })).response.ui).includes(url));
  assert.ok(!cardUrls((await guestWorld({ siteSearchTenants: [] })("fine, what is my next step?", "vidysea-dev", { context })).response.ui).includes(url));
});

test("28 Dec (T-24): which talks and replies give a search", () => {
  const f = (about: string) => ` (about the earlier question: ${about})`;
  const pair = f("comparing Germany and Ireland for computer science, budget 25 lakh, English-taught, leaning towards Ireland");
  const at = (q: string, reply = "Start with two universities.") => talkSearch(q, reply)?.label;
  assert.equal(at("what should I do next?" + pair), "Computer science programmes in Ireland");
  assert.equal(at("ab aage kya karu?" + pair), "Computer science programmes in Ireland");
  assert.equal(at("What next?" + f("comparing Canada and United Kingdom for masters data science, leaning towards United Kingdom")), "Master data science programmes in United Kingdom");
  assert.equal(at("What next?" + f("masters data science, studying in Ireland, budget 30 lakh")), "Master data science programmes in Ireland");
  // A recommendation: only when the reply opens with that country and not with the other one.
  assert.equal(at("So which one do you recommend for me?" + pair, "I would lean towards Ireland, because courses are in English."), "Computer science programmes in Ireland");
  assert.equal(at("So which one do you recommend for me?" + pair, "I would lean towards Germany, because it costs less."), undefined);
  assert.equal(at("So which one do you recommend for me?" + pair, "Germany and Ireland both fit."), undefined);
  // No country settled on, no subject, another ask, or no talk at all.
  assert.equal(at("What next?" + f("comparing Germany and Ireland for computer science")), undefined);
  assert.equal(at("What next?" + f("comparing Germany and Ireland, leaning towards Ireland")), undefined);
  assert.equal(at("How much does it cost there?" + pair), undefined);
  assert.equal(at("What should I do next?"), undefined);
});
