import type { Property, Query } from "./sources/types";
export function stationName(raw = "") {
  const token = raw
    .normalize("NFKC")
    .trim()
    .replace(/[「」『』]/g, "")
    .split(/(?:徒歩|\s+歩\d|バス\d)/)[0]
    .trim();
  return (
    token.match(/(?:^|[\s/・])([^\s/・]+)駅(?:$|\s|\d)/)?.[1] ??
    token.split(/[\s/]/).at(-1)?.replace(/駅$/, "") ??
    ""
  );
}
export function stationMatch(field: string | undefined, values: string[]) {
  if (!values.length) return true;
  if (!field) return false;
  const stop = stationName(field);
  return values.some((raw) => {
    const v = raw.normalize("NFKC").trim();
    if (v.endsWith("線"))
      return field
        .normalize("NFKC")
        .split(/[\s/・]/)
        .some((s) => s === v || s.endsWith(v));
    return !!stop && stationName(v) === stop;
  });
}
export function extraMatches(p: Property, q: Query) {
  const text = [p.structure, ...p.features].join(" ");
  if (
    q.exclude?.some((v) =>
      v === "1階"
        ? p.floor === 1
        : v === "木造"
          ? /木造/.test(text)
          : text.includes(v),
    )
  )
    return false;
  if (q.move) {
    if (!p.move) return false;
    if (q.move === "即入居") {
      if (!/即入居|即時|即日/.test(p.move)) return false;
    } else {
      const month = p.move.normalize("NFKC").match(/(?:(\d{4})年)?(\d{1,2})月/);
      if (
        !month ||
        Number(month[2]) !== Number(q.move.slice(5)) ||
        (month[1] && month[1] !== q.move.slice(0, 4))
      )
        return false;
    }
  }
  return commuteMatches(p.station, p.walk, q);
}
export function commuteMatches(
  station: string | undefined,
  walk: number | undefined,
  q: Query,
) {
  if (q.commute) {
    const c = q.commute;
    return (
      walk != null &&
      c.routes.some(
        (r) =>
          stationMatch(station, [r.from]) &&
          r.minutes + walk + c.endWalk <= c.minutes &&
          r.transfers <= c.transfers &&
          (c.pass == null || (r.pass != null && r.pass <= c.pass)),
      )
    );
  }
  return true;
}
export function warnings(text: string) {
  const checks = [
    ["定期借家", /定期借家|定期建物賃貸借/],
    ["短期解約", /短期解約|違約金/],
    ["告知事項", /告知事項(?!なし|無し)|心理的瑕疵/],
    ["保証会社", /保証会社.{0,12}(必須|要|加入義務)/],
    ["清掃費", /クリーニング|清掃費/],
    ["楽器不可", /楽器.{0,4}(不可|禁止|NG)/i],
    ["再契約不可", /再契約.{0,3}(不可|禁止)/],
    ["更新料を確認", /更新料(?!なし|不要|0円)/],
  ] as const;
  return checks.flatMap(([name, re]) => {
    const m = text.match(re);
    return m
      ? [{ name, quote: text.slice(Math.max(0, m.index! - 14), m.index! + 60) }]
      : [];
  });
}
