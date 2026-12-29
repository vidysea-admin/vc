// 30 Dec (repair 11): a level that waits for the student's yes, proposed in another chat, reaches the comparison through the API layer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { proposeProfileFact } from "@vc/db";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, newThread, studentToken, turnsPath } from "./chat-fixtures.js";

const enabledPolicy = async () => ({ ...DEFAULT_MEMORY_POLICY });
const ASK = "Germany or Ireland for computer science? My budget is 25 lakh. Which is better for me?";

for (const waits of [true, false]) {
  test(`w7: a waiting master's level ${waits ? "is used and said as likely" : "is absent: no level is guessed"}`, async () => {
    const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
    try {
      const t1 = await studentToken(adult("stu-1"));
      const a = await newThread(w, t1), b = await newThread(w, t1), db = w.deps.dbForTenant("tenant-a");
      if (waits) await proposeProfileFact(db, { studentId: "stu-1", key: "degree_level", value: "Master's", threadId: a, turnId: "t1" });
      const res = await call(w, "POST", turnsPath("stu-1", b), { token: t1, body: { text: ASK, clientTurnId: "w7-" + waits } });
      assert.equal(res.status, 200, res.body);
      const said = String(res.json.message ?? "");
      if (waits) {
        assert.match(said, /international master's students/u, said);
        assert.match(said, /waiting for your OK says master's/u, said);
      } else assert.doesNotMatch(said, /international (?:master's|bachelor's) students/u, said);
    } finally { w.cleanup(); }
  });
}

// 30 Dec (repair 7): a detail waiting in this chat is asked after an ordinary answer, but never after an "in one line" ask (the card still shows).
for (const oneLine of [false, true]) {
  test(`w7: a waiting detail's question ${oneLine ? "is not added to" : "is added to"} ${oneLine ? "an in-one-line" : "an ordinary"} answer`, async () => {
    const w = chatWorld({ deps: { memoryPolicyForTenant: enabledPolicy } });
    try {
      const t1 = await studentToken(adult("stu-1"));
      const b = await newThread(w, t1), db = w.deps.dbForTenant("tenant-a");
      await proposeProfileFact(db, { studentId: "stu-1", key: "interest", value: "Zoology", threadId: b, turnId: "t0" });
      const text = oneLine ? "What are the tuition fees for public universities in Germany, in one line?" : "What are the tuition fees for public universities in Germany?";
      const res = await call(w, "POST", turnsPath("stu-1", b), { token: t1, body: { text, clientTurnId: "w7q-" + oneLine } });
      assert.equal(res.status, 200, res.body);
      const said = String(res.json.message ?? "");
      if (oneLine) assert.doesNotMatch(said, /Should I remember/u, said); else assert.match(said, /Should I remember/u, said);
      assert.ok(res.json.memoryConfirmation, "the card is still shown");
    } finally { w.cleanup(); }
  });
}
