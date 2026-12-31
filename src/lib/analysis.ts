import { z } from "zod";
import { property, query, type Property, type Query } from "./sources/types";
import { snapshot, key, compare, type Snapshot } from "./history";
export const stages = [
  "未分類",
  "気になる",
  "内見候補",
  "問い合わせ済み",
  "内見予約済み",
  "申し込み済み",
  "見送り",
  "非表示",
] as const;
const meta = z.object({
  favorite: z.boolean().optional(),
  status: z.enum(stages).optional(),
  memo: z.string().max(2000).optional(),
  commute: z.number().nonnegative().optional(),
  photo: z.string().max(500).optional(),
});
export type Meta = z.infer<typeof meta>;
export const weights = {
  月額上限: 25,
  通勤: 20,
  駅徒歩: 15,
  面積: 15,
  築年数: 10,
  "バス・トイレ別": 5,
  独立洗面台: 5,
  楽器相談可: 5,
};
export const targets = {
  月額上限: 90000,
  通勤: 30,
  駅徒歩: 10,
  面積: 25,
  築年数: 20,
};
export const assumptions = {
  管理費: 5000,
  敷金: 1,
  礼金: 1,
  仲介料: 1.1,
  保証料: 0.5,
  火災保険: 20000,
  鍵交換: 22000,
  更新料: 0,
};
const options = <T extends Record<string, number>>(obj: T) =>
  z
    .object(
      Object.fromEntries(
        Object.keys(obj).map((k) => [k, z.number().min(0).max(9999999)]),
      ) as { [K in keyof T]: z.ZodNumber },
    )
    .optional()
    .transform((value) => value ?? { ...obj });
export const ledger = z.object({
  flags: z.record(z.string(), meta).default({}),
  presets: z.array(z.object({ name: z.string(), q: query })).default([]),
  archive: z.array(snapshot).default([]),
  weights: options(weights),
  targets: options(targets),
  costs: options(assumptions),
  tracked: z.record(z.string(), property).default({}),
  trends: z
    .record(
      z.string(),
      z.array(z.object({ at: z.iso.datetime(), rent: z.number().optional() })),
    )
    .default({}),
});
export type Ledger = z.infer<typeof ledger>;
export function remember(old: Ledger, now: Snapshot) {
  const trends = { ...old.trends },
    tracked = { ...old.tracked };
  for (const p of now.rows) {
    const points = trends[p.url] ?? [];
    if (points.at(-1)?.at !== p.at)
      trends[p.url] = [...points, { at: p.at, rent: p.rent }];
    if (old.flags[p.url]) tracked[p.url] = p;
  }
  return {
    ...old,
    archive: [
      now,
      ...old.archive.filter((x) => x.data.searchedAt !== now.data.searchedAt),
    ].slice(0, 20),
    trends,
    tracked,
  };
}
export function score(p: Property, b: Ledger) {
  const t = b.targets,
    m = b.flags[p.url];
  const test = (n: number | undefined, limit: number) =>
    n == null ? undefined : n <= limit;
  const has = (s: string) => (p.features.includes(s) ? true : undefined);
  const values = {
    月額上限:
      p.rent != null && p.fee != null
        ? p.rent + p.fee <= t.月額上限
        : undefined,
    通勤: test(m?.commute, t.通勤),
    駅徒歩: test(p.walk, t.駅徒歩),
    面積: p.size != null ? p.size >= t.面積 : undefined,
    築年数: test(p.age, t.築年数),
    "バス・トイレ別": has("バス・トイレ別"),
    独立洗面台: has("独立洗面台"),
    楽器相談可: has("楽器相談可"),
  };
  let sum = 0,
    total = 0;
  const unknown: string[] = [];
  for (const k of Object.keys(values) as (keyof typeof values)[]) {
    const w = b.weights[k];
    total += w;
    if (values[k]) sum += w;
    else if (values[k] === undefined && w) unknown.push(k);
  }
  return {
    points: total ? Math.round((sum * 100) / total) : undefined,
    unknown,
  };
}
function amount(s: string | undefined, rent: number) {
  const v = s?.normalize("NFKC").replace(/[,\s]/g, "");
  if (!v) return;
  if (/^(無|なし|不要|0)$/.test(v)) return 0;
  const match = v.match(/^(\d+(?:\.\d+)?)(万円|円|[ヶかカケ]?月(?:分)?)$/);
  if (match)
    return Math.round(
      +match[1] * (match[2] === "万円" ? 10000 : match[2] === "円" ? 1 : rent),
    );
}
export function costs(p: Property, c: typeof assumptions) {
  if (p.rent == null) return;
  const r = p.rent,
    monthly = r + (p.fee ?? c.管理費);
  const detail = {
    敷金: amount(p.deposit, r) ?? Math.round(r * c.敷金),
    礼金: amount(p.gift, r) ?? Math.round(r * c.礼金),
    仲介料: Math.round(r * c.仲介料),
    保証料: Math.round(monthly * c.保証料),
    火災保険: c.火災保険,
    鍵交換: c.鍵交換,
  };
  const initial = Object.values(detail).reduce((a, b) => a + b, 0);
  return {
    monthly,
    detail,
    initial,
    year: monthly * 12 + initial,
    two: monthly * 24 + initial + c.更新料,
  };
}
export function fingerprint(p: Property) {
  const norm = (s: string) =>
    s
      .normalize("NFKC")
      .replace(/[\sー−-]/g, "")
      .toLowerCase();
  return p.name && p.address && p.size && p.layout && p.floor && p.rent
    ? [norm(p.name), norm(p.address), p.size, p.layout, p.floor, p.rent].join(
        "|",
      )
    : p.url;
}
export function merge(rows: Property[]) {
  const groups: Property[][] = [];
  const buckets = new Map<string, Property[][]>();
  for (const p of rows) {
    const id = fingerprint(p),
      list = buckets.get(id) ?? [];
    const group = list.find((g) =>
      g.every(
        (v) =>
          v.source !== p.source &&
          (!v.roomNo || !p.roomNo || v.roomNo === p.roomNo),
      ),
    );
    if (group) group.push(p);
    else {
      const g = [p];
      groups.push(g);
      list.push(g);
      buckets.set(id, list);
    }
  }
  return groups;
}
export function changes(
  now: Snapshot,
  previous: Snapshot | undefined,
  book: Ledger,
) {
  const result = new Map<string, { tag: string; label: string; p: Property }>();
  for (const row of now.data.results) {
    const { cards, missing } = compare(now, previous, row);
    const prior = new Map(previous?.rows.map((p) => [p.url, p]));
    for (const { p, label } of cards) {
      const re =
        label === "新着" && book.trends[p.url]?.some((t) => t.at < p.at);
      const tag = re
        ? "再掲載候補"
        : label.startsWith("賃料変更")
          ? (prior.get(p.url)?.rent ?? 0) > (p.rent ?? 0)
            ? "値下げ"
            : "値上げ"
          : label === "新着"
            ? label
            : "";
      result.set(p.url, { p, tag, label: re ? tag : label });
    }
    for (const p of missing)
      result.set(p.url, {
        p,
        tag: "前回のみ",
        label: "今回の検索結果にありません（掲載終了は未確認）",
      });
  }
  return result;
}
export function priorFor(q: Query, b: Ledger) {
  return b.archive.find((s) => key(q) === key(s.q));
}
