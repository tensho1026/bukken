import "fake-indexeddb/auto";
import { it, expect, vi, afterEach } from "vitest";
import {
  ledger,
  score,
  costs,
  assumptions,
  changes,
  merge,
  remember,
} from "../src/lib/analysis";
import { query, property, type Result } from "../src/lib/sources/types";
import { destinations, alerts } from "../src/lib/alerts";
import { search } from "../src/lib/sources";
import { nextRequest } from "../src/lib/sources/public";
import { erase, persist, restore, mark, useBook } from "../src/lib/store";
const at = "2026-01-01T00:00:00.000Z",
  q = query.parse({ city: "大田区", pages: 2 }),
  b = ledger.parse({});
const p = property.parse({
  url: "https://suumo.jp/chintai/jnc_123/",
  source: "SUUMO",
  rent: 80000,
  fee: 5000,
  size: 30,
  walk: 8,
  age: 10,
  layout: "1K",
  floor: 3,
  name: "建物",
  address: "東京都大田区",
  at,
  features: ["楽器相談可"],
});
const row: Result = {
  status: "supported",
  properties: [p],
  source: "SUUMO",
  message: "OK",
  at,
  applied: [],
};
const watch = { q, name: "大田" };
const snapshot = {
  q,
  rows: [p],
  data: { searchedAt: at, completedAt: at, results: [row] },
};
afterEach(() => {
  vi.unstubAllGlobals();
  nextRequest.clear();
});
it("scores unknown separately and handles zero weights", () => {
  expect(score(p, b).points).toBe(70);
  expect(score(p, b).unknown).toContain("通勤");
  const cfg = ledger.parse({});
  Object.keys(cfg.weights).forEach(
    (k) => (cfg.weights[k as keyof typeof cfg.weights] = 0),
  );
  expect(score(p, cfg).points).toBeUndefined();
});
it("does not double count prepaid rent or ignore zero values", () => {
  const c = costs({ ...p, deposit: "なし", gift: "0円", fee: 0 }, assumptions)!;
  expect(c.initial).toBe(170000);
  expect(c.two).toBe(2090000);
  expect(
    costs({ ...p, gift: "1.5ヶ月", deposit: "８万円" }, assumptions)?.detail
      .礼金,
  ).toBe(120000);
  expect(costs({ ...p, rent: undefined }, assumptions)).toBeUndefined();
});
it("merges across sources, retains different rooms", () => {
  const other = { ...p, source: "CHINTAI" as const };
  expect(merge([p, other])).toHaveLength(1);
  expect(
    merge([
      { ...p, roomNo: "201" },
      { ...other, roomNo: "202" },
    ]),
  ).toHaveLength(2);
  expect(merge([p, p])).toHaveLength(2);
  expect(merge([p, { ...other, floor: 4 }])).toHaveLength(2);
});
it("detects price changes and return after absence", () => {
  const later = { ...p, rent: 75000, at: "2026-02-02T00:00:00.000Z" };
  const after = { ...snapshot, rows: [later] };
  expect(changes(after, snapshot, b).get(p.url)?.tag).toBe("値下げ");
  expect(changes(snapshot, after, b).get(p.url)?.tag).toBe("値上げ");
  expect(
    changes(after, { ...snapshot, rows: [] }, remember(b, snapshot)).get(p.url)
      ?.tag,
  ).toBe("再掲載候補");
  expect(
    changes(
      {
        ...snapshot,
        rows: [],
        data: { ...snapshot.data, results: [{ ...row, partial: true }] },
      },
      snapshot,
      b,
    ).size,
  ).toBe(0);
});
it("does not alert on first run, failed or partial results", () => {
  const first = alerts(watch, [row], {});
  expect(first.events).toHaveLength(0);
  const skip = alerts(
    watch,
    [{ ...row, partial: true, properties: [] }],
    first.next,
  );
  expect(skip.next).toEqual(first.next);
  const changed = alerts(
    watch,
    [
      {
        ...row,
        properties: [
          { ...p, rent: 75000 },
          { ...p, url: p.url + "2" },
        ],
      },
    ],
    skip.next,
  );
  expect(changed.events).toHaveLength(2);
  expect(changed.events[0]).toContain("値下げ");
  expect(changed.events[1]).toContain("新着");
});
it("isolates notification providers and rejects incomplete configuration", async () => {
  expect(() => destinations({ ALERT_TO: "x" })).toThrow();
  const send = vi
    .fn()
    .mockResolvedValueOnce(new Response("ok"))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", send);
  const [line, mail] = destinations({
    LINE_CHANNEL_ACCESS_TOKEN: "fake",
    LINE_USER_ID: "test",
    RESEND_API_KEY: "fake",
    ALERT_FROM: "a@example.com",
    ALERT_TO: "b@example.com",
  });
  await line.send("新着");
  expect(send.mock.calls[0][0]).toBe("https://api.line.me/v2/bot/message/push");
  await expect(mail.send("ok")).rejects.toThrow(/429/);
  expect(send.mock.calls[1][0]).toBe("https://api.resend.com/emails");
});
it("stores, reloads, then deletes IndexedDB records", async () => {
  vi.stubGlobal("localStorage", { removeItem: vi.fn(), getItem: () => null });
  mark(p, { favorite: true });
  persist({ items: [p] });
  await erase();
  expect(await restore()).toBeUndefined();
  expect(useBook.getState().data.flags).toEqual({});
});
it("paginates, deduplicates and detects partial failure", async () => {
  const html =
    '<div class="cassetteitem"><div class="cassetteitem_detail-col1">東京都大田区</div><table><tr><td class="cassetteitem_price--rent">8万円</td><td><a href="/chintai/jnc_123/">詳細</a></td></tr></table></div>';
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("robots.txt")
      ? new Response("User-agent: *\nAllow: /")
      : new Response(
          url.includes("page=2")
            ? html + html.replace("123", "456")
            : html + '<a href="?page=2">2</a>',
          { headers: { "Content-Type": "text/html" } },
        ),
  );
  const [res] = await search(q, [
    (await import("../src/lib/sources/suumo")).default,
  ]);
  expect(res.pagesRead).toBe(2);
  expect(res.properties).toHaveLength(2);
});
it("rejects robots denial before reading listings", async () => {
  const spy = vi
    .fn()
    .mockResolvedValue(new Response("User-agent: *\nDisallow: /"));
  vi.stubGlobal("fetch", spy);
  const results = await search(q, [
    (await import("../src/lib/sources/athome")).default,
  ]);
  expect(results[0].status).toBe("unavailable");
  expect(spy).toHaveBeenCalledTimes(1);
});
it("marks a later page failure as partial, keeping the first page", async () => {
  const html =
    '<div class="c-building"><span class="c-building__meta-text">駅</span><span class="c-building__meta-text">東京都大田区</span><article class="c-cassette-list"><span class="c-cassette-list__price-main">7万円</span><a href="/detail/bk/abcd/">詳細</a></article></div><a href="?p=2">2</a>';
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("robots.txt")
      ? new Response("User-agent: *\nAllow: /")
      : url.includes("p=2")
        ? new Response(null, { status: 429 })
        : new Response(html, { headers: { "Content-Type": "text/html" } }),
  );
  const [res] = await search(q, [
    (await import("../src/lib/sources/chintai")).default,
  ]);
  expect(res.partial).toBe(true);
  expect(res.properties).toHaveLength(1);
  expect(res.pagesRead).toBe(1);
});
it("distinguishes repeated queries from different page scopes", async () => {
  const { key } = await import("../src/lib/history");
  expect(key(q)).not.toBe(key({ ...q, pages: 1 }));
  expect(key({ ...q, stations: ["A", "B"] })).toBe(
    key({ ...q, stations: ["B", "A"] }),
  );
});
it("never accepts unrelated detail images", () => {
  expect(
    property.safeParse({
      ...p,
      photos: ["https://img01.suumo.com.external.invalid/a.jpg"],
    }).success,
  ).toBe(false);
});
