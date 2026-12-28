/**
 * 28 Dec (w3 voice, second fix round): separators inside a number, spoken emails said back, a full list of phones, flat cost, a mid-word email split, country code.
 * Pure helpers of src/voice.ts; every number and address here is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { maskGuestIdentifiers } from "@vc/engine";
import { GUEST_HIDDEN, addGuestItem, guestHoldFrom, learnGuestItems, maskGuestText, spokenEmails, type GuestItem } from "../src/voice.js";

function learn(...lines: string[]): GuestItem[] {
  const list: GuestItem[] = [];
  const joined = lines.join(" ");
  for (const i of learnGuestItems(joined, maskGuestIdentifiers(joined).spans).items) addGuestItem(list, i);
  return list;
}
const H = GUEST_HIDDEN;

test("1: separators do not break a number run", () => {
  const items = learn("my number is 9876543210");
  const said = [
    "98765, 43210", "9, 8, 7, 6, 5, 4, 3, 2, 1, 0", "nine eight seven six five, four three two one zero", "98765\n43210", "98765 / 43210",
    "98765 \u2013 43210", "98765 \u2014 43210", "98765\u00a043210", "98765\u200b43210", "\u096f\u096e\u096d\u096c\u096b, \u096a\u0969\u0968\u0967\u0966",
    "\uff19\uff18\uff17\uff16\uff15\uff14\uff13\uff12\uff11\uff10", "98765) 43210", "98765-43210", "98765.43210",
  ];
  for (const s of said) assert.equal(maskGuestText(items, `it is ${s} ok`), `it is ${H} ok`, JSON.stringify(s));
});

test("1: learning sees a number with a comma gap, full-width digits and Devanagari digits", () => {
  for (const s of ["mera number hai 98765, 43210", "\uff19\uff18\uff17\uff16\uff15\uff14\uff13\uff12\uff11\uff10", "\u096f\u096e\u096d\u096c\u096b, \u096a\u0969\u0968\u0967\u0966"]) {
    assert.ok(learn(s).some((i) => i.digits === "9876543210"), s);
  }
});

test("1: money, plain lists, ranks, years, pin codes and helplines stay visible", () => {
  const items = learn("my number is 9876543210");
  for (const s of ["fees \u20ac11,904 a year", "12,00,000 rupees", "in 2025, 2026, 2027", "marks 85, 90, 78 marks", "rank 1523, 2044", "pin 110001", "call 112 or 14416 or 1098", "1800 891 4416 is free"]) {
    assert.equal(maskGuestText(items, s), s, s);
  }
  for (const s of ["fees \u20ac11,904", "12,00,000", "2025, 2026, 2027", "85, 90, 78 marks", "pin 110001"]) {
    assert.equal(learn(s).filter((i) => i.digits !== undefined && i.digits.length >= 10).length, 0, s);
  }
});

test("2: a spoken email said back is hidden, in any case, and a dotted local part is whole", () => {
  const items = learn("my mail is rahul.sharma at gmail dot com");
  assert.ok(items.some((i) => i.lit === "rahul.sharma@gmail.com"));
  for (const s of ["rahul.sharma at gmail dot com", "rahul dot sharma at the rate gmail dot com", "RAHUL.SHARMA AT GMAIL DOT COM", "rahul.sharma@gmail.com", "rahul.sharma at the rate of gmail dot com"]) {
    assert.equal(maskGuestText(items, `It is ${s} ok`), `It is ${H} ok`, s);
  }
  const plain = learn("write to rahul@gmail.com");
  for (const s of ["rahul at gmail dot com", "rahul at the rate gmail dot com", "RAHUL AT GMAIL DOT COM", "rahul at the rate of gmail dot com"]) {
    assert.equal(maskGuestText(plain, `It is ${s}.`), `It is ${H}.`, s);
  }
  const us = learn("it is rahul underscore s at gmail dot com");
  assert.equal(maskGuestText(us, "rahul_s@gmail.com"), H);
  assert.equal(maskGuestText(us, "rahul underscore s at gmail dot com"), H);
  assert.equal(spokenEmails("rahul.sharma at gmail dot com").includes("rahul.sharma@gmail.com"), true);
});

test("3: a full list of phones still learns a new phone; an email takes one slot", () => {
  const list: GuestItem[] = [];
  for (let n = 0; n < 60; n++) addGuestItem(list, { digits: `98${String(10000000 + n)}`, keep: true });
  addGuestItem(list, { digits: "9876543210", keep: true });
  assert.equal(list.length, 60);
  assert.ok(list.some((i) => i.digits === "9876543210"));
  assert.ok(!list.some((i) => i.digits === "9810000000"), "the oldest is dropped");
  const mails = learn("rahul at the rate gmail dot com");
  assert.equal(mails.filter((i) => i.keep).length, 1);
});

test("4: the cost stays flat on 40,000 characters", () => {
  const cases = ["9".repeat(40000), "\u096f".repeat(40000), "a".repeat(40000), "a.".repeat(20000), "at ".repeat(13334)];
  for (const big of cases) {
    const t0 = performance.now();
    spokenEmails(big);
    learnGuestItems(big, []);
    maskGuestText([{ digits: "9876543210", keep: true }, { lit: "a@b.org", re: /a@b\.org/gi, keep: true }], big);
    guestHoldFrom(big);
    const ms = performance.now() - t0;
    assert.ok(ms < 200, `${big.slice(0, 3)} took ${ms.toFixed(0)} ms`);
  }
});

test("6: the country code goes into the hidden range", () => {
  const items = learn("my number is 9876543210");
  assert.equal(maskGuestText(items, "number +91 98765 43210 ok"), `number ${H} ok`);
  assert.equal(maskGuestText(items, "number plus nine one 98765 43210 ok"), `number ${H} ok`);
  assert.equal(maskGuestText(items, "number +919876543210 ok"), `number ${H} ok`);
});
