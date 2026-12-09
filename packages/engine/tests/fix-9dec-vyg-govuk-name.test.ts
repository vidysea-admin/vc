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
