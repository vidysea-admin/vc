// VY-G-044 / 074 (9 Dec, Vidysea guest rescore of 3bdef718): "How do I apply for a UK student visa?" ended as "no sourced answer". Both the
// web and the model answer said "Apply online on GOV.UK", and the link guard read the UK government site's name as a link, so both were
// refused. The name in capitals, with no path, is not a link; any real address still is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasExplicitLink } from "../src/student/lang.js";

test("VY-G-074: the name GOV.UK in capitals is not a link", () => {
  assert.equal(hasExplicitLink("Apply online on GOV.UK once your university issues a CAS, pay the visa fee and give biometrics."), false);
  assert.equal(hasExplicitLink("GOV.UK ke mutabik London mein £1,570/month chahiye."), false);
  assert.equal(hasExplicitLink("Check the current rules on GOV.UK."), false);
  assert.equal(hasExplicitLink("Check the current rules on GOV.UK"), false);
  assert.equal(hasExplicitLink("Use the official site (GOV.UK) to apply."), false);
  assert.equal(hasExplicitLink("Is it on GOV.UK? Yes."), false);
});

test("VY-G-074: a real address on or beside GOV.UK is still a link", () => {
  assert.equal(hasExplicitLink("Apply at GOV.UK/student-visa today."), true);
  assert.equal(hasExplicitLink("Apply at gov.uk today."), true);
  assert.equal(hasExplicitLink("Apply at www.GOV.UK today."), true);
  assert.equal(hasExplicitLink("Apply at https://GOV.UK today."), true);
  assert.equal(hasExplicitLink("Apply at visas.GOV.UK today."), true);
  assert.equal(hasExplicitLink("Apply at GOV.UK.com today."), true);
  assert.equal(hasExplicitLink("Apply on GOV.UK, then visit ukcisa.org.uk for help."), true);
  // Review (9 Dec): an obfuscated dot before or inside the name, and a port, query or fragment after it, still make a link.
  for (const t of ["visas[.]GOV.UK", "sub(dot)GOV.UK", "sub[dot]GOV.UK", "sub dot GOV.UK", "visas dot GOV.UK", "sub . GOV.UK", "visas (.) GOV.UK",
    "GOV[.]UK", "GOV(dot)UK", "GOV dot UK", "GOV.UK:443", "GOV.UK?x=1", "GOV.UK#a", "GOV.UK_x", "GOV.UK%2Fx", "GOV.UK\\student-visa", "visas\\GOV.UK", "GOV.UK∕visas", "GOV.UK⁄visas", "GOV.UK⧸visas", "́GOV.UK","Apply on GOV.UK or visas[.]GOV.UK"]) {
    assert.equal(hasExplicitLink(`Apply at ${t} today.`), true, t);
  }
});

test("review 2 (9 Dec): a format or bidi mark, or a box-drawing slash, beside the name still makes a link", () => {
  for (const c of ["\u200E", "\u200F", "\u202E", "\u2066", "\u00AD", "\u200D", "\u2060", "\u034F"]) {
    const cp = `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`;
    assert.equal(hasExplicitLink(`Apply at GOV.UK${c}/visas today.`), true, `${cp} then a path`);
    assert.equal(hasExplicitLink(`Apply at GOV.UK${c}.com today.`), true, `${cp} then a label`);
    assert.equal(hasExplicitLink(`Apply at visas.${c}GOV.UK today.`), true, `${cp} after a subdomain dot`);
  }
  assert.equal(hasExplicitLink("Apply at GOV.UK\u2571visas today."), true);
});

test("review 2 (9 Dec): a very long name-only text is checked quickly and stays on the safe side", () => {
  const long = "GOV.UK ".repeat(20000);
  const t0 = Date.now();
  assert.equal(hasExplicitLink(long), true);
  assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  // An answer of normal size keeps the name exception.
  assert.equal(hasExplicitLink("Check GOV.UK for the rules. ".repeat(100)), false);
});

test("review 2 (9 Dec): the name exception holds up to 20,000 characters and not one character more", () => {
  const atCap = "Check GOV.UK first. ".repeat(1000);
  assert.equal(atCap.length, 20_000);
  assert.equal(hasExplicitLink(atCap), false);
  assert.equal(hasExplicitLink(atCap + " "), true);
});

test("review 3 (9 Dec): a name lost and a name made by the dot de-obfuscation do not cancel out", () => {
  for (const t of ["-[.]GOV.UK and GOV[.]UK", "_[.]GOV.UK and GOV[.]UK", "Use -[.]GOV.UK or GOV dot UK today.", "On GOV.UK, see also GOV[.]UK", "GOV.UK and www.gov.uk", "GOV.UK or Gov.UK"]) {
    assert.equal(hasExplicitLink(t), true, t);
  }
  assert.equal(hasExplicitLink("Check GOV.UK first. GOV.UK lists the fee, and GOV.UK has the form."), false);
});
