// D-175/D-176: VC never reads sensitive PathLynks data. The schema guard runs on every PathLynks read, blocks
// everywhere (the privileged-role override does not skip it) and fails closed; no config can add a sensitive table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPathlynksPort, SENSITIVE_NAME_PATTERN, type PathlynksPortConfig, type PathlynksEvent } from "../src/index.js";
import { createFakePg, type FakeOptions } from "./fakes.js";

const TABLES = { profile: "users", savedCareers: "student_saved_careers", compareList: "student_career_compare", assessment: "assessment_response", userGrade: "user_grade", grade: "grade", careerOption: "career_option",
  categoryFit: "user_category_fitscore", categoryOption: "category_option", subcategoryFit: "user_subcategory_fitscore", subcategoryOption: "subcategory_option", traitScores: "student_trait_score_point", combinedReport: "combined_report_llm_data" };
const ALLOW = Object.values(TABLES);
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

function setup(fake: FakeOptions = {}, over: Partial<PathlynksPortConfig> = {}) {
  const h = createFakePg(fake);
  const events: PathlynksEvent[] = [];
  const port = createPathlynksPort({ allowedTables: ALLOW, tables: TABLES, connect: h.connect, onEvent: (e) => events.push(e), ...over });
  const data = () => h.statements.filter((q) => /^\s*SELECT\b/i.test(q.text) && !/vc_sensitive_guard|has_table_privilege/.test(q.text));
  const guard = () => h.statements.filter((q) => /vc_sensitive_guard/.test(q.text));
  return { h, port, events, data, guard };
}

test("pattern: sensitive names match, the real read-model names do not", () => {
  const re = new RegExp(SENSITIVE_NAME_PATTERN, "i");
  for (const n of ["cards", "saved_cards", "credit_cards", "cardnumber", "cardholder", "debitcard", "otps", "login_otps", "userotp", "emailotp", "UserOtp", "totp", "pins", "user_pins", "passcode", "pwd", "api_key", "apikey", "private_key", "cvv", "salt", "jwt_secret", "user_jwt", "password", "user_passwords", "passwd", "otp", "otp_code", "user_otp", "login_otp_log", "refresh_token", "api_tokens", "password_hash", "client_secret", "password_reset", "reset_requests", "card", "card_number", "saved_card", "payment", "payments", "payment_logs", "webhook_events", "credentials", "users_backup", "backup_20250101", "pin", "login_pin"]) assert.ok(re.test(n), n);
  for (const n of [...ALLOW, "first_name", "last_name", "deleted_at", "disabled_at", "report_sequence", "language_id", "scorecard", "pincode", "status", "career_name", "fit_score", "trait_name", "student_id", "user_id", "created_at"]) assert.ok(!re.test(n), n);
});

test("the guard runs on every read, with the pattern bound as a parameter, before any data query", async () => {
  const { port, guard, data, h } = setup();
  const r = await port.getStudentProfile(ID);
  assert.equal(r.ok, true);
  assert.equal(guard().length, 1);
  // The SQL itself (no real Postgres in the suite): table-level/PUBLIC/role grants via has_any_column_privilege, column grants via
  // has_column_privilege, every relation kind, every non-system schema, the pattern only as $1.
  const q = guard()[0]!.text;
  for (const part of ["has_any_column_privilege(c.oid, 'SELECT')", "has_column_privilege(c.oid, a.attnum, 'SELECT')", "c.relkind IN ('r', 'v', 'm', 'p', 'f')", "c.relname ~* $1", "a.attname ~* $1", "NOT a.attisdropped", "a.attnum > 0", "n.nspname NOT IN ('pg_catalog', 'information_schema')", "SELECT EXISTS ("]) assert.ok(q.includes(part), part);
  assert.ok(!q.includes("password") && !q.includes("token"), "pattern is bound, not inlined");
  assert.deepEqual(guard()[0]!.values, [SENSITIVE_NAME_PATTERN]);
  assert.ok(h.statements.indexOf(guard()[0]!) < h.statements.indexOf(data()[0]!));
  await port.getSavedCareers(ID);
  assert.equal(guard().length, 2);
});

for (const allowPrivilegedRole of [false, true]) {
  test(`a readable sensitive table or column turns the PathLynks reads off (privileged override ${allowPrivilegedRole ? "on" : "off"}); no data query runs`, async () => {
    const { port, data, events } = setup({ sensitive: true }, { allowPrivilegedRole });
    for (const read of [port.getStudentProfile, port.getSavedCareers, port.getCompareList, port.getAssessmentStatus, port.getCombinedReportSummary]) {
      assert.deepEqual(await read(ID), { ok: false, reason: "unavailable", cause: "sensitive_access" });
    }
    assert.equal(data().length, 0);
    assert.ok(events.some((e) => e.type === "sensitive_access_blocked"));
    assert.equal(port.getStatus().privilegeCheck, "failed");
    assert.equal(port.getStatus().lastCause, "sensitive_access");
  });
}

for (const sensitive of ["error", "empty", "bad"] as const) {
  test(`guard probe ${sensitive}: fails closed, no data query`, async () => {
    const { port, data, events } = setup({ sensitive }, { allowPrivilegedRole: true });
    assert.deepEqual(await port.getStudentProfile(ID), { ok: false, reason: "unavailable", cause: "sensitive_check_error" });
    assert.equal(data().length, 0);
    assert.ok(events.some((e) => e.type === "sensitive_check_error"));
  });
}

test("after the grant is revoked, the next read works again (fail closed, not latched forever)", async () => {
  let sensitive = true;
  const h = createFakePg({});
  const port = createPathlynksPort({ allowedTables: ALLOW, tables: TABLES, connect: async () => {
    const c = await h.connect();
    return { query: (t, v) => /vc_sensitive_guard/.test(t) ? Promise.resolve({ rows: [{ vc_sensitive_guard: sensitive }] }) : c.query(t, v), end: () => c.end() };
  } });
  assert.equal((await port.getStudentProfile(ID)).ok, false);
  assert.equal(port.getStatus().lastCause, "sensitive_access");
  sensitive = false;
  assert.equal((await port.getStudentProfile(ID)).ok, true);
  assert.deepEqual(port.getStatus(), { privilegeCheck: "ok" });
});

test("revoked under the privileged override: status no longer says failed", async () => {
  let sensitive = true;
  const h = createFakePg({});
  const port = createPathlynksPort({ allowedTables: ALLOW, tables: TABLES, allowPrivilegedRole: true, connect: async () => {
    const c = await h.connect();
    return { query: (t, v) => /vc_sensitive_guard/.test(t) ? Promise.resolve({ rows: [{ vc_sensitive_guard: sensitive }] }) : c.query(t, v), end: () => c.end() };
  } });
  await port.getStudentProfile(ID);
  assert.equal(port.getStatus().privilegeCheck, "failed");
  sensitive = false;
  assert.equal((await port.getStudentProfile(ID)).ok, true);
  assert.deepEqual(port.getStatus(), { privilegeCheck: "unchecked" });
});

test("pinned scope: the Vidysea port is not guarded in this unit (its prod login would block live reads)", async () => {
  const { createVidyseaPort } = await import("../src/index.js");
  const h = createFakePg({ sensitive: true });
  const T = { profile: "users", student: "students", shortlist: "student_shortlisted_courses", assessment: "ai_profile_assessments" };
  const port = createVidyseaPort({ allowedTables: Object.values(T), tables: T, connect: h.connect, env: {} });
  await port.getStudentProfile(ID);
  assert.equal(h.statements.filter((q) => /vc_sensitive_guard/.test(q.text)).length, 0);
});

test("no config can add a sensitive table: an allow-list or mapped table matching the pattern is refused at construction", () => {
  for (const bad of ["user_password_reset", "payments", "users_backup", "otp"]) {
    assert.throws(() => createPathlynksPort({ allowedTables: [...ALLOW, bad], tables: TABLES, connect: createFakePg().connect }), /sensitive/);
  }
  assert.throws(() => createPathlynksPort({ allowedTables: [...ALLOW, "user_tokens"], tables: { ...TABLES, combinedReport: "user_tokens" }, connect: createFakePg().connect }), /sensitive/);
});

test("no statement the port sends names a sensitive table or column", async () => {
  const { port, h } = setup();
  for (const read of [port.getStudentProfile, port.getSavedCareers, port.getCompareList, port.getAssessmentStatus, port.getCategoryFits, port.getCareerFits, port.getTraitScores, port.getCombinedReportSummary]) await read(ID);
  const re = new RegExp(SENSITIVE_NAME_PATTERN, "i");
  const sent = h.statements.filter((q) => !/vc_sensitive_guard/.test(q.text)).map((q) => q.text);
  assert.ok(sent.filter((t) => /^\s*SELECT\b/i.test(t) && !/has_table_privilege/.test(t)).length >= 8);
  const hits = sent.flatMap((t) => (t.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []).filter((w) => re.test(w)));
  assert.deepEqual([...new Set(hits)], []);
});
