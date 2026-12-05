// 5 Dec 2026: the switch for the site search (VC_SITE_SEARCH_TENANTS) and the response field it adds (hostAction).
import { test } from "node:test";
import assert from "node:assert/strict";
import { AnonymousTurnResponseSchema, TurnResponseSchema } from "@vc/schemas";
import { siteSearchTenantsFromEnv } from "../src/anonymous.js";

test("VC_SITE_SEARCH_TENANTS: unset = Vidysea dev only; set = exactly that list; empty = off", () => {
  assert.deepEqual(siteSearchTenantsFromEnv({}), ["vidysea-dev"]);
  assert.deepEqual(siteSearchTenantsFromEnv({ VC_SITE_SEARCH_TENANTS: "" }), []);
  assert.deepEqual(siteSearchTenantsFromEnv({ VC_SITE_SEARCH_TENANTS: " vidysea-dev , other " }), ["vidysea-dev", "other"]);
});

test("hostAction: both turn responses accept only {type open, https url, label}", () => {
  const base = { state: "ok", message: "m", claims: [], sources: [] };
  const good = { type: "open", url: "https://dev-new.vidysea.com/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany", label: "Bachelor engineering programmes in Germany" };
  assert.equal(AnonymousTurnResponseSchema.safeParse({ ...base, hostAction: good }).success, true);
  assert.equal(TurnResponseSchema.safeParse({ ...base, profileFactsUsed: [], hostAction: good }).success, true);
  for (const bad of [
    { ...good, url: "http://dev-new.vidysea.com/search?q=x" },
    { ...good, url: "javascript:alert(1)" },
    { ...good, type: "click" },
    { ...good, extra: 1 },
    { ...good, label: "" },
  ]) assert.equal(AnonymousTurnResponseSchema.safeParse({ ...base, hostAction: bad }).success, false, JSON.stringify(bad));
});
