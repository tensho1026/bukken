import { load } from "cheerio/slim";
import robots from "robots-parser";
import { source, sites } from "../../../lib/sources/types";
import { formats } from "../../../lib/extract";
import { agent, read, nextRequest } from "../../../lib/sources/public";
import { z } from "zod";
export const maxDuration = 30;
export async function POST(req: Request) {
  const respond = (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const input = z
    .strictObject({ source, url: z.url().max(2048) })
    .safeParse(await req.json().catch(() => null));
  if (!input.success) return respond({ message: "URLが不正です。" }, 400);
  const { source: s, url } = input.data,
    u = new URL(url);
  if (
    url !== new URL(u.pathname, sites[s]).href ||
    u.origin !== new URL(sites[s]).origin ||
    !formats[s].path.test(u.pathname)
  )
    return respond({ message: "公開物件URLのみ対応しています。" }, 400);
  if ((nextRequest.get(s) ?? 0) > Date.now())
    return respond({ message: "少し待って再試行してください。" }, 429);
  nextRequest.set(s, Infinity);
  let delay = 5000;
  try {
    const signal = AbortSignal.timeout(20000),
      path = sites[s] + "robots.txt",
      raw = await read(path, signal, true),
      rules = robots(path, raw);
    if (
      !/^user-agent\s*:/im.test(raw) ||
      !rules.isAllowed(url, agent) ||
      rules.getCrawlDelay(agent)
    )
      return respond({ message: "アクセス方針により停止しました。" }, 403);
    const $ = load(await read(url, signal));
    if (/認証|captcha|access denied|just a moment/i.test($("title").text()))
      throw Error();
    const details: Record<string, string> = {};
    $("th,dt").each((_, el) => {
      const label = $(el).text().replace(/\s/g, "");
      const text = $(el).next("td,dd").text().replace(/\s+/g, " ").trim();
      if (
        /^(入居|入居時期|入居可能時期|引渡し|保証会社|保証料|初期費用|その他初期費用|ほか初期費用|設備|設備・条件|その他費用|備考|損保|更新料|仲介手数料|契約期間|鍵交換費用|保険|キッチン|バス・トイレ|条件|建物設備|室内設備|セキュリティ|位置|周辺環境)$/.test(
          label,
        ) &&
        text &&
        !details[label]
      )
        details[label] = text.slice(0, 350);
    });
    const spec = $(
      ".bgc-wht .equipment,.section_hinata,.property_view_note-list,.property_data-body .equipment,.c-detail-equipment",
    )
      .first()
      .text()
      .trim();
    if (spec && !details.設備) details.設備 = spec.slice(0, 350);
    if (!Object.keys(details).length) throw Error();
    return respond({ details, at: new Date().toISOString() });
  } catch (e) {
    if (e instanceof Error && e.message.includes("頻度")) delay = 60000;
    return respond(
      { message: "詳細の取得・解析に失敗しました。元サイトでご確認ください。" },
      502,
    );
  } finally {
    nextRequest.set(s, Date.now() + delay);
  }
}
