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
