// Live check 10 Dec (dev-new after 9d111aad): "Sydney ke rehne ka kharch kitna hai?" got a web answer with a rupee range and sources, but the
// unsourced-amount guard read "Sydney", "Rehne" and "Kharch" as names, removed the range and the student got "no reliable answer". A study
// city or country and an ordinary Hinglish cost word name no institution; a named college or employer still does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isGenericRupeeRange, withoutUnsourcedAmounts, RUPEE_RANGE_HINT } from "../src/tools/catalog.js";

test("a city or country living-cost range in Hinglish is a generic rupee range", () => {
  for (const s of [
    "Sydney mein ek student ka rehne ka kharch aam taur par ₹1,10,000 to ₹2,50,000 mahina padta hai.",
    "Rehne ka kharch aam taur par ₹1,10,000 to ₹2,50,000 per month hota hai.",
    "Kharch ₹10,000 to ₹25,000 hota hai.",
    "Toronto mein rent ₹60,000 to ₹1,20,000 mahina hota hai.",
    "Germany mein khana aur rent milakar ₹70,000 to ₹1,00,000 mahina lagta hai.",
    // Review, 10 Dec: a city before a plural noun is a group of colleges, not one name.
    "delhi colleges mein fees ₹10,000 to ₹25,000 hoti hai.",
    "Delhi colleges mein fees ₹10,000 to ₹25,000 hoti hai.",
    "mumbai hospitals mein salary ₹30,000 to ₹50,000 hoti hai.",
    "london universities ki fees ₹10,000 to ₹25,000 hoti hai.",
    // Chosen on purpose (review, 10 Dec): "<city> ki university" asks about universities in that city, so a range for them is generic.
    "Sydney ki university ki fees ₹10,000 to ₹25,000 hota hai.",
  ]) assert.equal(isGenericRupeeRange(s), true, s);
});

test("a named college, university or employer still turns the range exception off", () => {
  for (const s of [
    "IIT hostel ka kharch aam taur par 20,000 to 60,000 rupees per semester hota hai.",
    "University of Sydney ki fees ₹30 lakh to ₹45 lakh hoti hai.",
    "Sydney University ki fees ₹30 lakh to ₹45 lakh hoti hai.",
    "Infosys mein salary ₹4 lakh to ₹6 lakh hoti hai.",
    "Rahul Sharma ka kharch ₹10,000 to ₹25,000 hota hai.",
    "sydney university ki fees ₹30 lakh to ₹45 lakh hoti hai.",
    "delhi university ki fees ₹30,000 to ₹45,000 hoti hai.",
    "sydney college ki fees ₹10,000 to ₹25,000 hoti hai.",
    "Sydney Google salary ₹10,000 to ₹25,000 hota hai.",
    "Toronto Western Hospital mein salary ₹10,000 to ₹25,000 hoti hai.",
    "सिडनी यूनिवर्सिटी की फीस ₹10,000 to ₹25,000 होती है।",
  ]) assert.equal(isGenericRupeeRange(s), false, s);
});

test("the Sydney web answer keeps its range under the rupee-range hint", () => {
  const t = "Sydney mein ek student ka rehne ka kharch aam taur par ₹1,10,000 to ₹2,50,000 mahina padta hai, jo ki aapke accommodation, lifestyle aur city ke hisab se badalta hai.";
  const kept = withoutUnsourcedAmounts(t, [], "hi-Latn", RUPEE_RANGE_HINT);
  assert.ok(kept !== undefined && kept.includes("₹1,10,000 to ₹2,50,000"), String(kept));
});
