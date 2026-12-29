import assert from "node:assert/strict";
import { test } from "node:test";
import { decideProfileFact, listProfileFacts, proposeProfileFact, tenantScopedDb } from "../src/index.js";
import { createFakeDb } from "./fakes.js";

// 29 Dec: S-29 showed "robotics club" and "school robotics club", and "coding club" twice. One meaning is one visible row.
const studentId = "synthetic-student";
let clock = Date.parse("2024-06-01T00:00:00Z");
const tick = () => new Date((clock += 1000));
const site = () => tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
type Site = ReturnType<typeof site>;

async function save(db: Site, key: string, value: string, extra: { additional?: boolean; replaces?: string } = {}) {
  const fact = await proposeProfileFact(db, { studentId, key, value, ...extra }, { now: tick() });
  assert.ok(fact, `proposed ${value}`);
  const ref = fact.pendingChange!;
  return decideProfileFact(db, { studentId, factId: fact.factId, action: "confirm", candidateId: ref.candidateId, expectedVersion: ref.version, value: ref.value }, { now: tick() });
}
const shown = async (db: Site) => (await listProfileFacts(db, { studentId })).map(r => r.value).sort();

test("two waiting wordings of one activity end as one saved row", async () => {
  const db = site();
  const a = await proposeProfileFact(db, { studentId, key: "extracurricular", value: "school robotics club", additional: true }, { now: tick() });
  const b = await proposeProfileFact(db, { studentId, key: "extracurricular", value: "robotics club", additional: true }, { now: tick() });
  assert.ok(a && b);
  for (const f of [a, b]) {
    const ref = f.pendingChange!;
    await decideProfileFact(db, { studentId, factId: f.factId, action: "confirm", candidateId: ref.candidateId, expectedVersion: ref.version, value: ref.value }, { now: tick() }).catch(() => undefined);
  }
  assert.equal((await shown(db)).length, 1);
});

test("a second wording under a sister key of the same list is one row", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular_activity", "the Robotics Club");
  assert.equal((await shown(db)).length, 1);
});

test("a correction that lands on a saved value ends with one row, and a different activity stays", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular", "coding club", { additional: true });
  await save(db, "extracurricular", "debate society", { additional: true });
  await save(db, "extracurricular", "coding club", { additional: true, replaces: "robotics club" });
  assert.deepEqual(await shown(db), ["coding club", "debate society"]);
});

test("the same correction between rows that were never flagged additional is one row", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular_activity", "coding club");
  await save(db, "extracurricular", "coding club", { replaces: "robotics club" });
  assert.deepEqual(await shown(db), ["coding club"]);
});

test("two really different activities stay two rows", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular", "coding club", { additional: true });
  assert.equal((await shown(db)).length, 2);
});

// 29 Dec (S-28): six waiting points for one meaning. One meaning waits once, whatever the field is called.
const waiting = async (db: Site) => (await listProfileFacts(db, { studentId })).filter(r => r.status === "proposed" || r.pendingChange !== undefined);

test("the same value under sister field names waits once", async () => {
  const db = site();
  for (const key of ["interest", "interest_area", "subject_interest", "Interests"]) await proposeProfileFact(db, { studentId, key, value: "Computers" }, { now: tick() });
  for (const key of ["stream", "study_plan"]) await proposeProfileFact(db, { studentId, key, value: "science" }, { now: tick() });
  assert.equal((await waiting(db)).length, 2, JSON.stringify((await waiting(db)).map(r => [r.key, r.value])));
});

test("a saved detail is not offered again under a sister name, a different value still is", async () => {
  const db = site();
  await save(db, "stream", "science");
  const again = await proposeProfileFact(db, { studentId, key: "study_plan", value: "Science" }, { now: tick() });
  assert.ok(again);
  assert.equal((await waiting(db)).length, 0, "nothing is offered");
  await proposeProfileFact(db, { studentId, key: "study_plan", value: "commerce" }, { now: tick() });
  const w = await waiting(db);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.pendingChange?.value, "commerce");
});

test("two different interests under sister names stay two", async () => {
  const db = site();
  await proposeProfileFact(db, { studentId, key: "interest", value: "computers" }, { now: tick() });
  await proposeProfileFact(db, { studentId, key: "interest_area", value: "music" }, { now: tick() });
  assert.equal((await waiting(db)).length, 2);
});

test("old waiting points under sister names are shown once, nothing is deleted", async () => {
  const fake = createFakeDb().db, db = tenantScopedDb(fake, "pathlynks-preprod");
  // rows as an older build wrote them: one waiting row per sister name
  for (const [key, value] of [["stream", "science"], ["study_plan", "science"], ["interest", "computers"], ["interest_area", "computers"], ["interest_area", "music"]] as const) {
    await db.collection("profile_facts").insertOne({ _id: `${key}-${value}`, factId: `${key}-${value}`, studentId, key, value, status: "proposed", source: "chat", proposedAt: new Date(clock += 1000).toISOString(),
      pendingChange: { candidateId: `c-${key}-${value}`, version: "v1", value, proposedAt: new Date(clock).toISOString() } } as never);
  }
  const rows = await listProfileFacts(db, { studentId });
  assert.deepEqual(rows.map(r => r.value).sort(), ["computers", "music", "science"]);
  assert.equal(await db.collection("profile_facts").countDocuments({ studentId } as never), 5, "every stored row stays");
});

// 29 Dec (review fix A to C): a detail forgotten, rejected or corrected must not come back from a hidden twin.
async function seed(db: Site, key: string, value: string, status: "confirmed" | "proposed", extra: Record<string, unknown> = {}) {
  const id = `${key}-${value}-${status}`;
  await db.collection("profile_facts").insertOne({ _id: id, factId: id, studentId, key, value, status, source: "chat", proposedAt: new Date(clock += 1000).toISOString(),
    ...(status === "confirmed" ? { decidedAt: new Date(clock).toISOString() } : { pendingChange: { candidateId: `c-${id}`, version: "v1", value, proposedAt: new Date(clock).toISOString() } }), ...extra } as never);
  return id;
}
const stored = async (db: Site) => (await db.collection("profile_facts").find({ studentId } as never).toArray()).map(r => `${r.key}=${r.value}`).sort();

test("A: forgetting the shown row also removes its hidden twins, other values stay", async () => {
  const db = site();
  const shownId = await seed(db, "interest", "computers", "confirmed");
  await seed(db, "interest_area", "Computers!", "confirmed");
  await seed(db, "subject_interest", "computers", "proposed");
  await seed(db, "interest", "music", "confirmed", { additional: true });
  await decideProfileFact(db, { studentId, factId: shownId, action: "erase" }, { now: tick() });
  assert.deepEqual(await stored(db), ["interest=music"]);
  assert.deepEqual(await shown(db), ["music"]);
});

test("A: forgetting a stream also removes the same stream under a sister name, a different value stays", async () => {
  const db = site();
  const id = await seed(db, "stream", "science", "confirmed");
  await seed(db, "study_plan", "science", "proposed");
  await seed(db, "preferred_stream", "commerce", "proposed");
  await decideProfileFact(db, { studentId, factId: id, action: "erase" }, { now: tick() });
  assert.deepEqual(await stored(db), ["preferred_stream=commerce"]);
});

test("A: a rejected offer removes its waiting twins but never a saved row", async () => {
  const db = site();
  await seed(db, "interest", "computers", "confirmed");
  const w = await seed(db, "subject_interest", "robotics", "proposed");
  await seed(db, "interest_area", "Robotics", "proposed");
  const row = (await listProfileFacts(db, { studentId })).find(r => r.value.toLowerCase() === "robotics")!;
  await decideProfileFact(db, { studentId, factId: row.factId, action: "reject", candidateId: row.pendingChange!.candidateId, expectedVersion: row.pendingChange!.version, value: row.value }, { now: tick() });
  assert.deepEqual(await stored(db), ["interest=computers"]);
  assert.ok(w);
});

test("A: a correction leaves one row with the new value and no twin of the old one", async () => {
  const db = site();
  const id = await seed(db, "stream", "science", "confirmed");
  await seed(db, "study_plan", "Science", "confirmed");
  await seed(db, "academic_stream", "arts", "confirmed");
  await decideProfileFact(db, { studentId, factId: id, action: "correct", value: "commerce" }, { now: tick() });
  assert.deepEqual(await stored(db), ["academic_stream=arts", "stream=commerce"]);
  assert.deepEqual(await shown(db), ["arts", "commerce"].filter(v => v !== "arts" || true).sort());
});

test("A: forgetting a saved row clears a twin's offer of the same value without touching its saved value", async () => {
  const db = site();
  const id = await seed(db, "stream", "science", "confirmed");
  const other = await seed(db, "study_plan", "arts", "confirmed", { pendingChange: { candidateId: "x", version: "v", value: "science", proposedAt: new Date().toISOString() } });
  await decideProfileFact(db, { studentId, factId: id, action: "erase" }, { now: tick() });
  const row = await db.collection("profile_facts").findOne({ _id: other, studentId } as never) as { value: string; pendingChange?: unknown };
  assert.equal(row.value, "arts");
  assert.equal(row.pendingChange, undefined);
});

test("B: a sister key with another value changes the saved row, it does not make a second one", async () => {
  const db = site();
  await save(db, "stream", "science");
  const w = await proposeProfileFact(db, { studentId, key: "study_plan", value: "commerce" }, { now: tick() });
  assert.ok(w);
  assert.equal(w.key, "stream");
  assert.equal(w.value, "science");
  assert.equal(w.pendingChange?.value, "commerce");
  assert.equal((await stored(db)).length, 1);
  const back = await save(db, "stream", "arts");
  assert.ok(back);
});

test("review 2: a liked subject is no change of the saved major, another major is", async () => {
  const db = site();
  await save(db, "intended_major", "computer science");
  for (const key of ["preferred_subject", "subject_to_study", "course_of_study"]) {
    const f = await proposeProfileFact(db, { studentId, key, value: "maths" }, { now: tick() });
    const major = (await listProfileFacts(db, { studentId })).find(r => r.key === "intended_major")!;
    assert.equal(major.value, "computer science", key);
    assert.equal(major.pendingChange, undefined, key);
    if (f) await decideProfileFact(db, { studentId, factId: f.factId, action: "erase" }, { now: tick() });
  }
  await proposeProfileFact(db, { studentId, key: "field_of_study", value: "biotechnology" }, { now: tick() });
  const rows = await listProfileFacts(db, { studentId });
  assert.deepEqual(rows.map(r => [r.value, r.pendingChange?.value]), [["computer science", "biotechnology"]]);
});

test("C: a waiting twin never hides the saved row", async () => {
  const db = site();
  await seed(db, "interest", "computers", "confirmed");
  await seed(db, "interest_area", "Computers!", "proposed", { proposedAt: new Date(clock += 5000).toISOString() });
  const rows = await listProfileFacts(db, { studentId });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.status, "confirmed");
  assert.equal(rows[0]!.key, "interest");
});
