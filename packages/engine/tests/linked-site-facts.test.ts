/**
 * unified-history (unit E): the other site's read-only status as fixed facts. Invented rows; fake ports only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readLinkedSiteFacts } from "../src/index.js";

const ok = <T>(data: T) => Promise.resolve({ status: "ok" as const, data });
const down = () => Promise.resolve({ status: "unavailable" as const });

function plPort(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const port = {
    getStudentProfile: () => down(),
    getCompareList: () => down(),
    getSavedCareers: (id: string) => { calls.push(`careers:${id}`); return ok([{ career_name: "Marine Biologist", student_id: "leak-1" }, { career_name: "Geneticist" }]); },
    getAssessmentStatus: (id: string) => { calls.push(`assessment:${id}`); return ok({ status: "in_progress", completed: 1, inProgress: 2, reportsAvailable: 1, totalResponses: 3, report: "FULL REPORT BODY" }); },
    ...over,
  };
  return { port: port as never, calls };
}

test("linked PathLynks: assessment status and saved careers become fixed facts, read with the linked subject only", async () => {
  const { port, calls } = plPort();
  const facts = await readLinkedSiteFacts({ pathlynks: port }, "pl-student-7001");
  assert.deepEqual(facts.map((f) => [f.key, f.source]), [["PathLynks assessment status", "pathlynks"], ["PathLynks saved careers", "pathlynks"]]);
  assert.match(facts[0]!.value, /in progress, 1 completed, 2 in progress/);
  assert.equal(facts[1]!.value, "Marine Biologist; Geneticist");
  assert.deepEqual(calls, ["assessment:pl-student-7001", "careers:pl-student-7001"]);
  const all = JSON.stringify(facts);
  assert.doesNotMatch(all, /FULL REPORT BODY|leak-1/, "no report body and no id column is carried");
});

test("linked assessments omit conflicting or free-text status data while keeping unrelated saved careers", async () => {
  for (const row of [
    { status: "completed", completed: 1, inProgress: 1 },
    { status: "in_progress", completed: 1, inProgress: 2, totalResponses: 4 },
    { status: "none", completed: 1, inProgress: 0 },
    { status: "completed", completed: "private report", inProgress: 0 },
    { status: "private report", completed: 3, inProgress: 0 },
    { status: "in_progress", completed: -1, inProgress: 1 },
  ]) {
    const { port } = plPort({ getAssessmentStatus: () => ok(row) });
    const facts = await readLinkedSiteFacts({ pathlynks: port }, "pl-student-7001");
    assert.deepEqual(facts.map(f => f.key), ["PathLynks saved careers"]);
  }
});

test("linked assessments preserve a verified zero without turning it into a missing result", async () => {
  const { port } = plPort({ getAssessmentStatus: () => ok({ status: "none", completed: 0, inProgress: 0, totalResponses: 0 }) });
  const facts = await readLinkedSiteFacts({ pathlynks: port }, "pl-student-7001");
  assert.equal(facts[0]?.value, "none, 0 completed, 0 in progress");
});

test("linked Vidysea: shortlist and journey maps become fixed facts", async () => {
  const vidysea = {
    getStudentProfile: async () => ({ ok: false }),
    getShortlistedProgrammes: async () => ({ ok: true, rows: [{ programme_name: "MSc Data Science", university_name: "Northgate University", programme_id: "p-1" }] }),
    getProfileAssessment: async () => ({ ok: false }),
    getJourneyMaps: async () => ({ ok: true, rows: [{ program_name: "MSc Data Science", university_name: "Northgate University", milestones_total: 10, milestones_completed: 4, item_id: "j-1" }] }),
  } as never;
  const facts = await readLinkedSiteFacts({ vidysea }, "11111111-aaaa-bbbb-cccc-000000000001");
  assert.deepEqual(facts.map((f) => f.key), ["Vidysea shortlisted programmes", "Vidysea journey maps"]);
  assert.match(facts[0]!.value, /MSc Data Science/);
  assert.match(facts[0]!.value, /Northgate University/);
  assert.doesNotMatch(facts[0]!.value, /p-1/);
  assert.equal(facts[1]!.value, "MSc Data Science at Northgate University (4 of 10 milestones done)");
});

test("a failing, slow or throwing read drops only its own fact and never throws", async () => {
  const { port } = plPort({
    getSavedCareers: () => Promise.reject(new Error("db down host=internal")),
    getAssessmentStatus: () => new Promise(() => undefined),
  });
  const facts = await readLinkedSiteFacts({ pathlynks: port, pathlynksTimeoutMs: 20 }, "pl-student-7001");
  assert.deepEqual(facts, []);
  const { port: p2 } = plPort({ getSavedCareers: () => down() });
  assert.deepEqual((await readLinkedSiteFacts({ pathlynks: p2 }, "pl-student-7001")).map((f) => f.key), ["PathLynks assessment status"]);
});

test("no subject or no runtime reads nothing", async () => {
  const { port, calls } = plPort();
  assert.deepEqual(await readLinkedSiteFacts({ pathlynks: port }, ""), []);
  assert.deepEqual(await readLinkedSiteFacts({}, "pl-student-7001"), []);
  assert.deepEqual(calls, []);
});

test("hanging reads cost the turn at most the one overall deadline, and a read that did answer still counts", async () => {
  const hang = () => new Promise<never>(() => undefined);
  const { port } = plPort({ getSavedCareers: hang });
  const vidysea = {
    getStudentProfile: async () => ({ ok: false }),
    getShortlistedProgrammes: hang,
    getProfileAssessment: async () => ({ ok: false }),
    getJourneyMaps: hang,
  } as never;
  const t0 = Date.now();
  const facts = await readLinkedSiteFacts({ pathlynks: port, vidysea }, "pl-student-7001"); // default per-read timeout is 5 s: the overall cap is 2.5 s
  const took = Date.now() - t0;
  assert.ok(took < 3200, `took ${took} ms`);
  assert.ok(took >= 2300, `the deadline, not an early exit: ${took} ms`);
  assert.deepEqual(facts.map((f) => f.key), ["PathLynks assessment status"]);
});

test("the reads run together, not one after another", async () => {
  const slow = (v: unknown) => new Promise((r) => setTimeout(() => r(v), 300));
  const { port } = plPort({ getSavedCareers: () => slow({ status: "ok", data: [{ career_name: "Geneticist" }] }), getAssessmentStatus: () => slow({ status: "ok", data: { status: "done", completed: 1, inProgress: 0 } }) });
  const t0 = Date.now();
  const facts = await readLinkedSiteFacts({ pathlynks: port }, "pl-student-7001");
  assert.equal(facts.length, 2);
  assert.ok(Date.now() - t0 < 550);
});
