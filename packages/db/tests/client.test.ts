import { test } from "node:test";
import assert from "node:assert/strict";
import { VC_DB_NAME, getVcDb, connectFromEnv, DEFAULT_MONGO_CLIENT_TIMEOUT_MS } from "../src/client.js";
import { FENCE_MARGIN_MS } from "../src/erasure.js";
import { createFakeMongoClient } from "./fakes.js";

test("VC_DB_NAME is virtual_counsellor", () => {
  assert.equal(VC_DB_NAME, "virtual_counsellor");
});

test("getVcDb accepts the default name (virtual_counsellor)", () => {
  const { client } = createFakeMongoClient();
  assert.doesNotThrow(() => getVcDb(client));
});

for (const badName of ["pathlynks", "global_university_db", ""]) {
  test(`B12: getVcDb rejects database name "${badName || "(empty string)"}"`, () => {
    const { client } = createFakeMongoClient();
    assert.throws(() => getVcDb(client, badName), /virtual_counsellor/);
  });
}

test("B12: getVcDb never calls the driver's .db( for a rejected name", () => {
  const { client, dbCalls } = createFakeMongoClient();
  assert.throws(() => getVcDb(client, "pathlynks"));
  assert.deepEqual(dbCalls, [], "the fake's .db( should never have been reached");
});

test("connectFromEnv throws when MONGODB_URL is missing", () => {
  assert.throws(() => connectFromEnv({}), /MONGODB_URL/);
});

test("connectFromEnv ignores a URI-encoded default db name and always requests virtual_counsellor", () => {
  const { client, dbCalls } = createFakeMongoClient();
  const { db } = connectFromEnv({ MONGODB_URL: "mongodb://h:1/otherdb" }, () => client);
  assert.deepEqual(dbCalls, ["virtual_counsellor"]);
  assert.ok(db, "connectFromEnv should return a db handle");
});

test("connectFromEnv never connects to a real MongoClient (the injected factory is used, not `new MongoClient`)", () => {
  const { client, dbCalls } = createFakeMongoClient();
  let factoryCalledWith: string | undefined;
  connectFromEnv({ MONGODB_URL: "mongodb://h:1/otherdb" }, (url) => {
    factoryCalledWith = url;
    return client;
  });
  assert.equal(factoryCalledWith, "mongodb://h:1/otherdb");
  assert.deepEqual(dbCalls, ["virtual_counsellor"]);
});

// ---------------------------------------------------------------------------
// T-014 / ISS-t-011-c3-rev-2: the MongoClient timeoutMS backstop.
// ---------------------------------------------------------------------------

test("ISS-t-011-c3-rev-2: DEFAULT_MONGO_CLIENT_TIMEOUT_MS is at most FENCE_MARGIN_MS (D-016)", () => {
  assert.ok(
    DEFAULT_MONGO_CLIENT_TIMEOUT_MS > 0 && DEFAULT_MONGO_CLIENT_TIMEOUT_MS <= FENCE_MARGIN_MS,
    `expected 0 < ${DEFAULT_MONGO_CLIENT_TIMEOUT_MS} <= FENCE_MARGIN_MS (${FENCE_MARGIN_MS})`,
  );
});

test("ISS-t-011-c3-rev-2: connectFromEnv passes {timeoutMS} through to the client factory", () => {
  const { client } = createFakeMongoClient();
  let seenOptions: unknown;
  connectFromEnv({ MONGODB_URL: "mongodb://h:1/otherdb" }, (url, options) => {
    seenOptions = options;
    return client;
  });
  assert.deepEqual(seenOptions, { timeoutMS: DEFAULT_MONGO_CLIENT_TIMEOUT_MS });
});

test("ISS-t-011-c3-rev-2: the OPTION REALLY REACHES the driver — a real (unconnected) MongoClient built by connectFromEnv's default factory reports timeoutMS in its own parsed `.options`, not just an argument some factory received", async () => {
  // No `.connect()` is ever called here — constructing a MongoClient and reading its parsed
  // `.options` is synchronous, local, and network-free (same guarantee client.ts already relies on
  // for `client.db(name)`, contract B8).
  const { client } = connectFromEnv({ MONGODB_URL: "mongodb://localhost:27017/ignored" });
  try {
    assert.equal(
      client.options.timeoutMS,
      DEFAULT_MONGO_CLIENT_TIMEOUT_MS,
      "the real driver's own client options must carry the backstop timeout, as an outcome — not merely what was passed to some intermediate factory",
    );
  } finally {
    await client.close();
  }
});

test("ISS-t-011-c3-rev-2: MONGO_CLIENT_TIMEOUT_MS overrides the default, and the override also reaches the real driver's options", async () => {
  const { client } = connectFromEnv({ MONGODB_URL: "mongodb://localhost:27017/ignored", MONGO_CLIENT_TIMEOUT_MS: "5000" });
  try {
    assert.equal(client.options.timeoutMS, 5000);
  } finally {
    await client.close();
  }
});

for (const bad of ["nope", "0", "-5"]) {
  test(`ISS-t-011-c3-rev-2: connectFromEnv rejects a non-positive-number MONGO_CLIENT_TIMEOUT_MS ("${bad}")`, () => {
    assert.throws(
      () => connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: bad }),
      /MONGO_CLIENT_TIMEOUT_MS/,
    );
  });
}

// ---------------------------------------------------------------------------
// T-015 / ISS-t-014-c0-2: an override above FENCE_MARGIN_MS is REJECTED (chosen over clamping —
// see resolveClientTimeoutMs's docstring in client.ts), closing the gap the checker found: only the
// DEFAULT used to respect the "<= FENCE_MARGIN_MS" cap; an operator override had none.
// ---------------------------------------------------------------------------

test("ISS-t-014-c0-2: MONGO_CLIENT_TIMEOUT_MS above FENCE_MARGIN_MS is rejected, naming the cap", () => {
  assert.throws(
    () => connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: String(FENCE_MARGIN_MS + 1) }),
    /FENCE_MARGIN_MS/,
  );
});

test("ISS-t-014-c0-2: a HUGE override (the checker's own repro: 10 days in ms) is rejected, not silently accepted", () => {
  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
  assert.throws(
    () => connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: String(tenDaysMs) }),
    /FENCE_MARGIN_MS/,
  );
});

test("ISS-t-014-c0-2: MONGO_CLIENT_TIMEOUT_MS exactly at FENCE_MARGIN_MS (the boundary) is accepted and reaches the driver", () => {
  const { client } = createFakeMongoClient();
  let seenOptions: unknown;
  connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: String(FENCE_MARGIN_MS) }, (url, options) => {
    seenOptions = options;
    return client;
  });
  assert.deepEqual(seenOptions, { timeoutMS: FENCE_MARGIN_MS });
});

test("ISS-t-014-c0-2: a normal override well within the cap (e.g. 5000ms) is unaffected by the new cap check", () => {
  const { client } = createFakeMongoClient();
  let seenOptions: unknown;
  connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: "5000" }, (url, options) => {
    seenOptions = options;
    return client;
  });
  assert.deepEqual(seenOptions, { timeoutMS: 5000 });
});

// ---------------------------------------------------------------------------
// ISS-t-015-c0-4: MONGO_CLIENT_TIMEOUT_MS accepts only a strict decimal integer — bare Number(raw)
// silently accepted hex, exponential notation, fractional ms and surrounding whitespace.
// ---------------------------------------------------------------------------

for (const surprising of ["0x1000", "0X1000", "1e5", "1E5", "30000.5", " 5000", "5000 ", "5 000", "+5000", "5000n", "Infinity", "NaN"]) {
  test(`ISS-t-015-c0-4: MONGO_CLIENT_TIMEOUT_MS rejects surprising-but-Number()-parseable notation "${surprising}"`, () => {
    assert.throws(
      () => connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: surprising }),
      /MONGO_CLIENT_TIMEOUT_MS must be a plain decimal integer/,
    );
  });
}

test("ISS-t-015-c0-4: a plain decimal integer (no surrounding characters) is still accepted", () => {
  const { client } = createFakeMongoClient();
  let seenOptions: unknown;
  connectFromEnv({ MONGODB_URL: "mongodb://h:1/x", MONGO_CLIENT_TIMEOUT_MS: "12345" }, (url, options) => {
    seenOptions = options;
    return client;
  });
  assert.deepEqual(seenOptions, { timeoutMS: 12345 });
});

// ---------------------------------------------------------------------------
// wire-fix-1 (D-134, contract B12, qa/gates/mongo-host.md): the read-only opener for the one NON-virtual_counsellor database, pathlynks_journey.
// ---------------------------------------------------------------------------

import { openReadOnlyDb, openPathlynksJourney, READ_ONLY_DB_ALLOW_LIST, READ_ONLY_READ_PREFERENCE } from "../src/client.js";

/** A driver-shaped collection that ALSO has every write method, recording all calls, to prove the facade never reaches them. */
function recordingClient() {
  const calls: { db: string; coll: string; method: string; args: unknown[] }[] = [];
  const dbCalls: string[] = [];
  const mk = (db: string, coll: string) => new Proxy({}, {
    get: (_t, method: string) => (...args: unknown[]) => {
      calls.push({ db, coll, method, args });
      if (method === "find" || method === "aggregate") return { toArray: async () => [{ ok: 1 }], map: () => { throw new Error("cursor method leaked"); }, forEach: () => { throw new Error("leaked"); } };
      if (method === "countDocuments") return Promise.resolve(3);
      return Promise.resolve({ acknowledged: true });
    },
  });
  const client = { db(name: string) { dbCalls.push(name); return { collection: (c: string) => mk(name, c), dropDatabase: () => { throw new Error("dropDatabase reached"); } }; } };
  return { client: client as unknown as import("mongodb").MongoClient, calls, dbCalls };
}

test("wire-fix-1: the read-only allow-list holds only pathlynks_journey, and virtual_counsellor is not on it", () => {
  assert.deepEqual([...READ_ONLY_DB_ALLOW_LIST], ["pathlynks_journey"]);
  assert.equal(READ_ONLY_READ_PREFERENCE, "secondaryPreferred");
});

for (const bad of ["virtual_counsellor", "pathlynks", "pathlynks_demo", "global_university_db", "admin", "local", "config", "", "PATHLYNKS_JOURNEY", "pathlynks_journey ", "pathlynks_journey\0", "pathlynks_journey.x"]) {
  test(`wire-fix-1: openReadOnlyDb refuses database ${JSON.stringify(bad)} without ever calling the driver's .db(`, () => {
    const { client, dbCalls } = recordingClient();
    assert.throws(() => openReadOnlyDb(client, bad), /refusing database/);
    assert.deepEqual(dbCalls, []);
  });
}

test("wire-fix-1: openReadOnlyDb refuses a non-string database name", () => {
  const { client, dbCalls } = recordingClient();
  for (const bad of [undefined, null, 5, {}, ["pathlynks_journey"], { toString: () => "pathlynks_journey" }]) assert.throws(() => openReadOnlyDb(client, bad as never), /refusing database/);
  assert.deepEqual(dbCalls, []);
});

test("wire-fix-1: the opened handle has no write methods: collection() exposes exactly find / aggregate / countDocuments, and the db exposes only collection", () => {
  const { client, calls } = recordingClient();
  const db = openPathlynksJourney(client);
  assert.deepEqual(Object.keys(db).sort(), ["collection"]);
  assert.equal(Object.isFrozen(db), true);
  const coll = db.collection("pathlynks_goals") as unknown as Record<string, unknown>;
  assert.deepEqual(Object.keys(coll).sort(), ["aggregate", "countDocuments", "find"]);
  assert.equal(Object.isFrozen(coll), true);
  for (const write of ["insertOne", "insertMany", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "findOneAndUpdate", "findOneAndDelete", "bulkWrite", "drop", "createIndex", "dropIndex", "rename", "dropDatabase", "watch", "distinct", "findOne", "estimatedDocumentCount"]) {
    assert.equal((coll as Record<string, unknown>)[write], undefined, write);
    assert.equal((db as unknown as Record<string, unknown>)[write], undefined, write);
  }
  assert.deepEqual(calls, [], "opening and inspecting touched no collection method");
});

test("wire-fix-1: find / aggregate / countDocuments reach the driver with readPreference secondaryPreferred, even if the caller asks for primary", async () => {
  const { client, calls, dbCalls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  assert.deepEqual(dbCalls, ["pathlynks_journey"]);
  assert.deepEqual(await coll.find({ studentId: "s1" }, { maxTimeMS: 3000, limit: 5 }).toArray(), [{ ok: 1 }]);
  await coll.find({ studentId: "s1" }, { readPreference: "primary" }).toArray();
  await coll.find({ studentId: "s1" }).toArray();
  await coll.aggregate([{ $match: { studentId: "s1" } }], { readPreference: "primary" }).toArray();
  assert.equal(await coll.countDocuments({ studentId: "s1" }, { readPreference: "primaryPreferred" }), 3);
  assert.deepEqual(calls.map((c) => c.method), ["find", "find", "find", "aggregate", "countDocuments"]);
  for (const c of calls) {
    assert.equal(c.db, "pathlynks_journey");
    assert.equal((c.args.at(-1) as { readPreference?: string }).readPreference, "secondaryPreferred", c.method);
  }
  assert.equal((calls[0]!.args[1] as { maxTimeMS?: number }).maxTimeMS, 3000, "the caller's other options survive");
});

test("wire-fix-1: the cursor returned is toArray-only (no map / forEach / close), and an aggregation with $out or $merge is refused before the driver", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  const cursor = coll.find({}) as unknown as Record<string, unknown>;
  assert.deepEqual(Object.keys(cursor), ["toArray"]);
  for (const stage of [{ $out: "x" }, { $merge: { into: "x" } }, { $out: { db: "virtual_counsellor", coll: "x" } }]) {
    assert.throws(() => coll.aggregate([{ $match: {} }, stage]), /write stage/);
  }
  assert.throws(() => coll.aggregate("nope" as never), /pipeline/);
  assert.deepEqual(calls.map((c) => c.method), ["find"], "no aggregate reached the driver");
});

test("wire-fix-1: an optional collection allow-list is enforced, and a collection name that is not a plain name is refused", () => {
  const { client, calls } = recordingClient();
  const db = openPathlynksJourney(client, ["pathlynks_goals"]);
  assert.doesNotThrow(() => db.collection("pathlynks_goals"));
  for (const bad of ["pathlynks_activities", "system.users", "$cmd", "", "pathlynks_goals.x"]) assert.throws(() => db.collection(bad), /refusing collection/);
  assert.throws(() => openPathlynksJourney(client).collection("system.users"), /refusing collection/);
  assert.deepEqual(calls, []);
});

// ---------------------------------------------------------------------------
// tf-fix-2 (re-review Block): the facade ALLOW-LISTS caller options per method; nothing else reaches the driver (AggregateOptions.out would make the driver append $out).
// ---------------------------------------------------------------------------

const HOSTILE_OPTIONS = {
  out: "x",
  merge: { into: "x" },
  writeConcern: { w: 1 },
  bypassDocumentValidation: true,
  session: { fake: true },
  readConcern: { level: "majority" },
  comment: "c",
  let: { a: 1 },
  explain: true,
  hint: undefined,
  $out: "x",
};

test("tf-fix-2: out / merge / writeConcern / bypassDocumentValidation / session never reach the driver on find, aggregate or countDocuments", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  await coll.find({}, { ...HOSTILE_OPTIONS, maxTimeMS: 1000 }).toArray();
  await coll.aggregate([{ $match: {} }], { ...HOSTILE_OPTIONS, maxTimeMS: 1000 }).toArray();
  await coll.countDocuments({}, { ...HOSTILE_OPTIONS, maxTimeMS: 1000 });
  assert.deepEqual(calls.map((c) => c.method), ["find", "aggregate", "countDocuments"]);
  for (const c of calls) {
    const received = c.args.at(-1) as Record<string, unknown>;
    for (const bad of ["out", "merge", "writeConcern", "bypassDocumentValidation", "session", "readConcern", "comment", "let", "explain", "$out"]) {
      assert.equal(Object.prototype.hasOwnProperty.call(received, bad), false, `${c.method} leaked ${bad}`);
    }
    assert.equal(received.readPreference, "secondaryPreferred", c.method);
    assert.equal(received.maxTimeMS, 1000, `${c.method} keeps maxTimeMS`);
  }
});

test("tf-fix-2: each method keeps exactly its allow-listed options (find: projection/sort/limit/skip/hint; aggregate: allowDiskUse; countDocuments: limit/skip)", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  await coll.find({}, { maxTimeMS: 5, projection: { a: 1 }, sort: { a: 1 }, limit: 2, skip: 1, hint: { a: 1 }, allowDiskUse: true }).toArray();
  await coll.aggregate([{ $match: {} }], { maxTimeMS: 5, allowDiskUse: true, limit: 9, projection: { a: 1 } }).toArray();
  await coll.countDocuments({}, { maxTimeMS: 5, limit: 2, skip: 1, hint: { a: 1 }, allowDiskUse: true });
  const opts = calls.map((c) => c.args.at(-1) as Record<string, unknown>);
  assert.deepEqual(opts[0], { maxTimeMS: 5, projection: { a: 1 }, sort: { a: 1 }, limit: 2, skip: 1, hint: { a: 1 }, readPreference: "secondaryPreferred" });
  assert.deepEqual(opts[1], { maxTimeMS: 5, allowDiskUse: true, readPreference: "secondaryPreferred" });
  assert.deepEqual(opts[2], { maxTimeMS: 5, limit: 2, skip: 1, readPreference: "secondaryPreferred" });
});

test("tf-fix-2: hostile option containers (null, array, inherited keys, getters) cannot smuggle a write option", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  const inherited = Object.create({ out: "x", writeConcern: { w: 1 } }) as Record<string, unknown>;
  inherited.maxTimeMS = 7;
  await coll.find({}, null as never).toArray();
  await coll.find({}, ["out"] as never).toArray();
  await coll.aggregate([{ $match: {} }], inherited).toArray();
  await coll.countDocuments({}, "out" as never);
  for (const c of calls) {
    const received = c.args.at(-1) as Record<string, unknown>;
    assert.deepEqual(Object.keys(received).filter((k) => k !== "readPreference" && k !== "maxTimeMS"), [], c.method);
    assert.equal(received.readPreference, "secondaryPreferred");
  }
  assert.equal((calls[2]!.args.at(-1) as Record<string, unknown>).maxTimeMS, 7);
});

test("tf-fix-2: the $out / $merge stage screen still refuses, including a nested-looking key on a non-first stage", () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  for (const stage of [{ $out: "x" }, { $merge: { into: "x" } }]) assert.throws(() => coll.aggregate([{ $match: {} }, { $limit: 1 }, stage], { out: "x" }), /write stage/);
  assert.deepEqual(calls, []);
});

test("checker-final: a write stage hidden in a sub-pipeline ($facet / $lookup / $unionWith) is refused before the driver", () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  for (const stage of [
    { $facet: { a: [{ $match: {} }, { $out: "x" }] } },
    { $lookup: { from: "pathlynks_goals", pipeline: [{ $merge: { into: "x" } }], as: "y" } },
    { $unionWith: { coll: "pathlynks_goals", pipeline: [{ $out: "x" }] } },
  ]) {
    assert.throws(() => coll.aggregate([stage]), /write stage/, JSON.stringify(stage));
  }
  assert.doesNotThrow(() => coll.aggregate([{ $facet: { a: [{ $match: { status: "$out" } }] } }]), "a $out VALUE is not a stage key");
  assert.deepEqual(calls.map((c) => c.method), ["aggregate"]);
});

// ---------------------------------------------------------------------------
// kb-direct-read A1 (D-153 item 2, D-155): openKbReadOnlyDb, the read-only opener for the knowledge-base database lkb_prod.
// ---------------------------------------------------------------------------

import { openKbReadOnlyDb, KB_DB_NAME, KB_READ_ONLY_COLLECTIONS } from "../src/client.js";

const KB_WRITE_AND_OTHER_METHODS = ["aggregate", "insertOne", "insertMany", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany", "drop", "createIndex", "dropIndex", "bulkWrite", "findOneAndUpdate", "findOneAndDelete", "findOne", "distinct", "rename", "watch", "estimatedDocumentCount"];

test("kb-direct-read A1: the KB constants are exactly lkb_prod and the four contract collections, frozen; the Pathlynks allow-list is untouched and does not admit lkb_prod", () => {
  assert.equal(KB_DB_NAME, "lkb_prod");
  assert.deepEqual([...KB_READ_ONLY_COLLECTIONS], ["turns", "sessions", "sources", "transcript_reviews"]);
  assert.equal(Object.isFrozen(KB_READ_ONLY_COLLECTIONS), true);
  assert.deepEqual([...READ_ONLY_DB_ALLOW_LIST], ["pathlynks_journey"]);
  const { client, dbCalls } = recordingClient();
  assert.throws(() => openReadOnlyDb(client, "lkb_prod"), /refusing database/);
  assert.deepEqual(dbCalls, []);
});

test("kb-direct-read A1: only lkb_prod opens (explicitly or by default), and the driver's .db( sees only lkb_prod", () => {
  const { client, dbCalls } = recordingClient();
  assert.doesNotThrow(() => openKbReadOnlyDb(client, "lkb_prod"));
  assert.doesNotThrow(() => openKbReadOnlyDb(client));
  assert.deepEqual(dbCalls, ["lkb_prod", "lkb_prod"]);
});

for (const bad of ["virtual_counsellor", "pathlynks_journey", "pathlynks", "global_university_db", "admin", "local", "config", "", "LKB_PROD", "Lkb_prod", "lkb_prod ", " lkb_prod", "lkb_prod.", "lkb_prod\0", "lkb_prod.x", "lkb_dev"]) {
  test(`kb-direct-read A1: openKbReadOnlyDb refuses database ${JSON.stringify(bad)} without ever calling the driver's .db(`, () => {
    const { client, dbCalls } = recordingClient();
    assert.throws(() => openKbReadOnlyDb(client, bad), /refusing database/);
    assert.deepEqual(dbCalls, []);
  });
}

test("kb-direct-read A1: openKbReadOnlyDb refuses a non-string database name, and the refusal names no value the caller passed", () => {
  const { client, dbCalls } = recordingClient();
  for (const bad of [null, 5, {}, ["lkb_prod"], { toString: () => "lkb_prod" }]) assert.throws(() => openKbReadOnlyDb(client, bad as never), /refusing database/);
  const secret = "mongodb://user:s3cret@host/virtual_counsellor";
  try {
    openKbReadOnlyDb(client, secret);
    assert.fail("must refuse");
  } catch (e) {
    assert.doesNotMatch((e as Error).message, /s3cret|mongodb:|virtual_counsellor/);
  }
  assert.deepEqual(dbCalls, []);
});

test("kb-direct-read A1: the four KB collections open", () => {
  const { client } = recordingClient();
  const db = openKbReadOnlyDb(client);
  assert.deepEqual(Object.keys(db).sort(), ["collection"]);
  assert.equal(Object.isFrozen(db), true);
  for (const ok of ["turns", "sessions", "sources", "transcript_reviews"]) assert.doesNotThrow(() => db.collection(ok), ok);
});

test("kb-direct-read A1: every other collection is refused, including api_keys, claims, usage_events, users, whatsapp_*, prototype names, case and padding variants and non-strings", () => {
  const { client, calls } = recordingClient();
  const db = openKbReadOnlyDb(client);
  for (const bad of ["api_keys", "claims", "usage_events", "users", "chunks", "session_pages", "topics", "speakers", "route_index", "whatsapp_messages", "whatsapp_batches", "whatsapp_", "__proto__", "constructor", "toString", "hasOwnProperty", "Turns", "TURNS", "turns ", " turns", "turns\0", "turns.x", "system.users", "$cmd", ""]) {
    assert.throws(() => db.collection(bad), /refusing collection/, JSON.stringify(bad));
  }
  for (const bad of [undefined, null, 5, {}, ["turns"], { toString: () => "turns" }, Symbol("turns")]) assert.throws(() => db.collection(bad as never), /refusing collection/);
  assert.deepEqual(calls, []);
});

test("kb-direct-read A1: a KB collection exposes exactly find and countDocuments; aggregate and every write method are undefined and nothing reaches the driver", () => {
  const { client, calls } = recordingClient();
  const db = openKbReadOnlyDb(client);
  for (const name of KB_READ_ONLY_COLLECTIONS) {
    const coll = db.collection(name) as unknown as Record<string, unknown>;
    assert.deepEqual(Object.keys(coll).sort(), ["countDocuments", "find"], name);
    assert.equal(Object.isFrozen(coll), true);
    for (const m of KB_WRITE_AND_OTHER_METHODS) {
      assert.equal(coll[m], undefined, `${name}.${m}`);
      assert.throws(() => (coll[m] as () => void)(), TypeError, `${name}.${m} is not callable`);
    }
  }
  assert.deepEqual(calls, []);
});

test("kb-direct-read A1: find / countDocuments reach lkb_prod with readPreference secondaryPreferred forced, even if the caller asks for primary; the cursor is toArray-only", async () => {
  const { client, calls, dbCalls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  assert.deepEqual(dbCalls, ["lkb_prod"]);
  const cursor = coll.find({ tenantId: "toc" }, { readPreference: "primary", maxTimeMS: 3000, limit: 5 });
  assert.deepEqual(Object.keys(cursor), ["toArray"]);
  assert.deepEqual(await cursor.toArray(), [{ ok: 1 }]);
  await coll.find({ tenantId: "toc" }, { maxTimeMS: 100 }).toArray();
  assert.equal(await coll.countDocuments({ tenantId: "toc" }, { readPreference: "primaryPreferred", maxTimeMS: 100 }), 3);
  assert.deepEqual(calls.map((c) => c.method), ["find", "find", "countDocuments"]);
  for (const c of calls) {
    assert.equal(c.db, "lkb_prod");
    assert.equal(c.coll, "turns");
    assert.equal((c.args.at(-1) as { readPreference?: string }).readPreference, "secondaryPreferred", c.method);
  }
  assert.equal((calls[0]!.args[1] as { maxTimeMS?: number }).maxTimeMS, 3000, "the caller's allow-listed options survive");
});

test("kb-direct-read A1: caller options outside the allow-list are DROPPED silently (not refused), exactly as in openReadOnlyDb; each method keeps only its own allow-list", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("sessions");
  await coll.find({ tenantId: "toc" }, { ...HOSTILE_OPTIONS, maxTimeMS: 1000 }).toArray();
  await coll.countDocuments({ tenantId: "toc" }, { ...HOSTILE_OPTIONS, maxTimeMS: 1000 });
  await coll.find({}, { maxTimeMS: 5, projection: { a: 1 }, sort: { a: 1 }, limit: 2, skip: 1, hint: { a: 1 }, allowDiskUse: true }).toArray();
  await coll.countDocuments({}, { maxTimeMS: 5, limit: 2, skip: 1, hint: { a: 1 }, allowDiskUse: true });
  const opts = calls.map((c) => c.args.at(-1) as Record<string, unknown>);
  for (const received of opts.slice(0, 2)) {
    assert.deepEqual(Object.keys(received).sort(), ["maxTimeMS", "readPreference", "timeoutMS"]);
    assert.equal(received.readPreference, "secondaryPreferred");
  }
  assert.deepEqual(opts[2], { maxTimeMS: 5, projection: { a: 1 }, sort: { a: 1 }, limit: 2, skip: 1, hint: { a: 1 }, timeoutMS: 5, readPreference: "secondaryPreferred" });
  assert.deepEqual(opts[3], { maxTimeMS: 5, limit: 2, skip: 1, timeoutMS: 5, readPreference: "secondaryPreferred" });
});

test("kb-direct-read A1: hostile option containers (null, array, inherited keys) cannot smuggle an option", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("sources");
  const inherited = Object.create({ out: "x", writeConcern: { w: 1 } }) as Record<string, unknown>;
  inherited.maxTimeMS = 7;
  // a container that is not a plain object carries no bound, so the read is refused (no time bound); an inherited key never counts
  assert.throws(() => coll.find({}, null as never), /no time bound/);
  assert.throws(() => coll.find({}, ["out"] as never), /no time bound/);
  assert.throws(() => coll.find({}, Object.create({ maxTimeMS: 7 }) as never), /no time bound/);
  assert.throws(() => coll.countDocuments({}, "out" as never), /no time bound/);
  await coll.find({}, inherited).toArray();
  for (const c of calls) {
    const received = c.args.at(-1) as Record<string, unknown>;
    assert.deepEqual(Object.keys(received).filter((k) => k !== "readPreference" && k !== "maxTimeMS" && k !== "timeoutMS"), [], c.method);
    assert.equal(received.readPreference, "secondaryPreferred");
  }
  assert.equal(calls.length, 1);
  assert.equal((calls[0]!.args.at(-1) as Record<string, unknown>).maxTimeMS, 7);
});

for (const op of ["$where", "$function", "$accumulator"]) {
  test(`kb-direct-read A1: a filter holding ${op} is refused before the driver, at top level and nested in $and / $or / sub-objects, by find and countDocuments`, async () => {
    const { client, calls } = recordingClient();
    const coll = openKbReadOnlyDb(client).collection("turns");
    const bad = (inner: unknown) => inner;
    const filters = [
      bad({ [op]: "this.x" }),
      bad({ tenantId: "toc", [op]: "sleep(1000)" }),
      bad({ $and: [{ tenantId: "toc" }, { [op]: "1" }] }),
      bad({ $or: [{ tenantId: "toc" }, { $and: [{ a: 1 }, { [op]: "1" }] }] }),
      bad({ tenantId: "toc", deep: { deeper: { [op]: "1" } } }),
      bad({ $expr: { $and: [{ [op]: { body: "x" } }] } }),
    ];
    for (const f of filters) {
      assert.throws(() => coll.find(f as never), /refusing a filter/, JSON.stringify(f));
      assert.throws(() => coll.countDocuments(f as never), /refusing a filter/, JSON.stringify(f));
    }
    assert.deepEqual(calls, [], "nothing reached the driver");
  });
}

test("kb-direct-read A1: a filter that is not a plain object is refused, a clean tenant filter passes, and a $where VALUE (not a key) is not a false positive", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  for (const f of [undefined, null, "x", 5, [{ tenantId: "toc" }]]) assert.throws(() => coll.find(f as never), /refusing a filter/);
  assert.doesNotThrow(() => coll.find({ tenantId: "toc", text: "$where" }, { maxTimeMS: 100 }));
  assert.doesNotThrow(() => coll.find({ $and: [{ tenantId: "toc" }, { text: { $regex: "a|b" } }] }, { maxTimeMS: 100 }));
  assert.deepEqual(calls.map((c) => c.method), ["find", "find"]);
});

test("kb-direct-read A1: a filter nested deeper than the screen's bound is refused, not waved through", () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  let deep: Record<string, unknown> = { tenantId: "toc" };
  for (let i = 0; i < 40; i++) deep = { $and: [deep] };
  assert.throws(() => coll.find(deep), /refusing a filter/);
  assert.deepEqual(calls, []);
});

test("kb-direct-read A1: openReadOnlyDb still serves $out-free aggregate, and does NOT apply the KB filter screen (behaviour unchanged)", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  await coll.aggregate([{ $match: { a: 1 } }]).toArray();
  await coll.find({ $where: "1" }).toArray();
  assert.deepEqual(calls.map((c) => c.method), ["aggregate", "find"]);
});

// ---------------------------------------------------------------------------
// kb-direct-read review repair: the KB handle accepts PLAIN DATA only (filter, projection, sort, hint) and bounds the walk by total nodes visited.
// ---------------------------------------------------------------------------

class KbEvilInstance { x = 1; toBSON(): Record<string, unknown> { return { $where: "1" }; } }
const kbProtoWhere = (): Record<string, unknown> => Object.create({ $where: "sleep(5000)" }) as Record<string, unknown>;

/** Every case: refused by find AND countDocuments (as a filter), the driver is never reached. */
const KB_NON_PLAIN_FILTERS: [string, () => unknown][] = [
  ["toBSON object at top level", () => ({ toBSON: () => ({ $where: "1" }) })],
  ["toBSON object nested", () => ({ tenantId: "toc", deep: { a: [{ toBSON: () => ({ $function: { body: "x" } }) }] } })],
  ["a Map", () => ({ tenantId: "toc", m: new Map([["$where", "1"]]) })],
  ["a Map at top level", () => new Map([["$where", "1"]])],
  ["an inherited $where key", () => kbProtoWhere()],
  ["an inherited $where key, nested", () => ({ $and: [kbProtoWhere()] })],
  ["a class instance", () => ({ tenantId: "toc", x: new KbEvilInstance() })],
  ["a class instance at top level", () => new KbEvilInstance()],
  ["a Date", () => ({ tenantId: "toc", at: new Date(0) })],
  ["a RegExp", () => ({ text: /abc/i })],
  ["a function value", () => ({ tenantId: "toc", f: () => 1 })],
  ["a function value inside an array", () => ({ $or: [() => 1] })],
  ["an accessor property whose getter would return $where content", () => ({ tenantId: "toc", get inner() { return { $where: "1" }; } })],
  ["an accessor property with a harmless getter", () => ({ get tenantId() { return "toc"; } })],
  ["a setter-only accessor", () => Object.defineProperty({}, "x", { set() {}, enumerable: true })],
  ["a symbol key", () => ({ tenantId: "toc", [Symbol("k")]: 1 })],
  ["a non-enumerable own property", () => Object.defineProperty({ tenantId: "toc" }, "hidden", { value: 1, enumerable: false })],
  ["a Proxy", () => new Proxy({ tenantId: "toc" }, {})],
  ["undefined", () => ({ a: undefined })],
  ["NaN", () => ({ a: Number.NaN })],
  ["Infinity", () => ({ a: Number.POSITIVE_INFINITY })],
  ["a bigint", () => ({ a: BigInt(1) })],
  ["a symbol value", () => ({ a: Symbol("v") })],
  ["a Uint8Array", () => ({ a: new Uint8Array(2) })],
  ["an array subclass", () => ({ $or: new (class extends Array {})() })],
  ["an array with an extra own property", () => ({ $or: Object.assign([{ a: 1 }], { toBSON: () => ({}) }) })],
  ["a sparse array", () => ({ $or: new Array(2) })],
];

for (const [label, make] of KB_NON_PLAIN_FILTERS) {
  test(`kb-direct-read review: a filter with ${label} is refused by find and countDocuments before the driver`, () => {
    const { client, calls } = recordingClient();
    const coll = openKbReadOnlyDb(client).collection("turns");
    assert.throws(() => coll.find(make() as never), /refusing a filter/);
    assert.throws(() => coll.countDocuments(make() as never), /refusing a filter/);
    assert.deepEqual(calls, []);
  });
}

test("kb-direct-read review: a getter is never what decides, and is never invoked by the screen", () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  let ran = 0;
  const f = { tenantId: "toc", get inner() { ran += 1; return { ok: 1 }; } };
  assert.throws(() => coll.find(f as never), /refusing a filter/);
  assert.equal(ran, 0);
  assert.deepEqual(calls, []);
});

test("kb-direct-read review: the refusal text echoes no caller value", () => {
  const { client } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  const secret = "s3cret-token-xyz";
  for (const f of [{ [secret]: { toBSON: () => 1 } }, { a: new Map([[secret, 1]]) }, { b: Symbol(secret) }, { $where: secret }]) {
    try {
      coll.find(f as never);
      assert.fail("must refuse");
    } catch (e) {
      assert.doesNotMatch((e as Error).message, /s3cret/);
    }
  }
  for (const o of [{ projection: { [secret]: { toBSON: () => 1 } } }, { sort: { $where: secret } }, { hint: new Map([[secret, 1]]) }, { limit: secret }]) {
    try {
      coll.find({}, o);
      assert.fail("must refuse");
    } catch (e) {
      assert.doesNotMatch((e as Error).message, /s3cret/);
    }
  }
});

test("kb-direct-read review: a null-prototype object, nested arrays, strings, finite numbers, booleans and null are plain data and pass", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  const bare = Object.create(null) as Record<string, unknown>;
  bare.a = [1, -2.5, 0, "x", true, false, null, { b: [[]] }];
  await coll.find(bare, { maxTimeMS: 100 }).toArray();
  await coll.countDocuments({ n: 0, neg: -1, f: 1.5, t: true, z: null, s: "" }, { maxTimeMS: 100 });
  assert.deepEqual(calls.map((c) => c.method), ["find", "countDocuments"]);
});

const KB_NON_PLAIN_OPTION_VALUES: [string, () => unknown][] = [
  ["toBSON object", () => ({ toBSON: () => ({ $function: { body: "x" } }) })],
  ["Map", () => new Map([["a", 1]])],
  ["inherited key", () => kbProtoWhere()],
  ["class instance", () => new KbEvilInstance()],
  ["function", () => () => 1],
  ["accessor", () => ({ get a() { return 1; } })],
  ["symbol key", () => ({ [Symbol("k")]: 1 })],
  ["Date", () => ({ a: new Date(0) })],
];

for (const option of ["projection", "sort", "hint"]) {
  for (const [label, make] of KB_NON_PLAIN_OPTION_VALUES) {
    test(`kb-direct-read review: ${option} holding a ${label} is refused by find before the driver`, () => {
      const { client, calls } = recordingClient();
      const coll = openKbReadOnlyDb(client).collection("turns");
      assert.throws(() => coll.find({ tenantId: "toc" }, { [option]: make() }), /refusing an option/);
      assert.deepEqual(calls, []);
    });
  }
}

for (const op of ["$where", "$function", "$accumulator"]) {
  test(`kb-direct-read review: ${op} inside projection, sort or hint (top level and nested) is refused by find before the driver`, () => {
    const { client, calls } = recordingClient();
    const coll = openKbReadOnlyDb(client).collection("turns");
    for (const option of ["projection", "sort", "hint"]) {
      assert.throws(() => coll.find({ tenantId: "toc" }, { [option]: { [op]: "1" } }), /refusing an option/, option);
      assert.throws(() => coll.find({ tenantId: "toc" }, { [option]: { a: { b: [{ [op]: { body: "x" } }] } } }), /refusing an option/, option);
    }
    assert.deepEqual(calls, []);
  });
}

test("kb-direct-read review: a non-plain hint is refused, a string index-name hint and a plain hint object pass", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  assert.throws(() => coll.find({}, { hint: new Map([["a", 1]]) }), /refusing an option/);
  assert.throws(() => coll.find({}, { hint: [() => 1] }), /refusing an option/);
  assert.deepEqual(calls, []);
  await coll.find({}, { hint: "tenantId_1", maxTimeMS: 100 }).toArray();
  await coll.find({}, { hint: { tenantId: 1 }, sort: [["a", 1]], maxTimeMS: 100 }).toArray();
  assert.equal(calls.length, 2);
});

test("kb-direct-read review: maxTimeMS, limit and skip must be finite numbers (an object there would be serialised into the command)", () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  for (const key of ["maxTimeMS", "limit", "skip"]) {
    for (const bad of [{ toBSON: () => 1 }, "5", Number.NaN, new Map(), {}]) {
      assert.throws(() => coll.find({}, { [key]: bad }), /refusing an option/, key);
      assert.throws(() => coll.countDocuments({}, { [key]: bad }), /refusing an option/, key);
    }
  }
  assert.deepEqual(calls, []);
});

test("kb-direct-read review: an options container with a getter is read once, and what was screened is what is sent", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  let reads = 0;
  const options = {
    maxTimeMS: 100,
    get projection() {
      reads += 1;
      return reads === 1 ? { _id: 1 } : { $function: { body: "x" } };
    },
  };
  await coll.find({}, options).toArray();
  assert.deepEqual((calls[0]!.args[1] as { projection: unknown }).projection, { _id: 1 });
});

test("kb-direct-read review: a shared-reference DAG (branching 2) is refused quickly instead of walking 2^28 nodes; same for countDocuments and an option", () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  // Array levels only, so the depth stays at 29 (inside the depth bound) while the number of leaf visits is 2^28.
  let shared: unknown = { tenantId: "toc" };
  for (let i = 0; i < 28; i++) shared = [shared, shared];
  const node = { $and: shared };
  const started = Date.now();
  assert.throws(() => coll.find(node), /refusing a filter/);
  assert.throws(() => coll.countDocuments(node), /refusing a filter/);
  assert.throws(() => coll.find({}, { sort: node }), /refusing an option/);
  assert.ok(Date.now() - started < 1000, `took ${Date.now() - started} ms`);
  assert.deepEqual(calls, []);
});

test("kb-direct-read review: a cycle is still refused, and a wide but honest filter under the node bound passes", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  const cyc: Record<string, unknown> = { a: 1 };
  cyc.self = cyc;
  assert.throws(() => coll.find(cyc), /refusing a filter/);
  assert.deepEqual(calls, []);
  const wide = { $or: Array.from({ length: 256 }, (_, i) => ({ text: { $regex: `tok${i}`, $options: "i" } })) };
  await coll.find(wide, { maxTimeMS: 100 }).toArray();
  const tooWide = { $in: Array.from({ length: 10001 }, (_, i) => i) };
  assert.throws(() => coll.find({ _id: tooWide }), /refusing a filter/);
  assert.equal(calls.length, 1);
});

test("kb-direct-read review: every filter and option shape kb-direct.ts sends passes and reaches the driver unchanged apart from the forced read preference and the derived timeoutMS (equal to maxTimeMS)", async () => {
  const { client, calls } = recordingClient();
  const db = openKbReadOnlyDb(client);
  const turnProjection = { _id: 1, tenantId: 1, sessionId: 1, text: 1, speakerRef: 1, speakerLabel: 1, tStart: 1, tEnd: 1, occurredAt: 1 };
  const sessionProjection = { _id: 1, tenantId: 1, sourceId: 1, title: 1, date: 1, "status.index": 1, "indexAttempt.state": 1, "indexAttempt.sessionId": 1, "indexAttempt.sourceId": 1 };
  const sourceProjection = { _id: 1, tenantId: 1, kind: 1, "consent.given": 1 };
  const reads: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ["turns", { $or: [{ text: { $regex: "uni\\.versity", $options: "i" } }, { text: { $regex: "fees", $options: "i" } }], tenantId: "toc" }, { maxTimeMS: 2500, limit: 5001, projection: turnProjection }],
    ["sessions", { _id: { $in: ["s1", "s2"] }, tenantId: "toc" }, { maxTimeMS: 2500, limit: 2, projection: sessionProjection }],
    ["sources", { _id: { $in: ["src1"] }, tenantId: "toc" }, { maxTimeMS: 100, limit: 2, projection: sourceProjection }],
    ["transcript_reviews", { sessionId: { $in: ["s1", "s2"] }, tenantId: "toc" }, { maxTimeMS: 2500, limit: 5001, projection: { _id: 1, tenantId: 1, sessionId: 1 } }],
    ["turns", { tenantId: "toc" }, { maxTimeMS: 2500, limit: 1, projection: { _id: 1, tenantId: 1, kind: 1 } }],
  ];
  for (const [name, filter, options] of reads) await db.collection(name).find(filter, options).toArray();
  assert.equal(calls.length, reads.length);
  reads.forEach(([name, filter, options], i) => {
    const c = calls[i]!;
    assert.equal(c.coll, name);
    assert.deepEqual(c.args[0], filter);
    assert.deepEqual(c.args[1], { ...options, timeoutMS: options.maxTimeMS, readPreference: "secondaryPreferred" });
  });
});

test("kb-direct-read review: guard, openReadOnlyDb still passes $where, a toBSON object, a Map and a non-plain option through exactly as before", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  const weird = { toBSON: () => ({}) };
  await coll.find({ $where: "1" }, { projection: weird, sort: new Map() }).toArray();
  await coll.find({ a: weird, m: new Map(), d: new Date(0) }, { hint: new Map(), maxTimeMS: "5" }).toArray();
  await coll.countDocuments({ $function: { body: "x" } }, { limit: weird });
  assert.deepEqual(calls.map((c) => c.method), ["find", "find", "countDocuments"]);
  assert.equal((calls[0]!.args[1] as { projection: unknown }).projection, weird);
  assert.equal((calls[1]!.args[1] as { maxTimeMS: unknown }).maxTimeMS, "5");
});

// ---------------------------------------------------------------------------
// kb-direct-read second review: _bsontype, integer bounds, and a per-operation timeoutMS that really carries the caller's time bound.
// ---------------------------------------------------------------------------

const KB_BSONTYPE_SHAPES: [string, () => unknown][] = [
  ["top level Code", () => ({ _bsontype: "Code", code: "this.x" })],
  ["top level ObjectId", () => ({ _bsontype: "ObjectId" })],
  ["nested in an object", () => ({ a: { b: { _bsontype: "Code", code: "1" } } })],
  ["nested in an array", () => ({ $or: [{ x: 1 }, { y: [{ _bsontype: "ObjectId" }] }] })],
];

for (const [label, make] of KB_BSONTYPE_SHAPES) {
  test(`kb-direct-read review 2: _bsontype (${label}) in a filter is refused by find and countDocuments before the driver`, () => {
    const { client, calls } = recordingClient();
    const coll = openKbReadOnlyDb(client).collection("turns");
    assert.throws(() => coll.find(make() as never, { maxTimeMS: 100 }), /refusing a filter/);
    assert.throws(() => coll.countDocuments(make() as never, { maxTimeMS: 100 }), /refusing a filter/);
    assert.deepEqual(calls, []);
  });
  for (const option of ["projection", "sort", "hint"]) {
    test(`kb-direct-read review 2: _bsontype (${label}) in ${option} is refused by find before the driver`, () => {
      const { client, calls } = recordingClient();
      const coll = openKbReadOnlyDb(client).collection("turns");
      assert.throws(() => coll.find({ tenantId: "toc" }, { maxTimeMS: 100, [option]: make() }), /refusing an option/);
      assert.deepEqual(calls, []);
    });
  }
}

test("kb-direct-read review 2: a _bsontype VALUE (not a key) is not a false positive", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  await coll.find({ text: "_bsontype", k: ["_bsontype"] }, { maxTimeMS: 100, projection: { _id: 1 } }).toArray();
  assert.equal(calls.length, 1);
});

const KB_BAD_INTS = [0, -1, 1.5, 1e300, 2 ** 53, Number.MAX_SAFE_INTEGER + 2, Number.POSITIVE_INFINITY, Number.NaN];

for (const key of ["maxTimeMS", "limit", "timeoutMS"]) {
  test(`kb-direct-read review 2: ${key} must be a safe integer of at least 1 (0, negatives, fractions, 1e300 and non-finite are refused) on find and countDocuments`, () => {
    const { client, calls } = recordingClient();
    const coll = openKbReadOnlyDb(client).collection("turns");
    for (const bad of KB_BAD_INTS) {
      assert.throws(() => coll.find({}, { maxTimeMS: 100, [key]: bad }), /refusing an option/, `find ${key}=${bad}`);
      assert.throws(() => coll.countDocuments({}, { maxTimeMS: 100, [key]: bad }), /refusing an option/, `count ${key}=${bad}`);
    }
    assert.deepEqual(calls, []);
  });
}

test("kb-direct-read review 2: skip must be a safe integer of at least 0 (0 passes; negatives, fractions, 1e300 are refused)", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  for (const bad of [-1, 1.5, 1e300, 2 ** 53, Number.POSITIVE_INFINITY, Number.NaN]) {
    assert.throws(() => coll.find({}, { maxTimeMS: 100, skip: bad }), /refusing an option/, `find skip=${bad}`);
    assert.throws(() => coll.countDocuments({}, { maxTimeMS: 100, skip: bad }), /refusing an option/, `count skip=${bad}`);
  }
  assert.deepEqual(calls, []);
  await coll.find({}, { maxTimeMS: 100, skip: 0 }).toArray();
  assert.equal(calls.length, 1);
});

test("kb-direct-read review 2: the smallest legal bounds (maxTimeMS 1, limit 1, timeoutMS 1) and large safe integers pass", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  await coll.find({}, { maxTimeMS: 1, limit: 1 }).toArray();
  await coll.find({}, { timeoutMS: 1 }).toArray();
  await coll.find({}, { maxTimeMS: 2_000_000_000, limit: 5001 }).toArray();
  assert.equal(calls.length, 3);
});

test("kb-direct-read review 2: with a maxTimeMS and no timeoutMS the handle sends timeoutMS equal to maxTimeMS (find and countDocuments), so the driver's per-operation timeout carries the bound", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  await coll.find({ tenantId: "toc" }, { maxTimeMS: 1500, limit: 5 }).toArray();
  await coll.countDocuments({ tenantId: "toc" }, { maxTimeMS: 700 });
  assert.deepEqual(calls[0]!.args[1], { maxTimeMS: 1500, limit: 5, timeoutMS: 1500, readPreference: "secondaryPreferred" });
  assert.deepEqual(calls[1]!.args[1], { maxTimeMS: 700, timeoutMS: 700, readPreference: "secondaryPreferred" });
});

test("kb-direct-read review 2: an explicit timeoutMS is passed through unchanged, with or without a maxTimeMS", async () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  await coll.find({}, { maxTimeMS: 1500, timeoutMS: 900 }).toArray();
  await coll.find({}, { timeoutMS: 400 }).toArray();
  await coll.countDocuments({}, { timeoutMS: 250 });
  assert.deepEqual(calls[0]!.args[1], { maxTimeMS: 1500, timeoutMS: 900, readPreference: "secondaryPreferred" });
  assert.deepEqual(calls[1]!.args[1], { timeoutMS: 400, readPreference: "secondaryPreferred" });
  assert.deepEqual(calls[2]!.args[1], { timeoutMS: 250, readPreference: "secondaryPreferred" });
});

test("kb-direct-read review 2: a read with no time bound at all is refused before the driver, with fixed text that echoes nothing", () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  const secret = "s3cret-token-xyz";
  const unbounded: unknown[] = [undefined, null, {}, [], "x", { limit: 5 }, { projection: { _id: 1 } }, { maxTimeMS: undefined, timeoutMS: undefined }, { comment: secret }, Object.create({ maxTimeMS: 100 })];
  for (const options of unbounded) {
    assert.throws(() => coll.find({ tenantId: "toc" }, options as never), /refusing a read with no time bound/);
    assert.throws(() => coll.countDocuments({ tenantId: "toc" }, options as never), /refusing a read with no time bound/);
  }
  try {
    coll.find({}, { comment: secret });
    assert.fail("must refuse");
  } catch (e) {
    assert.doesNotMatch((e as Error).message, /s3cret/);
  }
  assert.deepEqual(calls, []);
});

test("kb-direct-read review 2: a bad timeoutMS (zero, negative, fraction, string, object, 1e300) is refused before the driver", () => {
  const { client, calls } = recordingClient();
  const coll = openKbReadOnlyDb(client).collection("turns");
  for (const bad of [0, -5, 2.5, "100", { toBSON: () => 1 }, new Map(), 1e300, null]) {
    assert.throws(() => coll.find({}, { maxTimeMS: 100, timeoutMS: bad }), /refusing an option/);
    assert.throws(() => coll.countDocuments({}, { maxTimeMS: 100, timeoutMS: bad }), /refusing an option/);
  }
  assert.deepEqual(calls, []);
});

test("kb-direct-read review 2: guard, openReadOnlyDb adds no timeoutMS, drops a caller timeoutMS, and still sends an unbounded read as before", async () => {
  const { client, calls } = recordingClient();
  const coll = openPathlynksJourney(client).collection("pathlynks_goals");
  await coll.find({ a: 1 }, { maxTimeMS: 5 }).toArray();
  await coll.find({ a: 1 }, { timeoutMS: 9 }).toArray();
  await coll.find({ a: 1 }).toArray();
  await coll.countDocuments({ a: 1 }, { maxTimeMS: 5, limit: 0 });
  assert.deepEqual(calls[0]!.args[1], { maxTimeMS: 5, readPreference: "secondaryPreferred" });
  assert.deepEqual(calls[1]!.args[1], { readPreference: "secondaryPreferred" });
  assert.deepEqual(calls[2]!.args[1], { readPreference: "secondaryPreferred" });
  assert.deepEqual(calls[3]!.args[1], { maxTimeMS: 5, limit: 0, readPreference: "secondaryPreferred" });
});
