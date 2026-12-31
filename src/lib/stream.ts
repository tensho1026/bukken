import {
  response,
  result,
  type Query,
  type Source,
  type Result,
} from "./sources/types";
export type Report = (rows: Result[]) => void;
export function combine(prev: Result | undefined, part: Result): Result {
  if (!prev) return part;
  const properties = [
    ...new Map(
      [...prev.properties, ...part.properties].map((p) => [p.url, p]),
    ).values(),
  ];
  const duplicate =
    part.pageKey && prev.pageKey
      ? part.pageKey === prev.pageKey
      : part.properties.length > 0 &&
        properties.length === prev.properties.length;
  const skipped = (prev.skipped ?? 0) + (part.skipped ?? 0);
  const partial = part.status !== "supported" || part.partial || duplicate;
  const pagesRead = (prev.pagesRead ?? 0) + (part.pagesRead ?? 0);
  return {
    ...prev,
    properties,
    at: part.at ?? prev.at,
    pagesRead,
    skipped,
    pageKey: part.pageKey,
    partial,
    nextPage: partial ? undefined : part.nextPage,
    message:
      pagesRead +
      "ページ・" +
      properties.length +
      "件の候補。" +
      (skipped ? "一部解析不可。" : "") +
      (partial
        ? "途中停止。" + (duplicate ? "重複ページ" : part.message.slice(0, 55))
        : ""),
  };
}
export async function readStream(res: Response, onRow: (r: Result) => void) {
  if (!res.ok) throw Error();
  if (!res.headers.get("content-type")?.includes("ndjson")) {
    const data = response.parse(await res.json());
    data.results.forEach(onRow);
    return data.searchedAt;
  }
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "",
    at = "",
    complete = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      const e = JSON.parse(line);
      if (e.searchedAt) at = e.searchedAt;
      if (e.row) onRow(result.parse(e.row));
      if (e.completedAt) complete = true;
    }
  }
  if (!at || !complete || buffer.trim()) throw Error("incomplete");
  return at;
}
export async function streamed(
  q: Query,
  target: Source | undefined,
  notify: Report,
  signal: AbortSignal,
) {
  const rows = new Map<Source, Result>();
  async function request(page: number, site?: Source) {
    const url =
      "/api/search" +
      (site
        ? "?source=" +
          encodeURIComponent(site) +
          (page > 1 ? "&page=" + page : "")
        : "");
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(q),
      signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]),
    });
    return readStream(res, (r) => {
      if (site && site !== r.source) throw Error();
      rows.set(r.source, combine(rows.get(r.source), r));
      notify([...rows.values()]);
    });
  }
  const searchedAt = await request(1, target);
  await Promise.all(
    [...rows.keys()].map(async (site) => {
      while (!signal.aborted) {
        const next = rows.get(site)?.nextPage;
        if (!next || next > q.pages) break;
        await new Promise<void>((resolve) => {
          function finish() {
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            resolve();
          }
          const timer = setTimeout(finish, 5100);
          signal.addEventListener("abort", finish);
        });
        if (signal.aborted) break;
        try {
          await request(next, site);
          if (next === rows.get(site)?.nextPage) throw Error();
        } catch {
          const row = rows.get(site)!;
          rows.set(site, {
            ...row,
            partial: true,
            nextPage: undefined,
            message: "通信中断のため一部のみ取得",
          });
          break;
        }
      }
    }),
  );
  signal.throwIfAborted();
  return response.parse({
    searchedAt,
    completedAt: new Date().toISOString(),
    results: [...rows.values()],
  });
}
