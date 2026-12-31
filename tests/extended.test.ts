import { test } from "node:test";
import assert from "node:assert/strict";
import { stationMatch, stationName, warnings } from "../src/lib/rules";
import { matches } from "../src/lib/history";
import { property, query, type Result } from "../src/lib/sources/types";
import { extract } from "../src/lib/extract";
import { combine, readStream } from "../src/lib/stream";
import { buildings, deal, market, median } from "../src/lib/insights";
import { invalid, clash, room } from "../src/lib/room";
import { plan } from "../src/lib/sources/routes";
const at = new Date().toISOString();
const p = property.parse({
  url: "https://suumo.jp/chintai/jnc_123/",
  source: "SUUMO",
  station: "都営浅草線/馬込駅 歩8分",
  name: "A",
  floor: 1,
  walk: 8,
  rent: 80000,
  fee: 5000,
  layout: "1K",
  age: 15,
  address: "東京都大田区",
  size: 20,
  at,
});
const r: Result = {
  source: "SUUMO",
  status: "supported",
  at,
  message: "取得",
  applied: [],
  properties: [p],
  pagesRead: 1,
};
test("駅名の接頭辞や末尾一致では通さない", () => {
  for (const name of ["馬込", "馬込駅", " 馬込駅　"]) {
    assert.ok(stationMatch(p.station, [name]));
    assert.ok(!stationMatch("都営浅草線 西馬込駅 徒歩5分", [name]));
  }
  assert.ok(
    stationMatch("都営浅草線 西馬込駅 徒歩5分", ["西馬込駅", "中延駅"]),
  );
  assert.ok(stationMatch(p.station, ["浅草線"]));
  assert.ok(!stationMatch("新宿駅", ["宿駅"]));
  assert.ok(!stationMatch(undefined, ["馬込駅"]));
  assert.equal(stationName("都営浅草線／馬込駅 徒歩10分"), "馬込");
});
test("複数の交通情報から駅と徒歩条件を同じ行で判定", () => {
  const html =
    '<div class="cassetteitem"><div class="cassetteitem_detail-col2"><div class="cassetteitem_detail-text">西馬込駅 歩3分</div><div class="cassetteitem_detail-text">馬込駅 歩9分</div></div><table><tr><td class="cassetteitem_price--rent">8万円</td><td><a href="/chintai/jnc_123/">詳細</a></td></tr></table></div>';
  const q = query.parse({ stations: ["馬込駅"], walk: 9 });
  const item = extract("SUUMO", html, at, q).rows[0];
  assert.equal(item.walk, 9);
  assert.ok(!matches(item, { ...q, walk: 8 }));
  assert.equal(item.station, "馬込駅 歩9分");
});
test("管理費込み下限と上限、未確認、駅別URL", () => {
  const q = query.parse({
    stations: ["馬込駅"],
    min: 70000,
    max: 85000,
    fees: true,
  });
  assert.ok(matches(p, q));
  assert.ok(matches({ ...p, rent: 65000 }, q));
  for (const fee of [5001]) assert.ok(!matches({ ...p, fee }, q));
  assert.match(plan("CHINTAI", q)!.url, /000005353/);
  assert.match(plan("LIFULL HOME’S", q)!.url, /11156.*06399/);
  assert.match(
    plan("CHINTAI", { ...q, stations: ["西馬込"] })!.url,
    /000005354/,
  );
});
test("通勤は徒歩込み、定期代不明の上限、乗換、異駅", () => {
  const q = query.parse({
    commute: {
      to: "大門",
      minutes: 30,
      endWalk: 5,
      pass: 12000,
      transfers: 0,
      routes: [{ from: "馬込", minutes: 17, pass: 12000, transfers: 0 }],
    },
  });
  assert.ok(matches(p, q));
  for (const patch of [
    { walk: 9 },
    { walk: undefined },
    { station: "西馬込駅" },
  ])
    assert.ok(!matches({ ...p, ...patch }, q));
  for (const patch of [{ pass: 12001 }, { pass: undefined }, { transfers: 1 }])
    assert.ok(
      !matches(p, {
        ...q,
        commute: {
          ...q.commute!,
          routes: [{ ...q.commute!.routes[0], ...patch }],
        },
      }),
    );
});
test("入居月・階数・構造・設備の除外", () => {
  const q = query.parse({ move: "2027-03" });
  assert.ok(matches({ ...p, move: "2027年3月下旬入居" }, q));
  for (const move of [undefined, "2026年3月", "2027年4月"])
    assert.ok(!matches({ ...p, move }, q));
  for (const exclude of ["1階", "木造", "ユニットバス"])
    assert.ok(
      !matches(
        { ...p, structure: "木造", features: ["ユニットバス"] },
        query.parse({ exclude: [exclude] }),
      ),
    );
  assert.ok(
    matches({ ...p, move: "即入居可" }, query.parse({ move: "即入居" })),
  );
});
test("警告は原文の周囲を残す", () => {
  const rows = warnings(
    "短期解約違約金あり。楽器不可。定期借家。保証会社加入必須。清掃費。再契約不可。心理的瑕疵。更新料2ヶ月",
  );
  assert.equal(rows.length, 8);
  assert.ok(rows.some((v) => v.quote.includes("楽器不可")));
  assert.equal(warnings("更新料不要・告知事項なし").length, 0);
});
test("建物単位・統計・相場サンプル不足", () => {
  const list = Array.from({ length: 5 }, (_, i) => ({
    ...p,
    rent: 90000,
    url: p.url + i,
  }));
  assert.equal(buildings([p, ...list]).length, 1);
  assert.equal(buildings([p, { ...p, address: "別住所" }]).length, 2);
  assert.equal(deal(p, list)?.delta, 10000);
  assert.equal(deal(p, list.slice(1)), undefined);
  assert.equal(median([50, 10, 20, 60]), 35);
  assert.equal(median([]), undefined);
  assert.equal(market(list).find((v) => v.key.includes("㎡"))?.mean, 4500);
});
test("家具の接触・重なり・はみ出し・不正サイズ", () => {
  const a = { label: "机", w: 50, h: 80, x: 0, y: 0 };
  assert.ok(!clash(a, { ...a, x: 50 }));
  assert.ok(clash(a, { ...a, x: 49 }));
  assert.ok(invalid({ w: 80, h: 79, items: [a] }, 0));
  assert.ok(!room.safeParse({ w: 0, h: 10, items: [] }).success);
});
test("途中失敗とページ重複で新着・消失を誤判定しない", () => {
  assert.ok(combine(r, r).partial);
  const failed = combine(r, { ...r, status: "error", properties: [] });
  assert.ok(failed.partial);
  assert.equal(failed.properties.length, 1);
  assert.equal(
    combine(r, { ...r, properties: [{ ...p, url: p.url + "2" }] }).properties
      .length,
    2,
  );
});
test("日本語をまたいだ分割ストリーム・切断", async () => {
  const raw = [{ searchedAt: at }, { row: r }, { completedAt: at }]
    .map((v) => JSON.stringify(v) + "\n")
    .join("");
  const body = new ReadableStream({
    start(c) {
      for (const byte of new TextEncoder().encode(raw))
        c.enqueue(Uint8Array.of(byte));
      c.close();
    },
  });
  const headers = { "Content-Type": "application/x-ndjson" };
  const got: Result[] = [];
  assert.equal(
    await readStream(new Response(body, { headers }), (v) => got.push(v)),
    at,
  );
  assert.equal(got[0].properties[0].station, p.station);
  await assert.rejects(
    readStream(new Response(raw.slice(0, -6), { headers }), () => {}),
  );
});
test("管理費未記載は予算候補に残し、既知の0円と区別する", () => {
  const q = query.parse({
    min: 70000,
    max: 85000,
    fees: true,
    stations: ["馬込駅"],
  });
  for (const rent of [65000, 70000, 85000])
    assert.ok(matches({ ...p, rent, fee: undefined }, q));
  assert.ok(!matches({ ...p, rent: 85001, fee: undefined }, q));
  assert.ok(!matches({ ...p, rent: 65000, fee: 0 }, q));
  assert.ok(!matches({ ...p, rent: 85000, fee: 1 }, q));
  assert.ok(!matches({ ...p, station: "西馬込駅", fee: undefined }, q));
  assert.ok(
    !matches({ ...p, rent: 65000, fee: undefined }, { ...q, fees: false }),
  );
  assert.ok(!new URL(plan("SUUMO", q)!.url).searchParams.has("co"));
  assert.equal(new URL(plan("CHINTAI", q)!.url).searchParams.get("ct"), "85");
});
test("管理費未記載は総額未確定として保持し、他条件は必ず評価する", () => {
  const q = query.parse({
    min: 70000,
    max: 85000,
    fees: true,
    walk: 8,
    size: 20,
    age: 15,
  });
  const u = { ...p, fee: undefined };
  for (const rent of [69999, 70000, 85000])
    assert.ok(matches({ ...u, rent }, q));
  for (const patch of [
    { rent: 85001 },
    { rent: 69999, fee: 0 },
    { walk: 9 },
    { age: 16 },
    { size: 19 },
    { walk: undefined },
  ])
    assert.ok(!matches({ ...u, ...patch }, q));
  assert.ok(!matches({ ...u, rent: 69999 }, { ...q, fees: false }));
  assert.ok(
    !matches(
      { ...u, move: "即入居" },
      query.parse({
        move: "即入居",
        commute: {
          to: "大門",
          minutes: 10,
          endWalk: 5,
          transfers: 0,
          routes: [{ from: "馬込", minutes: 17, transfers: 0 }],
        },
      }),
    ),
  );
});
test("絞り込み後の一致物件が同じでも別の一覧は継続し、解析漏れを保持", () => {
  const a = { ...r, pageKey: "a", skipped: 2 };
  const b = combine(a, { ...r, pageKey: "b", nextPage: 3 });
  assert.equal(b.nextPage, 3);
  assert.equal(b.skipped, 2);
  assert.equal(b.properties.length, 1);
  const c = combine(b, { ...r, pageKey: "b", nextPage: 4 });
  assert.ok(c.partial);
  assert.equal(c.nextPage, undefined);
  const stop = combine(b, {
    ...r,
    status: "error",
    message: "HTTP 202",
    properties: [],
    pagesRead: 0,
  });
  assert.match(stop.message, /HTTP 202/);
  assert.equal(stop.properties.length, 1);
  assert.ok(stop.partial);
});
