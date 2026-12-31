import test from "node:test";
import assert from "node:assert/strict";
import { matches, compare, key, saved } from "../src/lib/history";
import { manual, property, query, type Result } from "../src/lib/sources/types";
import { search } from "../src/lib/sources";
const q = query.parse({});
const at = new Date().toISOString();
const p = property.parse({
  url: "https://suumo.jp/chintai/test/",
  source: "SUUMO",
  rent: 80000,
  fee: 5000,
  address: "大田区西馬込",
  features: ["楽器相談可"],
  at,
});
const r: Result = {
  source: "SUUMO",
  status: "manual",
  message: "manual",
  properties: [],
  applied: [],
};
const now = {
  data: { searchedAt: at, completedAt: at, results: [r] },
  q,
  rows: [p],
};
test("no network, no fabricated listings", async (t) => {
  const spy = t.mock.method(globalThis, "fetch", () => {
    throw Error();
  });
  const rows = await search({ ...q, localOnly: true });
  assert.equal(rows.length, 3);
  assert.ok(rows.every((v) => v.status === "manual" && !v.properties.length));
  assert.equal(spy.mock.callCount(), 0);
});
test("isolate failures, redact, abort slow requests", async () => {
  let aborted = false;
  const rows = await search(
    q,
    [
      manual("SUUMO", "manual"),
      {
        source: "アットホーム",
        async search() {
          throw Error("secret");
        },
      },
      {
        source: "LIFULL HOME’S",
        search: (_, signal) =>
          new Promise(() =>
            signal.addEventListener("abort", () => (aborted = true)),
          ),
      },
    ],
    10,
  );
  assert.deepEqual(
    rows.map((r) => r.status),
    ["manual", "error", "error"],
  );
  assert.ok(aborted);
  assert.doesNotMatch(JSON.stringify(rows), /secret/);
});
test("inclusive rent, fees, missing data, text and equipment", () => {
  const f = query.parse({
    fees: true,
    max: 85000,
    city: "大田区",
    areas: ["東京", "西馬込"],
    features: ["楽器相談可"],
  });
  assert.ok(matches(p, f));
  for (const patch of [
    { max: 84999 },
    { age: 5 },
    { size: 20 },
    { stations: ["A"] },
    { features: ["南向き"] },
    { walk: 0 },
    { layouts: ["1R"] },
  ])
    assert.ok(!matches(p, { ...f, ...patch }));
  assert.ok(!matches({ ...p, fee: undefined }, f));
  assert.ok(matches({ ...p, fee: 0 }, f));
});
test("validate range, urls and malformed storage", () => {
  for (const v of [
    { max: -1 },
    { min: 2, max: 1 },
    { token: "x" },
    { areas: Array(31).fill("x") },
  ])
    assert.ok(!query.safeParse(v).success);
  for (const url of [
    "invalid",
    "javascript:alert(1)",
    "https://suumo.jp.evil.org/x",
    "https://foo@suumo.jp/x",
    "blob:https://suumo.jp/test",
  ])
    assert.ok(!saved.safeParse({ items: [{ ...p, url }] }).success);
});
test("first, new, rent change, missing, failed and changed scope", () => {
  assert.equal(compare(now, undefined, r).reason, "初回取得");
  const none = { ...now, rows: [] };
  assert.equal(compare(now, none, r).cards[0].label, "新着");
  assert.match(
    compare(now, { ...now, rows: [{ ...p, rent: 1 }] }, r).cards[0].label,
    /賃料変更/,
  );
  assert.equal(compare(none, now, r).missing.length, 1);
  assert.equal(compare(none, now, { ...r, status: "error" }).missing.length, 0);
  assert.match(
    compare(now, { ...now, q: { ...q, max: 1 } }, r).reason,
    /比較不能/,
  );
  assert.equal(
    key({ ...q, areas: ["a", "b"] }),
    key({ ...q, areas: ["b", "a"] }),
  );
});
