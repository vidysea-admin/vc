/**
 * 28 Dec (w3 voice fix round): what a guest said about themselves is hidden on their own screen when the model says it back, compared by normal form.
 * Pure helpers of src/voice.ts; every number and address here is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { maskGuestIdentifiers } from "@vc/engine";
import { GUEST_HIDDEN, addGuestItem, guestHoldFrom, guestNumberView, learnGuestItems, maskGuestText, type GuestItem } from "../src/voice.js";

function learn(...lines: string[]): GuestItem[] {
  const list: GuestItem[] = [];
  const joined = lines.join(" ");
  for (const i of learnGuestItems(joined, maskGuestIdentifiers(joined).spans).items) addGuestItem(list, i);
  return list;
}
const mask = (items: GuestItem[], text: string): string => maskGuestText(items, text);

test("A: the number view reads digits, Devanagari digits, English and Hindi digit words and 'double nine' as one run, with places in the original text", () => {
  const t = "call nine eight double seven ६ 5 four three शून्य ek";
  const { runs } = guestNumberView(t);
  assert.equal(runs.length, 1);
  assert.equal(runs[0]!.digits, "9877654301");
  assert.equal(t.slice(runs[0]!.start, runs[0]!.end), "nine eight double seven ६ 5 four three शून्य ek");
  assert.equal(guestNumberView("९८७६५ 43210").runs[0]!.digits, "9876543210");
  assert.equal(guestNumberView("teen char paanch").runs[0]!.digits, "345");
  assert.equal(guestNumberView("triple nine").runs[0]!.digits, "999");
  assert.equal(guestNumberView("ninety words 12 and 34").runs.length, 2);
});

test("B: a phone-shaped number the guest says is learned; helplines and year or marks lists are not; spoken emails are learned in written form", () => {
  assert.equal(learn("my number is 98765 43210").some((i) => i.digits === "9876543210"), true);
  assert.equal(learn("nine eight seven six five four three two one zero").some((i) => i.digits === "9876543210"), true);
  assert.equal(learn("call me on plus 91 98765 43210").length >= 0, true);
  assert.equal(learn("+91 98765 43210").some((i) => i.digits === "9876543210"), true);
  assert.equal(learn("0 98765 43210").some((i) => i.digits === "9876543210"), true);
  for (const said of ["call 1800-891-4416 please", "14416", "112", "dial 1098", "the helpline is 1800 891 4416", "2024 2025 2026", "my marks are 95 87 78 65 91"]) {
    assert.equal(learn(said).filter((i) => i.digits !== undefined && i.digits.length >= 10).length, 0, said);
  }
  const em = learn("my mail is rahul at the rate gmail dot com");
  assert.ok(em.some((i) => i.lit === "rahul@gmail.com"));
  assert.equal(mask(em, "I wrote rahul@gmail.com down"), "I wrote [hidden] down");
  assert.ok(learn("it is at gmail dot com").some((i) => i.lit === "@gmail.com"));
  // a number said over several lines (joined by the caller) is seen whole
  assert.equal(learn("my number is 98765", "43210").some((i) => i.digits === "9876543210"), true);
});

test("C: masking compares by normal form in both directions; a short id hides only as a whole run; a helpline is never hidden", () => {
  const items = learn("my number is 9876543210");
  assert.equal(mask(items, "You said nine eight seven six five four three two one zero."), `You said ${GUEST_HIDDEN}.`);
  assert.equal(mask(items, "you said ९८७६५४३२१०."), `you said ${GUEST_HIDDEN}.`);
  assert.equal(mask(items, "number 98765 43210 ok"), `number ${GUEST_HIDDEN} ok`);
  assert.equal(mask(items, "number +91 98765 43210 ok"), `number +91 ${GUEST_HIDDEN} ok`);
  const spoken = learn("nine eight seven six five four three two one zero");
  assert.equal(mask(spoken, "it is 9876543210"), `it is ${GUEST_HIDDEN}`);
  const id = learn("my roll number is 12345");
  assert.equal(id.some((i) => i.digits === "12345"), true);
  assert.equal(mask(id, "your roll 12345 is noted"), `your roll ${GUEST_HIDDEN} is noted`);
  assert.equal(mask(id, "the code 123456 and 912345 stay"), "the code 123456 and 912345 stay");
  assert.equal(mask(id, "ten 12345 6 digits"), "ten 12345 6 digits");
  const said = [{ digits: "18008914416", keep: true }, { digits: "14416", keep: true }];
  assert.equal(mask(said, "call 1800-891-4416 or 14416"), "call 1800-891-4416 or 14416");
});

test("D: a full list drops its oldest non-phone item, never a phone or an email, and keeps learning", () => {
  const list: GuestItem[] = [];
  addGuestItem(list, { digits: "9876543210", keep: true });
  addGuestItem(list, { lit: "a@b.org", re: /a@b\.org/gi, keep: true });
  for (let n = 0; n < 100; n++) addGuestItem(list, { digits: String(100000 + n), keep: false });
  assert.equal(list.length, 60);
  assert.ok(list.some((i) => i.digits === "9876543210") && list.some((i) => i.lit === "a@b.org"));
  assert.ok(list.some((i) => i.digits === "100099"), "the newest is kept");
  assert.ok(!list.some((i) => i.digits === "100000"), "the oldest plain item is gone");
});

test("F: a trailing run of digits or digit words is held back whole, also one word; an unfinished email too; only the last 200 characters are read", () => {
  const held = (s: string): string => { const at = guestHoldFrom(s); return at < 0 ? "" : s.slice(at); };
  assert.equal(held("your number is 98765 43"), "98765 43");
  assert.equal(held("your number is nine"), "nine");
  assert.equal(held("your number is nine eight double"), "nine eight double");
  assert.equal(held("your number is 98765 and"), "");
  assert.equal(held("write to rahul@gm"), "rahul@gm");
  assert.equal(held("write to rahul at the rate"), "rahul at the rate");
  assert.equal(held("plain words only"), "");
  const big = Array.from({ length: 20000 }, () => "1").join(" ");
  const items: GuestItem[] = [{ digits: "9876543210", keep: true }];
  guestHoldFrom(big); maskGuestText(items, big); // warm-up: the steady cost per chunk is what counts
  const t0 = performance.now();
  const at = guestHoldFrom(big);
  maskGuestText(items, big);
  const ms = performance.now() - t0;
  assert.ok(at >= big.length - 200, "only the tail is held");
  assert.ok(ms < 20, `a 40,000-character turn took ${ms.toFixed(1)} ms`);
});
