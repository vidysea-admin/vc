// Live 10 Dec (daace156, Vidysea dev guest): "Sydney ke rehne ka kharch kitna hai?" got "Kisi bhi city mein 8,000-35,000 rupees". The guest
// privacy judge masked the study destination "Sydney" as [CITY], so the model never saw it. A foreign study city from a closed list comes back
// in a destination slot; where the student lives or studies now stays masked, and so does every Indian city.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { GenerateRequest, LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, judgeGuestQuestionWithReason, keepJudgedCountries, restoreMaskedCountries } from "../src/student/graph.js";

function fakeJudge(masked: string): LlmProvider {
  return {
    kind: "mock",
    model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      return { verdict: "general", masked, reason: "masked_city" } as T;
    },
  };
}
const run = async (q: string, masked: string) => (await judgeGuestQuestionWithReason(fakeJudge(masked), "x", q)).verdict?.masked;

test("a foreign study city in a destination slot comes back", async () => {
  const back: [string, string, string][] = [
    ["Sydney ke rehne ka kharch kitna hai?", "[CITY] ke rehne ka kharch kitna hai?", "Sydney ke rehne ka kharch kitna hai?"],
    ["What is the cost of living in Melbourne?", "What is the cost of living in [CITY]?", "What is the cost of living in Melbourne?"],
    ["kya Toronto mein part time jobs milti hain?", "kya [CITY] mein part time jobs milti hain?", "kya Toronto mein part time jobs milti hain?"],
    ["best universities in London for MBA", "best universities in [CITY] for MBA", "best universities in London for MBA"],
    ["New York ke liye kitna budget chahiye", "[CITY] ke liye kitna budget chahiye", "New York ke liye kitna budget chahiye"],
    ["living cost in Sydney for students", "living cost in [CITY] for students", "living cost in Sydney for students"],
    ["Berlin ke kharche kitne hain", "[CITY] ke kharche kitne hain", "Berlin ke kharche kitne hain"],
    ["Fees for Dublin universities?", "Fees for [CITY] universities?", "Fees for Dublin universities?"],
    ["Sydney ke liye kitna budget?", "[CITY] ke liye kitna budget?", "Sydney ke liye kitna budget?"],
    ["Sydney ke colleges kaun se best hain?", "[CITY] ke colleges kaun se best hain?", "Sydney ke colleges kaun se best hain?"],
    ["सिडनी में रहने का खर्च कितना है?", "[CITY] में रहने का खर्च कितना है?", "सिडनी में रहने का खर्च कितना है?"],
  ];
  for (const [q, m, want] of back) assert.equal(await run(q, m), want, q);
});

test("where the guest lives or studies now stays masked, even in a foreign study city", async () => {
  const stays: [string, string][] = [
    ["I live in Sydney, which course should I take?", "I live in [CITY], which course should I take?"],
    ["Main Toronto mein rehta hoon, MBA kaise karu?", "Main [CITY] mein rehta hoon, MBA kaise karu?"],
    ["I am studying in London, can I switch course?", "I am studying in [CITY], can I switch course?"],
    ["I study in Melbourne, what next?", "I study in [CITY], what next?"],
    ["I am from Sydney, which course?", "I am from [CITY], which course?"],
    ["I am living in Berlin, cost of a masters?", "I am living in [CITY], cost of a masters?"],
    ["We are based in Dublin, any advice?", "We are based in [CITY], any advice?"],
    ["Main Sydney mein padhti hoon", "Main [CITY] mein padhti hoon"],
    ["मैं टोरंटो में रहता हूँ", "मैं [CITY] में रहता हूँ"],
    // Review A (10 Dec): presence, work, family and possession wording, in English and Hinglish.
    // Review A2: allow-list design. Any person word keeps the city masked, even a plain destination ask (a known, safe limit).
    ["I want to study in Vancouver", "I want to study in [CITY]"],
    ["here in London, what are the fees for a masters?", "here in [CITY], what are the fees for a masters?"],
    ["abhi Sydney mein, fees kitni hai?", "abhi [CITY] mein, fees kitni hai?"],
    ["Sydney mein job lagi hai, visa kaise?", "[CITY] mein job lagi hai, visa kaise?"],
    ["my uncle in Sydney, fees for MBA?", "my uncle in [CITY], fees for MBA?"],
    ["Our HQ is in London, fees?", "Our HQ is in [CITY], fees?"],
    ["I did my bachelors in London, want MBA in Canada", "I did my bachelors in [CITY], want MBA in Canada"],
    ["I li\u200Bve in Sydney, tuition fees?", "I li\u200Bve in [CITY], tuition fees?"],
    ["मैं सिडनी में \u092A\u095D\u0924\u093E हूँ, खर्च कितना है", "मैं [CITY] में \u092A\u095D\u0924\u093E हूँ, खर्च कितना है"],
    ["fees in Oxford Brookes", "fees in [CITY] Brookes"],
    ["I'm in Sydney right now, is it safe?", "I'm in [CITY] right now, is it safe?"],
    ["I am in Toronto now, want to study in Canada", "I am in [CITY] now, want to study in Canada"],
    ["abhi Sydney mein hoon, job chahiye", "abhi [CITY] mein hoon, job chahiye"],
    ["main Sydney mein hu, PR chahiye", "main [CITY] mein hu, PR chahiye"],
    ["hum Toronto mein hain, visa extend kaise kare", "hum [CITY] mein hain, visa extend kaise kare"],
    ["Sydney mein job karta hoon, masters fees kitni?", "[CITY] mein job karta hoon, masters fees kitni?"],
    ["I work in Dublin, can I switch to a masters?", "I work in [CITY], can I switch to a masters?"],
    ["I am working in Sydney, tax in Sydney?", "I am working in [CITY], tax in [CITY]?"],
    ["I settled in Melbourne last year, fees for MBA?", "I settled in [CITY] last year, fees for MBA?"],
    ["I moved to Berlin, how to get PR", "I moved to [CITY], how to get PR"],
    ["I was born in Paris, which course?", "I was born in [CITY], which course?"],
    ["my college in London has fees issue", "my college in [CITY] has fees issue"],
    ["I go to school in Sydney, which course after 12th?", "I go to school in [CITY], which course after 12th?"],
    ["I am a student in London, fees for masters?", "I am a student in [CITY], fees for masters?"],
    ["main Sydney mein padhai kar raha hoon", "main [CITY] mein padhai kar raha hoon"],
    ["my daughter studies in Sydney, fees for masters?", "my daughter studies in [CITY], fees for masters?"],
    ["My son is in Sydney, what are his rights", "My son is in [CITY], what are his rights"],
    ["my sister goes to college in Leeds", "my sister goes to college in [CITY]"],
    ["Sydney mein padhai ho rahi hai, fees?", "[CITY] mein padhai ho rahi hai, fees?"],
    ["Rome me ghar hai mera", "[CITY] me ghar hai mera"],
    ["I am from Sydney, living costs in Sydney?", "I am from [CITY], living costs in [CITY]?"],
    ["my friend Paris ke liye kharch", "my friend [CITY] ke liye kharch"],
    ["email to Paris Hilton about fees", "email to [CITY] Hilton about fees"],
  ];
  for (const [q, m] of stays) assert.equal(await run(q, m), m, q);
});

// Review round C (10 Dec, both blind reviewers): personal facts worded with words a deny-list missed. Under the allow-list every one stays masked.
test("review C repros: any word outside the cost vocabulary keeps the city masked", async () => {
  const qs = [
    "rent in Sydney, bro is there", "cost of living in London, sibling studies there", "Sydney mein rehne ka kharch, bhabhi",
    "सिडनी में रहने का खर्च, चाचा वहीं है", "Sydney mein rehne ka kharch, maine", "cost of living in Sydney, Im there",
    "cost of living in Sydney, i\u200Bm there", "cost of living in Sydney, grew up there", "rent in Sydney, relocating next week",
    "Sydney mein rehne ka kharch, wahan job mil gayi", "सिडनी में रहने का खर्च, मै वहां", "cost of living in Sydney, میں وہاں",
    "cost of living in Sydney, আমি ওখানে", "cost of living in Sydney. \u0406m there", "cost of living in Sydney, fianc\u00E9 is there",
    "Sydney ke rehne ka kharch, hometown hai", "Sydney ke liye nikal gaya", "Sydney ke liye apply kar diya", "jobs in Sydney, laid off",
    "rent in Sydney. got admit there", "Sydney mein padhai ka kharch, kal flight hai", "fees in Oxford brookes", "fees in Oxford, Brookes",
    "cost of living in Sydney vs Melbourne", "cost of living in Sydney, ive been there", "Sydney mein rehne ka kharch, job hai",
    "Toronto mein part time job milti hai?",
    // Review round D (10 Dec): statements built only from cost-question words ("I have to live / study in Sydney", "I get jobs there").
    "Sydney me rehne hai", "Sydney me padhne chahiye", "Sydney ke rehne hai", "सिडनी में रहने है", "Sydney me jobs milti hai",
    "Sydney ke colleges hai", "Sydney ke liye hai", "Sydney mein padhne ka kharch hai", "rent in Sydney hai", "jobs in Sydney ko",
    "rent in Sydney's", "Sydney Sydney ke rehne ka kharch kitna hai", "Sydney me rehne hai, kitna kharch", "jobs in Sydney",
    "Sydney ke liye nikal gaya, kitna kharch",
  ];
  for (const q of qs) {
    const m = q.replace(/Sydney|सिडनी|London|Oxford|Toronto/u, "[CITY]");
    assert.equal(restoreMaskedCountries(q, m), m, q);
  }
  // A [NAME] beside the city: the name word is not on the list either.
  assert.equal(restoreMaskedCountries("cost of living in Sydney, Rahul is there", "cost of living in [CITY], [NAME] is there", { tags: ["CITY", "NAME"] }), "cost of living in [CITY], [NAME] is there");
});

test("Indian cities, Dubai, names, two cities and non-place slots stay masked", async () => {
  const stays: [string, string][] = [
    ["Mumbai mein rehne ka kharch kitna hai?", "[CITY] mein rehne ka kharch kitna hai?"],
    ["Pune ke rehne ka kharch", "[CITY] ke rehne ka kharch"],
    ["Dubai ke rehne ka kharch kitna hai?", "[CITY] ke rehne ka kharch kitna hai?"],
    ["Sydney ke papa doctor hain", "[CITY] ke papa doctor hain"],
    ["Sydney Melbourne kharch", "[CITY] kharch"],
    ["My friend Sydney wants to study MBA", "My friend [CITY] wants to study MBA"],
    ["London School of Economics fees", "[CITY] School of Economics fees"],
  ];
  for (const [q, m] of stays) assert.equal(await run(q, m), m, q);
});

test("a [NAME] or [SCHOOL] slot never gets a city back", () => {
  const keep = () => true;
  assert.equal(restoreMaskedCountries("Sydney ke liye kharch", "[NAME] ke liye kharch", { tags: ["CITY", "NAME", "SCHOOL"], keep }), "[NAME] ke liye kharch");
  assert.equal(restoreMaskedCountries("in Sydney fees", "in [SCHOOL] fees", { tags: ["CITY", "NAME", "SCHOOL"], keep }), "in [SCHOOL] fees");
});

test("the live path (judge text kept, floor re-masked) gives the city back once, never a city written twice", () => {
  assert.equal(keepJudgedCountries("Sydney ke rehne ka kharch kitna hai?", "Sydney ke rehne ka kharch kitna hai?", "[CITY] ke rehne ka kharch kitna hai?"), "Sydney ke rehne ka kharch kitna hai?");
  assert.equal(keepJudgedCountries("Sydney ke rehne ka kharch kitna hai?", "[CITY] ke rehne ka kharch kitna hai?", "[CITY] ke rehne ka kharch kitna hai?"), "[CITY] ke rehne ka kharch kitna hai?");
  assert.equal(keepJudgedCountries("fees in Sydney or Sydney", "fees in Sydney or Sydney", "fees in [CITY] or [CITY]"), "fees in [CITY] or [CITY]");
});

test("countries still come back as before", async () => {
  assert.equal(await run("Australia ke liye IELTS kitna?", "[CITY] ke liye IELTS kitna?"), "Australia ke liye IELTS kitna?");
  assert.equal(await run("I live in Dubai, which course?", "I live in [CITY], which course?"), "I live in [CITY], which course?");
});
