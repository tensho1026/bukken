import test from "node:test";
import assert from "node:assert/strict";
import { extract, yen } from "../src/lib/extract";
import { plan } from "../src/lib/sources/routes";
import { query, source } from "../src/lib/sources/types";
import { search } from "../src/lib/sources";
const at = new Date().toISOString();
const suumo =
  '<div class="cassetteitem"><div class="cassetteitem_detail-col1">東京都大田区</div><div class="cassetteitem_detail-col2"><span class="cassetteitem_detail-text">馬込駅 歩8分</span></div><table><tr><td class="cassetteitem_price--rent">8.4万円</td><td>1K 25m²</td><td><a href="/chintai/jnc_123/">詳細</a></td></tr></table></div>';
const homes =
  '<div class="prg-building"><table><tr><th>所在地</th><td>東京都大田区</td></tr><tr class="prg-room"><td class="price"><span><span class="priceLabel">８万円</span>/3,000円</span></td><td><a href="/chintai/room/abc/">詳細</a></td></tr></table></div>';
const athome =
  '<article class="property"><span class="address">東京都大田区</span><span class="price">7.5万円</span><a href="/chintai/1234567/">詳細</a></article>';
test("extract, normalize and deduplicate room links, ignore adverts and scripts", () => {
  const result = extract(
    "SUUMO",
    suumo + suumo + "<script>alert(0)</script>",
    at,
  );
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].walk, 8);
  assert.equal(result.rows[0].size, 25);
  assert.equal(result.rows[0].rent, 84000);
  assert.equal(yen("９.３５万円"), 93500);
  assert.equal(extract("LIFULL HOME’S", homes, at).rows[0].fee, 3000);
  assert.equal(extract("アットホーム", athome, at).rows[0].rent, 75000);
  assert.throws(() =>
    extract(
      "SUUMO",
      suumo.replace("/chintai/", "https://example.org/chintai/"),
      at,
    ),
  );
  assert.throws(() => extract("SUUMO", "<title>認証</title>", at));
  assert.equal(extract("SUUMO", "検索結果 0件", at).rows.length, 0);
});
test("URLs are limited to known municipal and station routes", () => {
  for (const site of source.options) {
    assert.equal(
      plan(site, query.parse({ city: "https://example.org/" })),
      undefined,
    );
    assert.equal(plan(site, query.parse({ city: "constructor" })), undefined);
  }
  assert.match(
    plan("SUUMO", query.parse({ city: "大田区", max: 90000 }))!.url,
    /ct=9.0/,
  );
});
test("parallel HTML results, cost filter, challenge, request throttling", async (t) => {
  const q = query.parse({ city: "大田区", max: 82000 });
  const spy = t.mock.method(globalThis, "fetch", async (input: string) => {
    const url = new URL(input);
    if (url.pathname === "/robots.txt")
      return new Response("User-agent: *\nAllow: /");
    return new Response(
      url.hostname === "suumo.jp"
        ? suumo
        : url.hostname === "www.homes.co.jp"
          ? homes
          : "<title>認証</title>",
      { headers: { "Content-Type": "text/html" } },
    );
  });
  const rows = await search(q);
  assert.deepEqual(
    rows.map((r) => [r.status, r.properties.length]),
    [
      ["supported", 0],
      ["supported", 1],
      ["error", 0],
      ["error", 0],
    ],
  );
  assert.ok((await search(q)).every((r) => r.status === "error"));
  assert.equal(spy.mock.callCount(), 8);
});
