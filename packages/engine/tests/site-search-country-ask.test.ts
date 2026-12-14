// 14 Dec (live, Vidysea dev, signed in): "show me btech in computer science programs" named no country, so no search opened and the model gave a
// generic answer ("JEE Main, IITs"). A level + field ask with no country now gets one short question and 3 country chips; each chip asks the same
// level + field with the country, closed-list words only. A country-named ask is unchanged (site-search-5dec.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer } from "@vc/providers";
import { runStudentTurn, singleDestination, type StudentGraphDeps } from "../src/student/graph.js";
import { programmeCountryChoice, siteSearchFor } from "../src/tools/navigate.js";
import { NOW, studentProvider, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const GENERIC = "Bachelor of Technology in computer science needs JEE Main and the IITs are the top choice.";

function signedIn(text: string, tenantId = "vidysea-dev", over: Partial<StudentGraphDeps> = {}) {
  const deps = {
    kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, siteSearchTenants: ["vidysea-dev"],
    grounding: new MockGroundedAnswerer(async () => ({ text: GENERIC, sources: [] })), ...over,
  } as unknown as StudentGraphDeps;
  return runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "th-1", turnId: "tu-1", text });
}
function chips(ui: unknown): { label: string; ask: string }[] {
  const comps = ((ui as { updateComponents?: { components: { component: string; items?: { label: string; ask: string }[] }[] } }[] | undefined) ?? []).flatMap((m) => m.updateComponents?.components ?? []);
  return comps.filter((c) => c.component === "Chips").flatMap((c) => c.items ?? []);
}

test("programmeCountryChoice: level and field, no place -> 3 country asks that each build the site search", () => {
  const c = programmeCountryChoice("show me btech in computer science programs")!;
  assert.equal(c.head, "Bachelor computer science");
  assert.equal(c.chips.length, 3);
  for (const chip of c.chips) {
    const s = siteSearchFor(chip.ask, singleDestination(chip.ask));
    assert.ok(s, chip.ask);
    assert.match(s!.label, /^Bachelor computer science programmes in /);
    assert.match(chip.ask, /^[A-Za-z ]+$/, "closed-list words only");
  }
});

test("programmeCountryChoice: nothing for no level, two levels, a visa or fee ask", () => {
  for (const t of ["hello", "computer science", "MBA vs MS", "student visa for masters"]) {
    assert.equal(programmeCountryChoice(t), undefined, t);
  }
  assert.equal(programmeCountryChoice("btech"), undefined, "a level alone is not a programme search");
});

test("signed in on Vidysea: a level + field ask without a country gets the question and the chips, not a generic answer", async () => {
  const out = await signedIn("show me btech in computer science programs");
  assert.equal(out.response.state, "ok");
  assert.match(out.response.message ?? "", /which country/i);
  assert.doesNotMatch(out.response.message ?? "", /JEE|IIT/);
  assert.equal(out.response.hostAction, undefined);
  const items = chips(out.response.ui);
  assert.equal(items.length, 3);
  assert.ok(items.every((i) => /^Bachelor computer science programmes in /.test(i.ask)));
});

test("the country question is also written in Hindi and Hinglish", async () => {
  const hi = await signedIn("मुझे कंप्यूटर साइंस में बीटेक प्रोग्राम दिखाओ");
  assert.match(hi.response.message ?? "", /देश/);
  assert.equal(chips(hi.response.ui).length, 3);
  const hl = await signedIn("mujhe computer science mein btech ke programs dikhao");
  assert.match(hl.response.message ?? "", /desh/);
});

test("no country question for another tenant, the switch off, a named country, India, stress or a crisis", async () => {
  const q = "show me btech in computer science programs";
  assert.equal(chips((await signedIn(q, "pathlynks-preprod")).response.ui).length, 0);
  assert.equal(chips((await signedIn(q, "vidysea-dev", { siteSearchTenants: [] })).response.ui).length, 0);
  assert.equal(chips((await signedIn("show me btech in computer science programs in India")).response.ui).length, 0);
  assert.equal(chips((await signedIn("I am so stressed and anxious about btech in computer science")).response.ui).length, 0);
  const crisis = await signedIn("I want to end my life, btech in computer science is too much");
  assert.equal(chips(crisis.response.ui).length, 0);
  assert.doesNotMatch(crisis.response.message ?? "", /which country/i);
  const named = await signedIn("show me btech in computer science programs in Germany");
  assert.equal(named.response.hostAction?.url, "https://dev-new.vidysea.com/search?q=Bachelor%20computer%20science%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor");
});

// Review 14 Dec: a study level alone is not a programme search; these plain questions keep their normal answer.
test("a level alone in a plain question never gets the country question", async () => {
  for (const t of ["what is a PhD", "tips for my masters thesis", "I am doing btech, need help with my resume", "tell me about undergrad life"]) {
    assert.equal(programmeCountryChoice(t), undefined, t);
    const out = await signedIn(t);
    assert.equal(chips(out.response.ui).length, 0, t);
    assert.doesNotMatch(out.response.message ?? "", /which country are you considering/i, t);
  }
  // a level with a programme cue still asks
  assert.ok(programmeCountryChoice("show me masters"));
  assert.ok(programmeCountryChoice("btech colleges"));
});

test("the country question does not promise that a typed country keeps the level and field", async () => {
  const out = await signedIn("show me btech in computer science programs");
  assert.doesNotMatch(out.response.message ?? "", /type another/i);
});

test("review 2: a level with a search word but an own-context ask (notes, thesis, resume, friends, life, steps, 'my') gets no country question", () => {
  for (const t of [
    "find my masters notes", "find friends in masters", "find a good masters thesis topic", "I am doing btech, any courses for resume",
    "tell me about the courses in my masters", "I want to do masters, list the steps", "show me undergrad life",
    "tips for my masters thesis in computer science",
  ]) assert.equal(programmeCountryChoice(t), undefined, t);
  for (const t of ["show me masters", "btech colleges", "I want to do my masters in computer science", "mujhe masters ke liye university dikhao", "find mba programs"]) {
    assert.ok(programmeCountryChoice(t), t);
  }
});
