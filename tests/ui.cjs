const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(4000);
    p.on("pageerror", (e) => console.log("error", e.message));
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
    await click("保存する");
    await click("検索する");
    await p
      .getByText(/初回取得/)
      .first()
      .waitFor();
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
    await p.waitForFunction(() => !localStorage.getItem("sumai:v1"));
    console.log("UI ok");
  } finally {
    await browser.close();
  }
})();
