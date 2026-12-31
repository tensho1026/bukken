import { sites, type Source, type Query } from "./types";

const tokyo: Record<string, string> = Object.fromEntries(
  "千代田:chiyoda 中央:chuo 港:minato 新宿:shinjuku 文京:bunkyo 台東:taito 墨田:sumida 江東:koto 品川:shinagawa 目黒:meguro 大田:ota 世田谷:setagaya 渋谷:shibuya 中野:nakano 杉並:suginami 豊島:toshima 北:kita 荒川:arakawa 板橋:itabashi 練馬:nerima 足立:adachi 葛飾:katsushika 江戸川:edogawa"
    .split(" ")
    .map((pair) => {
      const [ward, slug] = pair.split(":");
      return [ward + "区", slug];
    }),
);
const cities: Record<string, [string, string]> = {
  調布市: ["tokyo", "chofu"],
  三鷹市: ["tokyo", "mitaka"],
  武蔵野市: ["tokyo", "musashino"],
  八王子市: ["tokyo", "hachioji"],
  町田市: ["tokyo", "machida"],
  府中市: ["tokyo", "fuchu"],
  立川市: ["tokyo", "tachikawa"],
  川口市: ["saitama", "kawaguchi"],
  市川市: ["chiba", "ichikawa"],
  船橋市: ["chiba", "funabashi"],
};
export const equipment = new Map([
  ["バス・トイレ別", "0400301"],
  ["2階以上", "0400101"],
  ["室内洗濯機置場", "0400501"],
  ["エアコン", "0400601"],
  ["オートロック", "0400801"],
]);
const stationPages = new Map([
  ["馬込", ["35690", "magome_06399", "000005353"]],
  ["西馬込", ["29410", "nishimagome_06398", "000005354"]],
]);
export function plan(source: Source, q: Query) {
  const city =
    q.city?.replace(/^東京都/, "") ||
    q.areas.find((a) => Object.hasOwn(tokyo, a) || Object.hasOwn(cities, a)) ||
    ([...q.stations, ...q.areas].some((s) =>
      stationPages.has(s.replace(/駅$/, "")),
    )
      ? "大田区"
      : "");
  const place = Object.hasOwn(tokyo, city)
    ? ["tokyo", tokyo[city]]
    : Object.hasOwn(cities, city)
      ? cities[city]
      : undefined;
  if (!place) return;
  const [pref, slug] = place;
  const applied: (keyof Query)[] = q.city ? ["city"] : [];
  const names = q.stations.length ? q.stations : q.areas;
  const station =
    city === "大田区" && names.length === 1
      ? stationPages.get(names[0].replace(/駅$/, ""))
      : undefined;
  let path = "/chintai/" + pref + "/" + slug + "-city/list/";
  if (source === "CHINTAI") {
    const index = Object.keys(tokyo).indexOf(city);
    const code =
      index >= 0
        ? 13101 + index
        : [
            13208, 13204, 13203, 13201, 13209, 13206, 13202, 11203, 12203,
            12204,
          ][Object.keys(cities).indexOf(city)];
    path = station
      ? "/list/eki/tokyo/" + station[2] + "/"
      : "/list/area/" + pref + "/" + code + "/";
    if (q.max && q.max >= 40000 && q.max <= 200000 && q.max % 5000 === 0) {
      path += "?ct=" + q.max / 1000;
      applied.push("max");
    }
  } else if (source === "SUUMO") {
    path =
      "/chintai/" +
      pref +
      "/" +
      (station ? "ek_" + station[0] : "sc_" + slug) +
      "/";
    const params = new URLSearchParams();
    if (q.max && q.max >= 30000 && q.max <= 200000 && q.max % 5000 === 0) {
      params.set("ct", (q.max / 10000).toFixed(1));
      applied.push("max");
    }
    if (
      q.min &&
      q.min >= 30000 &&
      q.min <= 200000 &&
      q.min % 5000 === 0 &&
      !q.fees
    ) {
      params.set("cb", (q.min / 10000).toFixed(1));
      applied.push("min");
    }
    for (const feature of new Set(q.features)) {
      const code = equipment.get(feature);
      if (code) params.append("tc", code);
    }
    if (params.has("tc") && q.features.every((s) => equipment.has(s)))
      applied.push("features");
    if (params.size) path += "?" + params.toString();
  } else if (source === "LIFULL HOME’S") {
    const theme = new Map([
      [50000, 11153],
      [70000, 11154],
      [80000, 11155],
      [90000, 11156],
      [100000, 11157],
    ]).get(
      q.max && q.max <= 100000
        ? ([50000, 70000, 80000, 90000, 100000].find((n) => n >= q.max!) ?? 0)
        : 0,
    );
    if (theme && [50000, 70000, 80000, 90000, 100000].includes(q.max!))
      applied.push("max");
    path =
      "/chintai/" +
      (theme ? "theme/" + theme + "/" : "") +
      pref +
      "/" +
      (station ? station[1] + "-st" : slug + "-city") +
      "/list/";
  }
  if (
    station &&
    (source === "SUUMO" ||
      source === "LIFULL HOME’S" ||
      source === "CHINTAI") &&
    q.stations.length
  )
    applied.push("stations");
  return { url: new URL(path, sites[source]).href, applied };
}
export const supportedCities = [...Object.keys(tokyo), ...Object.keys(cities)];
