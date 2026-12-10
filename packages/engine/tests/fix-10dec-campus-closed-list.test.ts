// Bucket-B (b), 10 Dec: "IIT Rahul ki fees" came back as "IIT Rahul's fees": any Title-case word after the college was read as its campus,
// so a person's name was echoed. A campus now comes only from a closed list of real campus places.
import { test } from "node:test";
import assert from "node:assert/strict";
import { namedFeeFallback } from "../src/tools/catalog.js";

test("a known campus is kept", () => {
  for (const [q, want] of [["IIT Bombay hostel fees kitni hai?", "IIT Bombay"], ["What is the hostel fee at NIT Trichy?", "NIT Trichy"],
    ["What are the hostel charges at BITS Pilani?", "BITS Pilani"], ["IIT Delhi fees?", "IIT Delhi"], ["AIIMS Rishikesh ki fees kitni hai?", "AIIMS Rishikesh"]] as const) {
    assert.ok(namedFeeFallback(q, "en")?.message.includes(`${want}'s fees`), q);
  }
});

test("a person's name or any other word after the college is never echoed", () => {
  for (const q of ["IIT Rahul ki fees kitni hai?", "IIT Priya hostel fees?", "NIT Sharma ji ki fees", "Amity Rohan ki fees kitni hai?", "IIT Abhi fees batao"]) {
    const r = namedFeeFallback(q, "hi-Latn");
    assert.ok(r, q);
    // "Abhi" is also an ordinary Hinglish word ("abhi ki fees" = the current fee) in the fixed text, so check it as a campus.
    assert.doesNotMatch(r.message, /Rahul|Priya|Sharma|Rohan|(?:IIT|NIT|Amity) Abhi/u, q);
  }
});

test("review: places that are also given names (Kalyani, Una) are never echoed", () => {
  for (const q of ["IIT Kalyani ki fees kitni hai?", "IIT Una fees"]) {
    const out = namedFeeFallback(q, "hi-Latn");
    if (out) assert.doesNotMatch(out.message, /Kalyani|Una\b/u, q);
  }
});
