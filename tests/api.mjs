import assert from "node:assert/strict";
for (const [input, expected, mime = "application/json"] of [
  [{ localOnly: true }, 200],
  [{ localOnly: true, areas: ["馬込", "中延"], max: 90000, fees: true }, 200],
  [{ min: 20, max: 10 }, 400],
  [{ walk: -1 }, 400],
  ["{", 400],
  ["a".repeat(70000), 413],
  [{}, 415, "text/plain"],
  [{ apiKey: "test" }, 400],
]) {
  const r = await fetch("http://127.0.0.1:3000/api/search", {
    method: "POST",
    headers: { "content-type": mime },
    body: typeof input === "string" ? input : JSON.stringify(input),
  });
  console.log(r.status);
  assert.equal(r.status, expected);
  const body = await r.json();
  if (expected === 200) {
    assert.equal(body.results.length, 4);
    assert.ok(
      body.results.every(
        (s) =>
          s.sourceUrl.startsWith("https://") &&
          s.status === "manual" &&
          s.properties.length === 0,
      ),
    );
    assert.ok(Date.parse(body.completedAt) >= Date.parse(body.searchedAt));
    assert.match(r.headers.get("cache-control"), /no-store/);
  }
}
for (const [path, input, status] of [
  ["location", { address: "" }, 400],
  ["location", { address: "東京都", url: "http://localhost/" }, 400],
  ["search?source=unknown", {}, 400],
  ["search?source=SUUMO", { localOnly: true }, 200],
  ["search", { pages: 0 }, 400],
  ["search", { pages: 4 }, 400],
  ["search", { pages: 1.5 }, 400],
  [
    "detail",
    { source: "SUUMO", url: "https://suumo.jp.example.org/chintai/jnc_123/" },
    400,
  ],
  [
    "detail",
    { source: "SUUMO", url: "https://suumo.jp/chintai/jnc_123/?x=1" },
    400,
  ],
  ["detail", { source: "SUUMO", url: "https://suumo.jp/login/" }, 400],
  ["detail", { source: "SUUMO", url: "http://localhost/" }, 400],
]) {
  const r = await fetch("http://127.0.0.1:3000/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  assert.equal(r.status, status);
  if (status === 200)
    assert.deepEqual(
      (await r.json()).results.map((x) => x.source),
      ["SUUMO"],
    );
}
