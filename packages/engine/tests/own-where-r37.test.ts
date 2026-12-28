// r37 P0 (15 Dec): a signed-in "where do I upload my documents?" (Vidysea) fell to the model, and "where can I see my report?" (PathLynks)
// got "I don't know that page yet". Navigation cues (OWN_WHERE in tools/catalog.ts) now name the site's own page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { isOpenCommand, isUploadAsk, openableTools, pageToOpen, toolLocation } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
const ask = async (tenantId: string, text: string) => (await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts: [], revision: "r1" } } as never)).response;
const guest = async (publicPartner: string, text: string) => (await runStudentTurn(deps, { mode: "anonymous", publicPartner, text } as never)).response;
const sameName = (all: readonly { label: string; link: string }[], label: string): string[] => all.filter((t) => t.label === label).map((t) => t.link);

test("r37: Vidysea signed-in documents asks name the Documents page", async () => {
  for (const q of ["Where do I upload my documents?", "where can i upload documents", "Where are my documents?", "where can I see my uploaded documents", "documents kahan upload karu?", "दस्तावेज़ कहाँ अपलोड करूँ?"]) {
    const r = await ask("vidysea-dev", q);
    assert.match(r.message ?? "", /documents/i, q);
    assert.doesNotMatch(r.message ?? "", /Germany charge no tuition|I don't know that page/i, q);
    assert.ok((r.sources ?? []).some((s) => /document/i.test(`${s.title} ${s.url ?? ""}`)), q);
  }
});

test("r37: PathLynks signed-in report asks name My Report", async () => {
  for (const q of ["where can I see my report", "Where is my assessment report?", "where are my reports", "meri report kahan hai?"]) {
    const r = await ask("pathlynks-preprod", q);
    assert.doesNotMatch(r.message ?? "", /I don't know that page yet|Germany charge no tuition/i, q);
    assert.match(`${r.message} ${(r.sources ?? []).map((s) => s.url ?? "").join(" ")}`, /my-report|My Report/i, q);
  }
});

test("r37: a documents-needed question is not a page ask", async () => {
  const r = await ask("vidysea-dev", "What documents do I need to apply?");
  assert.ok(!(r.sources ?? []).some((s) => /\/student\/documents|Documents page/i.test(`${s.title} ${s.url ?? ""}`)) || /need|require/i.test(r.message ?? ""));
});

// ---------------------------------------------------------------------------
// 23 Dec (live on Vidysea dev, signed in): "where can I upload my transcript?" got general advice and no page, "open Document Vault" was refused as
// off-topic. The chat names Vidysea's own documents page and opens it; it never asks for the file and never says one was uploaded.
const DOCS_PATH = "/student/journey-details?section=documents";
const UPLOAD_ASKS = [
  "where can I upload my transcript?", "Where do I upload my marksheet", "where should I submit my passport?", "where can I upload my SOP?", "where to upload my 12th marksheet",
  // 29 Dec (S-26): "can I upload my LOR here?" asks whether; it is answered first and the vault is a button (see the test at the end)
  "Where can I upload my transcripts and passport?", "I want to upload my passport",
  "mera marksheet kahan upload karu", "apna passport kahan upload karna hai?", "main apni SOP kahan upload karun", "transcript kahan upload hoga?",
  "मेरी मार्कशीट कहाँ अपलोड करूँ?", "मैं अपना पासपोर्ट कहाँ अपलोड करूं", "अपना SOP कहाँ अपलोड करना है?",
];
const VAULT_OPENS = ["open Document Vault", "Open the document vault please", "take me to Document Vault", "document vault kholo", "डॉक्यूमेंट वॉल्ट खोलो"];
const NO_FILE_TALK = /(?:send|share|attach|upload) (?:it|the file|your file|them) (?:here|to me|in (?:this|the) chat)|(?:has|have) been uploaded|I (?:have )?uploaded/i;

test("23 Dec: an upload ask and 'open Document Vault' open Vidysea's documents page, in three languages", async () => {
  for (const q of [...UPLOAD_ASKS, ...VAULT_OPENS]) {
    const r = await ask("vidysea-dev", q);
    assert.equal(r.state, "ok", q);
    assert.match(r.message ?? "", /Document Vault/, q);
    assert.equal(r.hostAction?.type, "open", q);
    assert.ok(r.hostAction?.url.endsWith(DOCS_PATH), `${q}: ${r.hostAction?.url}`);
    assert.doesNotMatch(r.message ?? "", NO_FILE_TALK, q);
  }
});

test("23 Dec: a guest is told the same place and that it needs the sign-in; the page is not opened for them", async () => {
  for (const q of [...UPLOAD_ASKS, ...VAULT_OPENS]) {
    const r = await guest("vidysea-dev", q);
    assert.equal(r.state, "ok", q);
    assert.match(r.message ?? "", /Document Vault/, q);
    assert.match(r.message ?? "", /after sign-in|sign-in ke baad|साइन-इन के बाद/, q);
    assert.ok((r.sources ?? []).some((s) => (s.url ?? "").endsWith(DOCS_PATH)), q);
    assert.equal(r.hostAction, undefined, q);
  }
});

test("23 Dec: on PathLynks the same ask offers the way to Vidysea, signed in as the switch and for a guest as the page", async () => {
  for (const q of ["where can I upload my transcript?", "open Document Vault", "mera marksheet kahan upload karu", "मेरी मार्कशीट कहाँ अपलोड करूँ?"]) {
    const r = await ask("pathlynks-preprod", q);
    assert.match(r.message ?? "", /Document Vault/, q);
    assert.match(r.message ?? "", /Vidysea/, q);
    assert.equal(r.hostAction, undefined, q);
    assert.match(JSON.stringify(r.ui ?? []), /"vc_switch".*"destination":"vy_dashboard"/, q);
    assert.doesNotMatch(r.message ?? "", NO_FILE_TALK, q);
    const g = await guest("pathlynks-preprod", q);
    assert.match(g.message ?? "", /Document Vault/, q);
    assert.ok((g.sources ?? []).some((s) => (s.url ?? "").endsWith(DOCS_PATH)), q);
    assert.doesNotMatch(JSON.stringify(g.ui ?? []), /vc_switch/, q);
    // An unverified session gets no switch card, only the place.
    const held = (await runStudentTurn({ ...deps, blockPortalJourney: true }, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId: "pathlynks-preprod" }, threadId: "th-1", turnId: "tu-1", text: q, memory: { messages: [], facts: [], revision: "r1" } } as never)).response;
    assert.doesNotMatch(JSON.stringify(held.ui ?? []), /vc_switch/, q);
    assert.match(held.message ?? "", /Document Vault/, q);
  }
});

test("23 Dec (review): a wish or an order to upload one's own paper is the same ask", () => {
  for (const q of ["Upload a document", "I would like to upload my resume", "I have to upload my transcript", "I want to upload a document", "upload my document", "please upload my resume", "can you upload my transcript", "mujhe document upload karna hai", "डॉक्यूमेंट अपलोड करना है", "मुझे अपनी मार्कशीट अपलोड करनी है"]) {
    assert.equal(isUploadAsk(q), true, q);
    assert.equal(pageToOpen(q, "vidysea-dev")?.id, "documents", q);
  }
});

test("23 Dec: near misses are no upload ask", () => {
  for (const q of ["What documents do I need to apply?", "which documents are needed for a Germany visa", "where can I upload my activity", "where do I submit my application", "is my transcript good enough for Canada",
    "how do I write my SOP", "SOP checker", "where can my friend upload his transcript", "what happens after I upload my transcript?", "how do I upload my passport", "मुझे कौन से दस्तावेज़ चाहिए?", "transcript kya hota hai"]) {
    assert.equal(isUploadAsk(q), false, q);
    assert.notEqual(pageToOpen(q, "vidysea-dev")?.id, "documents", q);
  }
});

test("23 Dec: 'open <any page the site has>' names that page, by its own name, on both sites", () => {
  for (const partner of ["vidysea-dev", "pathlynks-preprod"]) {
    const site = partner === "vidysea-dev" ? "vidysea" : "pathlynks";
    const pages = openableTools(site);
    assert.ok(pages.length > 10, site);
    for (const t of pages) {
      for (const q of [`open ${t.label}`, `Open the ${t.label} page`, `take me to ${t.label.toLowerCase()}`, `${t.label} kholo`]) {
        const got = toolLocation(q, partner);
        assert.ok(got !== undefined, `${partner}: ${q}`);
        assert.equal(got.link, sameName(pages, t.label).includes(got.link) ? got.link : t.link, `${partner}: ${q}`);
        assert.equal(isOpenCommand(q), true, q);
      }
    }
  }
  for (const q of ["open a bank account", "open the door", "open university courses", "open"]) assert.equal(toolLocation(q, "vidysea-dev"), undefined, q);
});

test("23 Dec review: a page answer is in the language of the ask, also when only one or two words of it are Hindi or Hinglish", async () => {
  for (const [partner, q, lang] of [["vidysea-dev", "Document Vault खोलो", "hi"], ["vidysea-dev", "passport kidhar upload karein", "hinglish"], ["vidysea-dev", "SOP kidhar upload kare", "hinglish"], ["vidysea-dev", "document vault kholo", "hinglish"], ["vidysea-dev", "open Document Vault", "en"],
    ["vidysea-dev", "where can I upload my transcript?", "en"], ["pathlynks-preprod", "Document Vault खोलो", "hi"], ["pathlynks-preprod", "document vault खोल दो", "hi"], ["pathlynks-preprod", "passport kidhar upload karein", "hinglish"], ["pathlynks-preprod", "open Document Vault", "en"]] as const) {
    for (const r of [await ask(partner, q), await guest(partner, q)]) {
      const text = r.message ?? "", label = `${partner}: ${q}: ${text}`;
      assert.equal(r.state, "ok", label);
      assert.match(text, /Document Vault/, label);
      assert.equal(/\p{Script=Devanagari}/u.test(text), lang === "hi", label);
      assert.equal(/\b(?:aapke|mein|karein|nahi)\b/.test(text), lang === "hinglish", label);
    }
  }
});

test("23 Dec (S-26): an upload ask that wants VC to check the papers gets the place and an honest line about files", async () => {
  for (const q of ["Can I upload my transcript here so you can check my documents?", "can I upload my marksheet for you to review?", "I want to upload my transcript so that you can check it", "where can I upload my passport and can you check it?"]) {
    assert.equal(isUploadAsk(q), true, q);
    const r = await ask("vidysea-dev", q);
    assert.match(r.message ?? "", /Document Vault/, q);
    assert.match(r.message ?? "", /can't open or check a file in this chat/, q);
    // 29 Dec (S-26): it asks WHETHER; the answer comes first and the page is a button, not opened by itself
    assert.match(r.message ?? "", /^Not in this chat; documents go into the Document Vault\./, q);
    assert.equal(r.hostAction, undefined, q);
    assert.ok(r.sources.some((x) => (x.url ?? "").endsWith(DOCS_PATH) || JSON.stringify(x).includes(DOCS_PATH)), q);
    assert.match((await ask("pathlynks-preprod", q)).message ?? "", /Document Vault[\s\S]*can't open or check a file in this chat/, q);
    assert.match((await guest("pathlynks-preprod", q)).message ?? "", /can't open or check a file in this chat/, q);
    assert.match((await guest("vidysea-dev", q)).message ?? "", /Document Vault[\s\S]*can't open or check a file in this chat/, q);
  }
  assert.doesNotMatch((await ask("vidysea-dev", "where can I upload my transcript?")).message ?? "", /can't open or check/);
  for (const q of ["can you check my documents for Canada?", "Can I upload my transcript so you can tell me if I get into Oxford?"]) assert.equal(isUploadAsk(q), false, q);
});

// 29 Dec (S-26 review): every ask WHETHER the chat takes a file is answered first and the vault is a button; an ask for the place or an order to open still opens it.
test("29 Dec (S-26): upload-here questions get the plain answer and a button, never an open; where/upload/open asks still open the vault", async () => {
  const here: [string, RegExp][] = [["Can I upload my transcript here?", /^Not in this chat;/u], ["can you read my marksheet if I upload it here", /^Not in this chat;/u],
    ["Can I upload my transcript here so you can check it? please", /^Not in this chat;/u], ["kya main yahan marksheet upload kar sakta/sakti hoon", /^Is chat mein nahi;/u],
    ["yahan upload kar du?", /^Is chat mein nahi;/u], ["क्या मैं यहाँ अपनी मार्कशीट अपलोड कर सकता/सकती हूँ", /^इस चैट में नहीं;/u]];
  for (const [q, lead] of here) {
    for (const r of [await ask("vidysea-dev", q), await guest("vidysea-dev", q)]) {
      assert.match(r.message ?? "", lead, q + ": " + r.message);
      assert.equal(r.hostAction, undefined, q);
    }
    assert.ok(((await ask("vidysea-dev", q)).sources ?? []).some((x) => JSON.stringify(x).includes(DOCS_PATH)), q + ": the vault is offered");
  }
  for (const q of ["where can I upload my transcript?", "upload my transcript", "open the document vault", "document vault kholo", "Document Vault खोलो"]) {
    const r = await ask("vidysea-dev", q);
    assert.ok(r.hostAction?.url.endsWith(DOCS_PATH), q + ": " + JSON.stringify(r.hostAction));
    assert.doesNotMatch(r.message ?? "", /^Not in this chat/u, q);
  }
});
