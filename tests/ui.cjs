const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:3000");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    await p.waitForSelector("header button:enabled");
    await p.setViewportSize({ width: 375, height: 800 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.evaluate(() => localStorage.setItem("sumai:v1", "{"));
    await p.reload();
    await p.waitForSelector("[role=alert]");
    await p.check("[name=localOnly]");
    await click("物件を登録");
    const fill = (k, v) => p.fill("dialog [name=" + k + "]", v);
    await fill("url", "https://suumo.jp/chintai/test/?abc=1");
    await fill("rent", "80000");
    await fill("address", "東京都大田区");
    await click("保存する");
    await click("検索する");
    await p
      .getByText(/初回取得/)
      .first()
      .waitFor();
    await click("☆ お気に入り");
    await click("＋ 比較");
    await p.getByText("比較 1 / 5").waitFor();
    await p
      .locator("article summary")
      .filter({ hasText: "メモ" })
      .first()
      .click();
    await p.locator("article textarea").first().fill("内見したい");
    await p.locator("article input[type=number]").first().fill("25");
    await p.locator("summary").filter({ hasText: "保存検索" }).click();
    await p.fill('[aria-label="条件名"]', "自宅用");
    await click("条件を保存");
    await p.getByText("自宅用").waitFor();
    await click("お気に入り");
    await p.getByText("1 組").waitFor();
    await p.route("**/api/location", (r) =>
      r.fulfill({ json: { point: [139.72, 35.59] } }),
    );
    await p.route("https://overpass-api.de/**", (r) =>
      r.fulfill({
        json: {
          elements: [
            {
              lat: 35.591,
              lon: 139.73,
              tags: { railway: "station", name: "サンプル駅" },
            },
          ],
        },
      }),
    );
    await p.route("https://tile.openstreetmap.org/**", (r) =>
      r.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+Av7KAAAAAElFTkSuQmCC",
          "base64",
        ),
      }),
    );
    await click("地図");
    await click("同意して地図を表示");
    await p.getByText(/1件を表示。位置不明 0件/).waitFor();
    await click("地図を閉じる");
    await click("サイト別");
    await p.reload();
    await p.getByText("★ お気に入り").first().waitFor();
    await p
      .locator("article summary")
      .filter({ hasText: "メモ" })
      .first()
      .click();
    assert.equal(
      await p.locator("article textarea").first().inputValue(),
      "内見したい",
    );
    await p.locator("article select").first().selectOption("非表示");
    await click("非表示");
    await p.getByText("1 組").waitFor();
    await p.route("**/api/location", (r) =>
      r.fulfill({ json: { point: [139.72, 35.59] } }),
    );
    await p.route("https://overpass-api.de/**", (r) =>
      r.fulfill({
        json: {
          elements: [
            {
              lat: 35.591,
              lon: 139.73,
              tags: { railway: "station", name: "サンプル駅" },
            },
          ],
        },
      }),
    );
    await p.route("https://tile.openstreetmap.org/**", (r) =>
      r.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+Av7KAAAAAElFTkSuQmCC",
          "base64",
        ),
      }),
    );
    await click("地図");
    await click("同意して地図を表示");
    await p.getByText(/1件を表示。位置不明 0件/).waitFor();
    await click("地図を閉じる");
    await p.locator("article select:visible").first().selectOption("気になる");
    await click("サイト別");
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("編集");
    await fill("rent", "81000");
    await click("保存する");
    await click("検索する");
    await p.getByText(/賃料変更/).waitFor();
    await p.reload();
    await p.getByText(/賃料変更/).waitFor();
    p.on("dialog", (d) => d.accept());
    await click("編集");
    await click("登録を削除");
    await click("検索する");
    await p.getByText(/今回の検索結果にありません/).waitFor();
    await click("保存データを消す");
    await p.getByText("検索前").first().waitFor();
    await p.waitForFunction(() => !localStorage.getItem("sumai:v1"));
    const sources = ["SUUMO", "LIFULL HOME’S", "アットホーム", "CHINTAI"];
    const requests = [];
    await p.route("**/api/search*", async (route) => {
      const src = new URL(route.request().url()).searchParams.get("source");
      requests.push(src);
      const at = new Date().toISOString();
      const results = sources
        .filter((x) => !src || x === src)
        .map((source, i) => ({
          source,
          status: !src && i === 0 ? "error" : "supported",
          properties: [],
          message: "テスト",
          at,
          applied: [],
        }));
      await route.fulfill({
        json: { results, searchedAt: at, completedAt: at },
      });
    });
    await p.fill("[name=city]", "大田区");
    await click("検索する");
    await click("このサイトだけ再試行");
    await p.getByText("取得成功", { exact: true }).nth(3).waitFor();
    assert.deepEqual(requests, [null, "SUUMO"]);
    await click("検索する");
    await p.getByRole("button", { name: "このサイトだけ再試行" }).waitFor();
    await click("検索する");
    assert.equal(requests.length, 3);
    await p.waitForSelector("header button:enabled");
    assert.deepEqual(errors, []);
    console.log("UI ok");
  } finally {
    await browser.close();
  }
})();
