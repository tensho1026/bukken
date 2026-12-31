import { readFile, writeFile, rename } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { search } from "../src/lib/sources";
import {
  alerts,
  watches,
  historySchema,
  destinations,
} from "../src/lib/alerts";
import { z } from "zod";
async function main() {
  const interval = z.coerce
    .number()
    .int()
    .min(15)
    .max(1440)
    .parse(process.env.WATCH_MINUTES ?? 60);
  const config = watches.parse(
    JSON.parse(await readFile("watch.json", "utf8")),
  );
  const senders = destinations(process.env);
  if (!senders.length)
    senders.push({ name: "console", send: async (text) => console.log(text) });
  const state = z.record(z.string(), historySchema);
  const path = ".watch-state.json";
  const file = await readFile(path, "utf8").catch((e) => {
    if (e.code !== "ENOENT") throw e;
    return "{}";
  });
  const history = state.parse(JSON.parse(file));
  do {
    for (const [index, w] of config.entries()) {
      if (index) await wait(5500);
      const results = await search(w.q);
      console.log(
        new Date().toISOString(),
        index + 1,
        results.map((r) => [r.source, r.status, r.properties.length]),
      );
      for (const channel of senders) {
        const { events, next } = alerts(
          w,
          results,
          history[channel.name] ?? {},
        );
        try {
          if (events.length)
            await channel.send(
              events.length +
                "件の更新\n" +
                events.slice(0, 10).join("\n").slice(0, 4400),
            );
        } catch {
          console.error(channel.name + " の通知に失敗。次回再比較します。");
          continue;
        }
        history[channel.name] = next;
        await writeFile(path + ".tmp", JSON.stringify(history), {
          mode: 0o600,
        });
        await rename(path + ".tmp", path);
      }
    }
    if (process.argv.includes("--once")) break;
    await wait(interval * 60000);
  } while (true);
}
main().catch(() => {
  console.error(
    "定期検索を停止しました。watch.json、通知設定、履歴ファイルを確認してください。",
  );
  process.exitCode = 1;
});
