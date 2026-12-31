import { createHash } from "node:crypto";
import robots from "robots-parser";
import { extract } from "../extract";
import { matches } from "../history";
import { type Source, type Adapter, type Result, sites, manual } from "./types";
import { load } from "cheerio/slim";
import { plan, equipment } from "./routes";

export const agent = "SumaiNote";
const policies = new Map<
  Source,
  { until: number; policy: ReturnType<typeof robots> }
>();
export const nextRequest = new Map<Source, number>();
class Issue extends Error {}
export async function read(url: string, signal: AbortSignal, isPolicy = false) {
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
    async search(q, signal, startPage = 1) {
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
        const collected = new Map<string, Result["properties"][number]>();
        let nextPage: number | undefined;
        let pageKey: string | undefined;
        let pagesRead = 0,
          skipped = 0,
          partial = false;
        const seen = new Set<string>();
        for (let page = startPage; page < startPage + q.pages; page++) {
          const url = new URL(route.url);
          if (page > 1)
            url.searchParams.set(
              source === "CHINTAI" ? "p" : "page",
              String(page),
            );
          if (!policy.isAllowed(url.href, agent)) {
            partial = true;
            break;
          }
          try {
            if (page > startPage)
              await new Promise((resolve) => setTimeout(resolve, 1200));
            const html = await read(url.href, signal);
            if (
              /<title[^>]*>[^<]*(認証|captcha|access denied|just a moment|ロボット)/i.test(
                html,
              )
            )
              throw new Issue("認証ページのため停止しました。");
            const at = new Date().toISOString();
            let parsed;
            try {
              parsed = extract(source, html, at, q);
            } catch {
              throw new Issue(
                "物件一覧を解析できません。構成変更やアクセス制限の可能性があります。",
              );
            }
            const $ = load(html);
            const checked =
              source === "SUUMO"
                ? $('input[name="tc"][checked]')
                    .toArray()
                    .map((el) => el.attribs.value)
                : [];
            const conditions = {
              ...q,
              features: q.features.filter(
                (v) => !checked.includes(equipment.get(v) ?? "!"),
              ),
            };
            if (
              page > 1 &&
              parsed.rows.length &&
              parsed.rows.every((p) => seen.has(p.url))
            ) {
              partial = true;
              break;
            }
            pagesRead++;
            // Compare unfiltered listing URLs. Different pages can have the same matching subset.
            pageKey = parsed.rows.length
              ? createHash("sha256")
                  .update(JSON.stringify(parsed.rows.map((p) => p.url).sort()))
                  .digest("hex")
              : undefined;
            skipped += parsed.skipped;
            for (const p of parsed.rows) {
              seen.add(p.url);
              if (matches(p, conditions)) collected.set(p.url, p);
            }
            const hasNext = $("a[href],link[rel=next]")
              .toArray()
              .some((el) => {
                const href = el.attribs.href;
                if (!href || !URL.canParse(href, url)) return false;
                const next = new URL(href, url);
                return (
                  next.origin === url.origin &&
                  next.pathname === url.pathname &&
                  next.searchParams.get(source === "CHINTAI" ? "p" : "page") ===
                    String(page + 1)
                );
              });
            nextPage = hasNext ? page + 1 : undefined;
            if (!hasNext) break;
          } catch (error) {
            if (error instanceof Issue && error.message.includes("頻度"))
              delay = 60000;
            if (!pagesRead) throw error;
            partial = true;
            break;
          }
        }
        const properties = [...collected.values()].slice(0, 300);
        return {
          source,
          status: "supported",
          at: new Date().toISOString(),
          properties,
          pagesRead,
          skipped,
          pageKey,
          nextPage: partial || collected.size > 300 ? undefined : nextPage,
          partial: partial || collected.size > 300,
          applied: route.applied,
          sourceUrl: route.url,
          message:
            pagesRead +
            "ページ・" +
            seen.size +
            "件を確認、" +
            properties.length +
            "件の候補。" +
            (partial ? "一部ページの取得に失敗。" : "") +
            (skipped ? "一部解析不可。" : "") +
            (collected.size > 300 ? "先頭300件のみ表示。" : "") +
            (q.features.length ? "設備不明の物件を除外。" : ""),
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
