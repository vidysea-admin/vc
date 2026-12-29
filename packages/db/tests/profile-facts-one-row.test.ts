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
