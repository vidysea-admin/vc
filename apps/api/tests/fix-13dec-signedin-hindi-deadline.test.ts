// PL-72 (13 Dec 2026, PathLynks r34): a Hindi question that ran into the 25 s turn deadline got the English "Sorry, I couldn't put an answer together"
// apology. The deadline apology now follows the language the student wrote.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION_NAMES } from "@vc/db";
import { GERMANY_QUESTION, adult, call, chatWorld, newThread, recordingKb, studentToken, turnsPath } from "./chat-fixtures.js";

async function askAtDeadline(text: string, clientTurnId: string) {
  const kb = recordingKb();
  kb.searchKb = () => new Promise(() => undefined);
  const w = chatWorld({ kb, deps: { turnDeadlineMs: 80 } });
  try {
    const token = await studentToken(adult());
    const threadId = await newThread(w, token);
    const res = await call(w, "POST", turnsPath("stu-1", threadId), { token, body: { text, clientTurnId } });
    assert.equal(res.status, 200, res.body);
    assert.equal(w.fakeDb.collection(COLLECTION_NAMES.chat_turns).all().length, 0, "no half-finished exchange is kept");
    return String(res.json.message);
  } finally {
    w.cleanup();
  }
}

test("PL-72: the deadline apology is Hindi for a Devanagari question, Hinglish for a Roman Hindi one, English otherwise", async () => {
  assert.match(await askAtDeadline("मुझे कौन सी परीक्षा देनी चाहिए?", "pl72-hi"), /^माफ़ कीजिए/u);
  assert.match(await askAtDeadline("mujhe kaun si pariksha deni chahiye?", "pl72-hl"), /^Maaf kijiye/u);
  assert.match(await askAtDeadline(GERMANY_QUESTION, "pl72-en"), /^Sorry, I couldn't put an answer together/u);
});
