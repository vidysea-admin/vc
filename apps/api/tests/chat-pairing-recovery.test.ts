import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { GERMANY_QUESTION, adult, call, chatWorld, newThread, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const VID = "11111111-aaaa-bbbb-cccc-000000000001";
const PL = "pl-student-7001";
const VT = "vidysea-dev";
const PT = "pathlynks-preprod";

function setup() {
  const state = { mode: "linked", reads: 0 };
  const w = chatWorld({ deps: {
    persons: {
      vidyseaTenantId: VT, pathlynksTenantId: PT,
      pairing: {
        getPathlynksPairing: async () => {
          if (state.mode === "failure") throw new Error("temporary outage");
          if (state.mode === "unavailable") return { ok: false };
          if (state.mode === "missing") return { ok: true, rows: [] };
          if (state.mode === "ambiguous") return { ok: true, rows: [{pathlynksStudentId: PL}, {pathlynksStudentId: "another"}] };
          return { ok: true, rows: [{ pathlynksStudentId: state.mode === "invalid" ? " " : PL }] };
        },
        getVidyseaPairing: async () => ({ ok: true, rows: [{ vidyseaUserId: VID }] }),
      },
    },
    memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY }),
    profile: { facts: async () => [] },
    platformForTenant: tenant => tenant !== PT ? undefined : { pathlynks: {
      getStudentProfile: async () => ({status:"unavailable"}),
      getCompareList: async () => ({status:"unavailable"}),
      getAssessmentStatus: async () => ({status:"ok", data:{status:"completed", completed:3, inProgress:0}}),
      getSavedCareers: async () => {
        state.reads++;
        return {status:"ok", data:[{career_name: state.reads === 1 ? "Marine Biologist" : "Robotics Engineer"}]};
      },
    }},
  }});
  return { w, state };
}

for (const mode of ["failure", "unavailable", "missing", "ambiguous", "invalid"]) {
  test(`pairing ${mode} hides partner history and permits immediate recovery on a fresh read`, async () => {
    const { w, state } = setup();
    try {
      const token = await studentToken(adult(VID, VT));
      const other = await newThread(w, await studentToken(adult(PL, PT)), PL);
      const read = () => call(w, "GET", threadsPath(VID) + "/" + other, { token });
      state.mode = mode;
      assert.equal((await read()).status, 404);
      state.mode = "linked";
      assert.equal((await read()).status, 200);
    } finally { w.cleanup(); }
  });
}

test("a relink fetches fresh assessment and career context inside the old cache window", async () => {
  const { w, state } = setup();
  try {
    const token = await studentToken(adult(VID, VT));
    const ask = async (id: string) => {
      const thread = await newThread(w, token, VID);
      const start = w.provider.calls.length;
      const res = await call(w, "POST", turnsPath(VID, thread), { token, body: { text: GERMANY_QUESTION, clientTurnId:id } });
      assert.equal(res.status, 200);
      const sent = w.provider.calls.slice(start).find(c => c.skillName === "kb-answer");
      assert.ok(sent);
      return JSON.stringify(sent.input);
    };
    assert.match(await ask("before-link-change"), /Marine Biologist/);
    state.mode = "missing";
    assert.doesNotMatch(await ask("during-link-change"), /Marine Biologist/);
    state.mode = "linked";
    assert.match(await ask("after-link-change"), /Robotics Engineer/);
    assert.equal(state.reads, 2);
  } finally { w.cleanup(); }
});
