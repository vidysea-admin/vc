/** 28 Dec, feature 21: the documents of the handover paths stay equal to the routes that serve them. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { HANDOVER_STUDENT_API } from "../src/openapi.js";
import { HANDOVER_STUDENT_ROUTES } from "../src/handover.js";
import { API_ROUTES } from "../src/server.js";

test("the student handover document equals the student handover routes, in both directions", () => {
  const doc: string[] = [];
  for (const [path, ops] of Object.entries(HANDOVER_STUDENT_API.paths)) for (const [m, op] of Object.entries(ops as Record<string, { "x-roles": string[] }>)) {
    assert.deepEqual(op["x-roles"], ["student"]);
    doc.push(`${m.toUpperCase()} ${path}`);
  }
  assert.deepEqual(HANDOVER_STUDENT_ROUTES.map((r) => `${r.method} ${r.path}`).sort(), doc.sort());
});

test("the counsellor handover routes are in the route table for counsellor and admin only, and the student ones are not", () => {
  const mine = API_ROUTES.filter((r) => r.path.startsWith("/v1/handover/"));
  assert.equal(mine.length, 5);
  for (const r of mine) assert.deepEqual([...(r.roles as readonly string[])], ["counsellor", "admin"]);
  assert.ok(!API_ROUTES.some((r) => r.path.includes("/handover") && r.path.startsWith("/v1/students/")));
});

test("28 Dec: the create body document requires the owner tag, 16 lower-case hex", () => {
  const post = (HANDOVER_STUDENT_API.paths as any)["/v1/students/{studentId}/handover/requests"].post;
  const schema = post.requestBody.content["application/json"].schema;
  assert.ok(schema.required.includes("owner"));
  assert.equal(schema.properties.owner.pattern, "^[0-9a-f]{16}$");
});
