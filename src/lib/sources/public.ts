import robots from "robots-parser";
import { extract } from "../extract";
import { matches } from "../history";
import { type Source, type Adapter, type Result, sites, manual } from "./types";
import { load } from "cheerio/slim";
import { plan, equipment } from "./routes";

const agent = "SumaiNote";
const policies = new Map<
  Source,
  { until: number; policy: ReturnType<typeof robots> }
>();
const nextRequest = new Map<Source, number>();
class Issue extends Error {}
async function read(url: string, signal: AbortSignal, isPolicy = false) {
  const res = await fetch(url, {
    signal,
    redirect: "manual",
    cache: "no-store",
    credentials: "omit",
    headers: {
      "User-Agent": agent + "/1.0",
      Accept: isPolicy ? "text/plain" : "text/html",
    },
  });
  const fail = (message: string) => {
    void res.body?.cancel().catch(() => {});
    throw new Issue(message);
  };
  if (res.status === 429)
    fail("アクセス頻度が制限されました。時間をおいてください。");
  if ([401, 403, 405].includes(res.status))
    fail(
      "アクセス拒否または認証要求（HTTP " +
        res.status +
        "）。取得を停止しました。",
    );
  if (res.status !== 200 || !res.body)
    fail(
      (isPolicy ? "robots.txt" : "公開一覧") +
        "を取得できません（HTTP " +
        res.status +
        "）。",
    );
  if (
    !res.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith(isPolicy ? "text/plain" : "text/html")
  )
    fail("想定外の応答形式のため停止しました。");
  const reader = res.body!.getReader(),
    decoder = new TextDecoder();
  let n = 0,
    html = "";
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    n += r.value.length;
    if (n > (isPolicy ? 512000 : 4000000)) {
      void reader.cancel();
      throw new Issue("応答サイズが上限を超えました。");
    }
    html += decoder.decode(r.value, { stream: true });
  }
  return html + decoder.decode();
}
export function publicList(source: Source): Adapter {
  return {
    source,
    async search(q, signal) {
      if (q.localOnly)
        return manual(
          source,
          "このブラウザに登録した物件のみ検索しました。",
        ).search(q, signal);
      const route = plan(source, q);
      const empty = { source, properties: [], applied: [] };
      if (!route)
        return {
          ...empty,
          status: "unavailable",
          message:
            "市区町村を指定してください。東京23区などの対応地域から選べます。",
        };
      const failure = (
        message: string,
        status: Result["status"] = "error",
      ): Result => ({ ...empty, status, message, sourceUrl: route.url });
      if (Date.now() < (nextRequest.get(source) ?? 0))
        return failure(
          "連続アクセスを防ぐため、しばらく待って再検索してください。",
        );
      nextRequest.set(source, Infinity);
      let delay = 5000;
      try {
        let entry = policies.get(source);
        if (!entry || entry.until < Date.now()) {
          const path = sites[source] + "robots.txt";
          const content = await read(path, signal, true);
          if (!/^user-agent\s*:/im.test(content))
            return failure("robots.txt を確認できません。");
          entry = {
            policy: robots(path, content),
            until: Date.now() + 3600000,
          };
          policies.set(source, entry);
        }
        const policy = entry.policy;
        if (!policy.isAllowed(route.url, agent) || policy.getCrawlDelay(agent))
          return failure(
            "自動アクセス方針により取得を停止しました。",
            "unavailable",
          );
        const html = await read(route.url, signal);
        if (
          /<title[^>]*>[^<]*(認証|captcha|access denied|just a moment|ロボット)/i.test(
            html,
          )
        )
          return failure("認証ページが表示されたため停止しました。");
        const at = new Date().toISOString();
        let parsed;
        try {
          parsed = extract(source, html, at, q);
        } catch {
          return failure(
            "物件一覧を解析できません。ページ構成の変更またはアクセス制限の可能性があります。",
          );
        }
        const checked =
          source === "SUUMO" && q.features.length
            ? load(html)('input[name="tc"][checked]')
                .toArray()
                .map((el) => el.attribs.value)
            : [];
        const conditions = {
          ...q,
          features: q.features.filter(
            (v) => !checked.includes(equipment.get(v) ?? "!"),
          ),
        };
        const properties = parsed.rows.filter((p) => matches(p, conditions));
        return {
          source,
          status: "supported",
          at,
          properties,
          applied: route.applied,
          sourceUrl: route.url,
          message:
            "公開一覧の先頭ページから" +
            parsed.rows.length +
            "件を読み込み、条件に一致した" +
            properties.length +
            "件を表示。" +
            (parsed.skipped ? "一部は解析できませんでした。" : "") +
            (q.features.length
              ? "設備が確認できない物件は除外しています。"
              : ""),
        };
      } catch (e) {
        if (e instanceof Issue) {
          if (e.message.includes("頻度")) delay = 60000;
          return failure(e.message);
        }
        return failure(
          signal.aborted
            ? "取得がタイムアウトしました。"
            : "公開ページとの通信に失敗しました。",
        );
      } finally {
        nextRequest.set(source, Date.now() + delay);
      }
    },
  };
}
