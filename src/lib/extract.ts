import { commuteMatches, stationMatch } from "./rules";
import { load } from "cheerio/slim";
import {
  property,
  sites,
  type Source,
  type Property,
  type Query,
} from "./sources/types";

export const formats = {
  CHINTAI: {
    path: /^\/detail\/bk\/[a-z0-9]+\/?$/i,
    building: ".c-building",
    room: ".c-cassette-list",
    price: ".c-cassette-list__price-main",
    fee: ".c-cassette-list__price-sub",
  },
  SUUMO: {
    path: /^\/chintai\/jnc_[0-9]+\/?$|^\/chintai\/bc_[0-9]+\/?$/,
    building: ".cassetteitem,.property_unit",
    room: ".js-cassette_link,tr,.property_unit",
    price: ".cassetteitem_price--rent,.detailbox-property-point",
    fee: ".cassetteitem_price--administration",
  },
  "LIFULL HOME’S": {
    path: /^\/chintai\/(?:room\/[a-z0-9_-]+|b-\d+)\/?$/i,
    building:
      ".mod-mergeBuilding,.mod-mergeBuilding--rent,div.prg-building,.mod-building",
    room: "tr,.mod-mergeBuilding--room,.prg-room,.unit",
    price: ".price .num,.priceLabel,.rent,.price",
    fee: ".management,.manageFee,.managementFee",
  },
  アットホーム: {
    path: /^\/chintai\/(?:[a-z]+\/)?[0-9]{6,}\/?$/,
    building: ".property,.building,.property-list-item,.property_unit",
    room: "tr,.property,.property-list-item,.property_unit,.room",
    price: ".price,.rent,.property-price",
    fee: ".management,.management-fee",
  },
};
const clean = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim();
const number = (v?: string) => (v === undefined ? undefined : Number(v));
export function yen(t: string) {
  const m = clean(t)
    .replace(/,/g, "")
    .match(/([0-9]+(?:\.[0-9]+)?)\s*(万?)円/);
  return m ? Math.round(Number(m[1]) * (m[2] ? 10000 : 1)) : undefined;
}
// Parse inert HTML. Never execute scripts or retrieve linked resources.
export function extract(source: Source, html: string, at: string, q?: Query) {
  const $ = load(html);
  $("script,style,noscript,template,iframe").remove();
  const f = formats[source],
    rows = new Map<string, Property>();
  $("br").replaceWith(" ");
  const text = (el: ReturnType<typeof $>) => clean(el.text());
  const anchors = $("a[href]").toArray();
  let skipped = 0;
  for (const anchor of anchors) {
    const a = $(anchor),
      href = a.attr("href")!;
    if (!URL.canParse(href, sites[source])) continue;
    const u = new URL(href, sites[source]);
    if (
      u.origin !== new URL(sites[source]).origin ||
      !f.path.test(u.pathname) ||
      u.username ||
      u.password
    )
      continue;
    const url = u.origin + u.pathname;
    if (rows.has(url)) continue;
    let room = a.closest(f.room);
    if (!room.length && source === "アットホーム")
      room = a.closest("article,li");
    if (!room.length) continue;
    const building = a.closest(f.building);
    const parent = building.length ? building : room;
    const first = (selector: string) =>
      text(parent.find(selector).first()) || undefined;
    const cell = (selector: string) => text(room.find(selector).first());
    const body = room.find("td").length
        ? room
            .find("td")
            .toArray()
            .map((e) => text($(e)))
            .join(" ")
        : text(room),
      info =
        text(parent.find(".cassetteitem-detail,.moduleHead").first()) ||
        text(parent).slice(0, 300);
    const ageInfo =
      text(parent.find(".cassetteitem_detail-col3").first()) ||
      text(
        parent
          .find("th")
          .filter((_, e) => text($(e)).includes("築年数"))
          .first()
          .next(),
      ) ||
      info;
    const expenses = cell("td.price>span").split("/")[1]?.trim();
    const terms = cell("td.price").split(/円\s+/).at(-1)?.split("/");
    const labeled = (label: string) => {
      const key = parent
        .find("th,dt")
        .filter((_, e) => text($(e)) === label)
        .first();
      return text(key.next("td,dd")) || undefined;
    };
    const rent =
      yen(cell(f.price)) ??
      yen(cell("td.price")) ??
      (source === "アットホーム" ? yen(body) : undefined);
    if (rent == null) {
      skipped++;
      continue;
    }
    const feeText =
      cell(f.fee) ||
      expenses ||
      body.match(/(?:管理費|共益費)[等\s:]*([\d,.]+万?円|なし)/)?.[1] ||
      "";
    const stops = parent
      .find(
        ".cassetteitem_detail-col2 .cassetteitem_detail-text,.prg-stationText",
      )
      .toArray()
      .map((e) => text($(e)));
    const station =
      stops.find(
        (s) =>
          stationMatch(s, q?.stations ?? []) &&
          (!q?.commute ||
            commuteMatches(
              s,
              s.includes("バス")
                ? undefined
                : number(s.match(/徒?歩\s*(\d+)\s*分/)?.[1]),
              q,
            )) &&
          (q?.walk == null ||
            (!s.includes("バス") &&
              Number(s.match(/徒?歩\s*(\d+)分/)?.[1]) <= q.walk)),
      ) ||
      first(
        ".c-building__meta-text,.cassetteitem_detail-col2 .cassetteitem_detail-text,.prg-stationText,td.traffic,.access,.station",
      ) ||
      labeled("交通") ||
      info.match(/[^\s]{1,40}駅\s*徒歩\s*\d+分/)?.[0];
    const address =
      text(parent.find(".c-building__meta-text").eq(1)) ||
      first(".cassetteitem_detail-col1,td.address,span.address,.location") ||
      labeled("所在地") ||
      info.match(
        /(?:東京都|北海道|大阪府|京都府|[^\s]{2,3}県)[^\s]{2,60}/,
      )?.[0];
    const age = ageInfo.match(/築\s*(\d+)\s*年/)?.[1];
    const floor = Number(
      (source === "SUUMO"
        ? text(room.find("td").eq(2))
        : source === "CHINTAI"
          ? cell(".c-cassette-list__room").split("号室").pop()!.trim()
          : cell(".floar")
      ).match(/^(\d+)階/)?.[1],
    );
    const featureSelector =
      ".c-cassette-list__tag,.cassetteitem_tag,.feature,.equipment,.specTag,.tag";
    const images = new Map<string, string>();
    for (const img of [
      ...parent
        .find(
          ".cassetteitem-detail img,.c-building__thumb img,.bukkenPhoto img,.moduleHead img",
        )
        .toArray(),
      ...room.find("img").toArray(),
    ]) {
      const src =
        img.attribs["data-original"] ||
        img.attribs.rel ||
        img.attribs.src ||
        "";
      if (
        !/^https:\/\/(?:img\d+\.suumo\.com|image\d*\.homes\.jp|img\.chintai\.net)\//.test(
          src,
        ) ||
        src.length > 2048
      )
        continue;
      const alt = img.attribs.alt || "";
      const tag =
        /間取/.test(alt) || $(img).closest(".floarPlan").length
          ? "間取り図"
          : /外観/.test(alt)
            ? "外観"
            : /内観|室内|居室/.test(alt)
              ? "内装"
              : "掲載写真";
      images.set(src, tag);
      if (images.size >= 4) break;
    }
    const photos = [...images.keys()];
    const p = property.safeParse({
      photos,
      photoTypes: [...images.values()],
      move: body.match(
        /即入居可|即時|即日|(?:\d{4}年)?\d{1,2}月(?:上旬|中旬|下旬)?入居/,
      )?.[0],
      structure: info.match(/木造|鉄筋コンクリート|鉄骨造/)?.[0],
      floor: Number.isFinite(floor) ? floor : undefined,
      roomNo: cell(".c-cassette-list__room-num,.roomNumber") || undefined,
      source,
      url,
      at,
      rent,
      name: first(
        ".c-building__name,.cassetteitem_content-title,.property_unit-title,.buildingName,.property-name,.bukkenName,.title",
      )?.slice(0, 120),
      fee:
        ["なし", "無"].includes(feeText) || feeText.includes("管理費等なし")
          ? 0
          : yen(feeText),
      deposit:
        text(room.find(".c-cassette-list__deposit-text").first()) ||
        cell(".cassetteitem_price--deposit,.deposit") ||
        (terms?.length === 4 ? terms[0] : undefined),
      gift:
        text(room.find(".c-cassette-list__deposit-text").eq(1)) ||
        cell(".cassetteitem_price--gratuity,.keyMoney") ||
        (terms?.length === 4 ? terms[1] : undefined),
      address: address?.slice(0, 120),
      station: station?.slice(0, 120),
      walk: station?.includes("バス")
        ? undefined
        : number(station?.match(/徒?歩\s*(\d+)\s*分/)?.[1]),
      layout: body.includes("ワンルーム")
        ? "1R"
        : body.match(/\d+S?(?:LDK|DK|K|R|ワンルーム)/i)?.[0].toUpperCase(),
      size: number(body.match(/(\d+(?:\.\d+)?)\s*m[2²]/i)?.[1]),
      age: age ? Number(age) : ageInfo.includes("新築") ? 0 : undefined,
      kind: info.match(/マンション|アパート|一戸建て|テラスハウス/)?.[0],
      features: [
        ...new Set([
          ...(floor >= 2 ? ["2階以上"] : []),
          ...room
            .find(featureSelector)
            .toArray()
            .map((e) => text($(e)).replace(/^#/, ""))
            .filter((s) => s && s.length <= 120),
        ]),
      ].slice(0, 30),
    });
    if (p.success) rows.set(url, p.data);
    else skipped++;
  }
  if (
    !rows.size &&
    !/(?:検索結果|該当物件|該当件数)\s*[:：]?\s*0\s*件|条件に合う物件はありません/.test(
      text($.root()),
    )
  )
    throw Error("unrecognized");
  return { rows: [...rows.values()], skipped };
}
