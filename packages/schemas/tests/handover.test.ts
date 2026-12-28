/** 28 Dec, feature 21: the handover bodies, the move table and the honest texts. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HANDOVER_LANGS, HANDOVER_MOVES, HANDOVER_PART_KEYS, HANDOVER_PART_LIMITS, HANDOVER_REPLY_MAX, HANDOVER_STATUSES, HANDOVER_TEXTS,
  HandoverCreateBodySchema, HandoverReplyBodySchema, handoverTexts,
} from "../src/index.js";

const KEY = "k".repeat(20);
const OWNER = "0123456789abcdef";

test("a create body takes known parts within their limits and nothing else", () => {
  assert.ok(HandoverCreateBodySchema.safeParse({ requestKey: KEY, owner: OWNER, parts: [{ key: "question", value: " Which course? " }] }).success);
  const trimmed = HandoverCreateBodySchema.parse({ requestKey: KEY, owner: OWNER, parts: [{ key: "goal", value: "  doctor " }] });
  assert.equal(trimmed.parts[0]!.value, "doctor");
  const bad = [
    { requestKey: KEY, owner: OWNER, parts: [] },
    { requestKey: "short", owner: OWNER, parts: [{ key: "goal", value: "x" }] },
    { requestKey: KEY, owner: OWNER, parts: [{ key: "phone", value: "9999999999" }] },
    { requestKey: KEY, owner: OWNER, parts: [{ key: "goal", value: "x" }, { key: "goal", value: "y" }] },
    { requestKey: KEY, owner: OWNER, parts: [{ key: "goal", value: "x".repeat(HANDOVER_PART_LIMITS.goal + 1) }] },
    { requestKey: KEY, owner: OWNER, parts: [{ key: "goal", value: "   " }] },
    { requestKey: KEY, owner: OWNER, parts: [{ key: "goal", value: "x" }], studentId: "stu-1" },
    { requestKey: KEY, owner: OWNER, parts: [{ key: "goal", value: "x", extra: 1 }] },
  ];
  bad.push({ requestKey: KEY, parts: [{ key: "goal", value: "x" }] }, { requestKey: KEY, owner: "ABCDEF0123456789", parts: [{ key: "goal", value: "x" }] }, { requestKey: KEY, owner: "0123", parts: [{ key: "goal", value: "x" }] }); // 28 Dec: the owner tag is required, 16 lower-case hex
  for (const b of bad) assert.equal(HandoverCreateBodySchema.safeParse(b).success, false, JSON.stringify(b));
});

test("a reply is plain text within its limit", () => {
  assert.ok(HandoverReplyBodySchema.safeParse({ text: "Hello" }).success);
  assert.equal(HandoverReplyBodySchema.safeParse({ text: "" }).success, false);
  assert.equal(HandoverReplyBodySchema.safeParse({ text: "x".repeat(HANDOVER_REPLY_MAX + 1) }).success, false);
});

test("the move table never lets a student answer and never moves out of a finished state", () => {
  for (const [to, m] of Object.entries(HANDOVER_MOVES)) {
    if (m.by === "student") assert.equal(to, "withdrawn");
    for (const from of m.from) assert.ok(!["closed", "withdrawn"].includes(from), `${to} from ${from}`);
  }
  assert.ok(!(HANDOVER_MOVES.withdrawn.from as readonly string[]).includes("replied"));
});

test("every language has every text, never promises a time and always says a person reads it", () => {
  for (const lang of HANDOVER_LANGS) {
    const t = HANDOVER_TEXTS[lang];
    assert.deepEqual(Object.keys(t.status).sort(), [...HANDOVER_STATUSES].sort());
    assert.deepEqual(Object.keys(t.partLabels).sort(), [...HANDOVER_PART_KEYS].sort());
    const all = JSON.stringify(t);
    assert.ok(!/\b\d+\s*(hours?|minutes?|days?|ghante|din)\b|24\s*x\s*7|jald hi|soon|turant|जल्द/i.test(all), `${lang}: promises a time`);
    assert.ok(!all.includes("—") && !all.includes("–"), `${lang}: long dash`);
    for (const s of Object.values(t.status)) assert.ok(s.length > 5);
  }
  assert.match(HANDOVER_TEXTS.en.status.sent, /person will read/);
  assert.match(HANDOVER_TEXTS.en.notShared, /phone/);
  assert.equal(handoverTexts("fr"), HANDOVER_TEXTS.en);
  assert.equal(handoverTexts("hi"), HANDOVER_TEXTS.hi);
});

test("28 Dec: every language has an urgent label and the not-shared line says what we do not add", () => {
  for (const l of ["en", "hi-Latn", "hi"] as const) {
    assert.ok(HANDOVER_TEXTS[l].urgentLabel.length > 0);
    assert.ok(HANDOVER_TEXTS[l].notShared.length > 20);
  }
});
