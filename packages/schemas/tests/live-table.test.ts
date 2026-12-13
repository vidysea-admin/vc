import assert from "node:assert/strict";
import { test } from "node:test";
import { AnonymousTurnResponseSchema, ThreadTurnSchema, TurnRequestSchema, TurnResponseSchema } from "../src/student-api.js";

const response = { state: "ok", claims: [], sources: [] };
const accepts = (liveTable: unknown) => TurnResponseSchema.safeParse({ ...response, profileFactsUsed: [], liveTable }).success;
const shortlist = { kind: "shortlist", rows: [["B.Sc Physics", "Sample University"], ["B.Tech (Engineering)", "Other College"]] };
const categories = { kind: "categories", rows: [["Area A", "fit score 92.25"], ["Area B", "fit band: Very high"], ["Area C", "fit score unavailable"]] };

test("T-055.12 only signed replies accept the two bounded live table shapes", () => {
  for (const table of [shortlist, categories, { kind: "shortlist", rows: Array.from({ length: 10 }, () => ["x".repeat(160), "विश्वविद्यालय"]) }]) {
    assert.equal(accepts(table), true);
    assert.equal(AnonymousTurnResponseSchema.safeParse({ ...response, liveTable: table }).success, false);
    assert.equal(TurnRequestSchema.safeParse({ text: "Show my shortlist", liveTable: table }).success, false);
    assert.equal(ThreadTurnSchema.safeParse({ role: "assistant", turnId: "one", channel: "text", text: "", at: "2026-12-13T00:00:00Z", liveTable: table }).success, false);
  }
  for (const table of [
    null, [], { ...shortlist, kind: "profile" }, { ...shortlist, url: "https://example.test" },
    ...[[], [["one"]], [["one", "two", "extra"]], [[1, "two"]], Array(11).fill(["one", "two"])].map(rows => ({ ...shortlist, rows })),
  ]) assert.equal(accepts(table), false, JSON.stringify(table));
});

test("T-055.12 both cells require complete plain text, category detail has a closed vocabulary", () => {
  for (const cell of ["", " ", "z".repeat(161), "a\nb", "a\tb", "a\u0000b", "a\u007fb", "a\u202eb", "a\u2028b",
    "<svg>", "https://example.test", "//example.test", "www.example.test", "example.test", "B.Sc.example", "javascript:alert(1)", "a@school.org", "Part…", "Part..."]) {
    for (const row of [[cell, "University"], ["Programme", cell]]) assert.equal(accepts({ ...shortlist, rows: [row] }), false, JSON.stringify(row));
    assert.equal(accepts({ ...categories, rows: [[cell, "fit score 0"]] }), false, JSON.stringify(cell));
  }
  for (const fit of ["92", "fit score 101", "fit score 2%", "fit score 1e2", "fit score 0\n", "fit band: Gold", "fit band: High fit", "fit score 8 (bonus)"]) {
    assert.equal(accepts({ ...categories, rows: [["Area", fit]] }), false, fit);
  }
});
