import { stationMatch, extraMatches } from "./rules";
import { z } from "zod";
import {
  property,
  query,
  response,
  type Property,
  type Query,
  type Result,
} from "./sources/types";
export const snapshot = z.object({
  q: query,
  data: response,
  rows: z.array(property),
});
export const saved = z.object({
  items: z.array(property),
  last: snapshot.optional(),
  previous: snapshot.optional(),
});
export type State = z.infer<typeof saved>;
export type Snapshot = z.infer<typeof snapshot>;
const norm = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/\s/g, "");
export function matches(p: Property, q: Query) {
  const any = (field: string | undefined, values: string[]) =>
    !values.length ||
    (!!field && values.some((v) => norm(field).includes(norm(v))));
  if (
    !any(p.address, q.areas) ||
    !any(p.address, q.city ? [q.city] : []) ||
    !stationMatch(p.station, q.stations) ||
    !extraMatches(p, q)
  )
    return false;
  if (
    (q.layouts.length && (!p.layout || !q.layouts.includes(p.layout))) ||
    (q.kind && q.kind !== p.kind) ||
    !q.features.every((f) => p.features.includes(f))
  )
    return false;
  if (q.min != null || q.max != null) {
    if (p.rent == null) return false;
    // With an unknown nonnegative fee only an already excessive base rent rules out a match.
    if (q.fees && p.fee == null) {
      if (q.max != null && p.rent > q.max) return false;
    } else {
      const price = p.rent + (q.fees ? p.fee! : 0);
      if (price < (q.min ?? 0) || price > (q.max ?? Infinity)) return false;
    }
  }
  return (
    (q.size == null || (p.size != null && p.size >= q.size)) &&
    (q.walk == null || (p.walk != null && p.walk <= q.walk)) &&
    (q.age == null || (p.age != null && p.age <= q.age))
  );
}
export function key(q: Query) {
  return JSON.stringify(query.parse(q), (_, v) =>
    Array.isArray(v) ? [...new Set(v)].sort() : v,
  );
}
export function compare(now: Snapshot, prev: Snapshot | undefined, r: Result) {
  const rows = now.rows.filter((p) => p.source === r.source);
  const prior = prev?.data.results.find((p) => p.source === r.source);
  const ok = (s?: Result) =>
    s?.status === "supported" || s?.status === "manual";
  const reason = !ok(r)
    ? "比較不能（今回未取得）"
    : r.partial || prior?.partial
      ? "比較不能（一部ページ未取得）"
      : !prev
        ? "初回取得"
        : key(now.q) !== key(prev.q)
          ? "比較不能（検索条件が変更されました）"
          : !ok(prior) || prior?.status !== r.status
            ? "比較不能（前回未取得または取得方法が異なります）"
            : [...prior.applied].sort().join() !== [...r.applied].sort().join()
              ? "比較不能（適用条件が異なります）"
              : "";
  const old = new Map(
    (reason ? [] : (prev?.rows ?? []))
      .filter((p) => p.source === r.source)
      .map((p) => [p.url, p]),
  );
  const cards = rows.map((p) => {
    const before = old.get(p.url);
    old.delete(p.url);
    const label = reason
      ? ""
      : !before
        ? "新着"
        : before.rent === p.rent
          ? ""
          : before.rent == null || p.rent == null
            ? "賃料比較不能（情報なし）"
            : "賃料変更　" +
              before.rent.toLocaleString() +
              "円 → " +
              p.rent.toLocaleString() +
              "円";
    return { p, label };
  });
  return { reason, cards, missing: [...old.values()] };
}
