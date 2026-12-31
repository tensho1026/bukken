import { z } from "zod";
import { query, type Result } from "./sources/types";
import { key } from "./history";
export const watches = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(40),
      q: query.refine((q) => !q.localOnly),
    }),
  )
  .min(1)
  .max(20);
export const historySchema = z.record(
  z.string(),
  z.record(z.string(), z.number().nullable()),
);
type History = z.infer<typeof historySchema>;
export function alerts(
  watch: z.infer<typeof watches>[number],
  results: Result[],
  previous: History,
) {
  const next = { ...previous },
    events: string[] = [];
  for (const r of results) {
    if (r.status !== "supported" || r.partial) continue;
    const id = JSON.stringify([key(watch.q), r.source]);
    const old = previous[id];
    const current: History[string] = {};
    for (const p of r.properties) {
      current[p.url] = p.rent ?? null;
      if (!old) continue;
      const before = old[p.url];
      const type =
        before === undefined
          ? "新着"
          : before !== null && p.rent != null && before > p.rent
            ? "値下げ " + before + "円 →"
            : "";
      if (type)
        events.push(
          [
            watch.name,
            type,
            r.source,
            p.rent == null
              ? ""
              : p.rent +
                "円" +
                (watch.q.fees
                  ? p.fee == null
                    ? "（管理費不明・総額要確認）"
                    : "（管理費込み" + (p.rent + p.fee) + "円）"
                  : ""),
            p.url,
          ].join(" "),
        );
    }
    next[id] = current;
  }
  return { events, next };
}
export function destinations(env: Record<string, string | undefined>) {
  const {
    LINE_CHANNEL_ACCESS_TOKEN: line,
    LINE_USER_ID: user,
    RESEND_API_KEY: mail,
    ALERT_TO: to,
    ALERT_FROM: from,
  } = env;
  const senders: { name: string; send: (text: string) => Promise<void> }[] = [];
  async function post(url: string, token: string, body: unknown) {
    const res = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Error("通知失敗 HTTP " + res.status);
  }
  if (line || user) {
    if (!line || !user) throw Error("LINE設定が不足しています");
    senders.push({
      name: "line",
      send: (text) =>
        post("https://api.line.me/v2/bot/message/push", line, {
          to: user,
          messages: [{ type: "text", text }],
        }),
    });
  }
  if (mail || to || from) {
    if (
      !mail ||
      !to ||
      !from ||
      !z.email().safeParse(to).success ||
      !z.email().safeParse(from).success
    )
      throw Error("メール設定が不正です");
    senders.push({
      name: "mail",
      send: (text) =>
        post("https://api.resend.com/emails", mail, {
          to: [to],
          from,
          subject: "すまい帳｜新着・値下げ",
          text,
        }),
    });
  }
  return senders;
}
