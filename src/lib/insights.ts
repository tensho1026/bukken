import type { Property } from "./sources/types";
import { stationName } from "./rules";
import { merge, type Ledger } from "./analysis";
export function buildings(rows: Property[]) {
  const groups = new Map<string, Property[]>();
  for (const p of rows) {
    const id =
      p.name && p.address
        ? [p.name, p.address].join("|").normalize("NFKC").replace(/\s/g, "")
        : p.url;
    const g = groups.get(id) ?? [];
    g.push(p);
    groups.set(id, g);
  }
  return [...groups.values()];
}
export function median(nums: number[]) {
  if (!nums.length) return;
  const sorted = [...nums].sort((a, b) => a - b);
  return (
    (sorted[Math.floor((nums.length - 1) / 2)] +
      sorted[Math.floor(nums.length / 2)]) /
    2
  );
}
export function market(rows: Property[]) {
  const table = new Map<string, number[]>();
  const unique = merge(rows).map((g) => g[0]);
  for (const p of unique) {
    if (p.rent == null) continue;
    const keys = [
      "駅：" + (stationName(p.station) || "不明"),
      "築年：" +
        (p.age == null ? "不明" : Math.floor(p.age / 10) * 10 + "年台"),
      "賃料：" + Math.floor(p.rent / 10000) + "万円台",
    ];
    if (p.size) keys.push("㎡単価：" + (stationName(p.station) || "不明"));
    for (const key of keys) {
      const a = table.get(key) ?? [];
      a.push(key.startsWith("㎡") ? Math.round(p.rent / p.size!) : p.rent);
      table.set(key, a);
    }
  }
  return [...table]
    .map(([key, a]) => ({
      key,
      count: a.length,
      mean: Math.round(a.reduce((a, b) => a + b, 0) / a.length),
      median: median(a)!,
    }))
    .sort((a, b) => a.key.localeCompare(b.key, "ja", { numeric: true }));
}
export function deal(p: Property, rows: Property[]) {
  if (!p.station || !p.layout || !p.size || !p.rent || p.age == null) return;
  const matches = merge(rows)
    .filter((g) => !g.some((v) => v.url === p.url))
    .map((g) => g[0])
    .filter(
      (x) =>
        x.rent &&
        x.layout === p.layout &&
        x.size &&
        Math.abs(x.size - p.size!) <= 5 &&
        x.age != null &&
        Math.abs(x.age - p.age!) <= 10 &&
        stationName(x.station) === stationName(p.station),
    );
  if (matches.length < 5) return;
  const mid = median(matches.map((x) => x.rent!))!;
  return {
    count: matches.length,
    mid,
    delta: mid - p.rent,
    rate: Math.round((1 - p.rent / mid) * 1000) / 10,
  };
}
export function observed(b: Ledger) {
  const daily = new Map<string, number>();
  let cuts = 0,
    days = 0,
    total = 0;
  for (const points of Object.values(b.trends)) {
    if (!points.length) continue;
    const day = new Date(Date.parse(points[0].at) + 32400000)
      .toISOString()
      .slice(0, 10);
    daily.set(day, (daily.get(day) ?? 0) + 1);
    if (
      points.some(
        (p, i) => i && p.rent != null && p.rent < (points[i - 1].rent ?? 0),
      )
    )
      cuts++;
    days += Math.floor(
      (Date.parse(points.at(-1)!.at) - Date.parse(points[0].at)) / 86400000,
    );
    total++;
  }
  return {
    daily: [...daily].sort(),
    rate: total ? Math.round((cuts / total) * 1000) / 10 : 0,
    days: total ? Math.round((days / total) * 10) / 10 : 0,
  };
}
