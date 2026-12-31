import { sites, source } from "../../../lib/sources/types";
import { query } from "../../../lib/sources/types";
import { search, adapters } from "../../../lib/sources";
export const maxDuration = 60;
export async function POST(req: Request) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const searchedAt = new Date().toISOString();
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return reply({ message: "JSONで送信してください。" }, 415);
  const reader = req.body?.getReader();
  if (!reader) return reply({ message: "条件がありません。" }, 400);
  let body = "",
    bytes = 0;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 65536) {
        void reader.cancel();
        return reply({ message: "入力が長すぎます。" }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return reply({ message: "入力を読めません。" }, 400);
  }
  const input = query.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null),
  );
  if (!input.success)
    return reply(
      { message: "検索条件が不正です。金額や文字数を確認してください。" },
      400,
    );
  const target = new URL(req.url).searchParams.get("source");
  if (target && !source.safeParse(target).success)
    return reply({ message: "対象が不正です。" }, 400);
  const page = Number(new URL(req.url).searchParams.get("page") ?? 1);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    (page > 1 && !target)
  )
    return reply({ message: "ページ指定が不正です。" }, 400);
  const picked = adapters.filter((a) => !target || a.source === target);
  if (req.headers.get("accept") === "application/x-ndjson") {
    const abort = new AbortController();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (data: unknown) => {
          if (!abort.signal.aborted)
            controller.enqueue(
              new TextEncoder().encode(JSON.stringify(data) + "\n"),
            );
        };
        emit({ searchedAt });
        await search(
          { ...input.data, pages: 1 },
          picked,
          42000,
          page,
          (row) =>
            emit({
              row: { ...row, sourceUrl: row.sourceUrl ?? sites[row.source] },
            }),
          AbortSignal.any([abort.signal, req.signal]),
        );
        emit({ completedAt: new Date().toISOString() });
        if (!abort.signal.aborted) controller.close();
      },
      cancel() {
        abort.abort();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "private, no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }
  const results = (
    await search(input.data, picked, 42000, page, undefined, req.signal)
  ).map((row) => ({ ...row, sourceUrl: row.sourceUrl ?? sites[row.source] }));
  return reply({ searchedAt, completedAt: new Date().toISOString(), results });
}
