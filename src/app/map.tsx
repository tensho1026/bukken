"use client";
import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Property } from "../lib/sources/types";
export type Point = [number, number];
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  return Math.round(
    12742000 *
      Math.asin(
        Math.sqrt(
          Math.sin(((a[1] - b[1]) * rad) / 2) ** 2 +
            Math.cos(a[1] * rad) *
              Math.cos(b[1] * rad) *
              Math.sin(((a[0] - b[0]) * rad) / 2) ** 2,
        ),
      ),
  );
}
export async function locate(
  address: string,
  signal: AbortSignal,
): Promise<Point> {
  const r = await fetch("/api/location", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  });
  const point = (await r.json()).point;
  if (
    !r.ok ||
    !Array.isArray(point) ||
    point.length !== 2 ||
    !point.every(Number.isFinite)
  )
    throw Error();
  return point as Point;
}
export default function MapView({ rows }: { rows: Property[] }) {
  const [layer, choose] = useState("通常");
  const root = useRef<HTMLDivElement>(null),
    [office, set] = useState(""),
    [active, start] = useState<string>(),
    [status, report] = useState("");
  const json = JSON.stringify(rows.map((p) => [p.address, p.rent, p.name]));
  useEffect(() => {
    if (active === undefined) return;
    const controller = new AbortController(),
      signal = controller.signal;
    let map: import("maplibre-gl").Map | undefined;
    async function draw() {
      const { Map, Marker, Popup, LngLatBounds } = await import("maplibre-gl");
      if (signal.aborted || !root.current) return;
      map = new Map({
        container: root.current,
        center: [139.72, 35.59],
        zoom: 12,
        style: {
          version: 8,
          sources: {
            osm: {
              type: "raster",
              tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
              tileSize: 256,
              attribution:
                '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            },
          },
          layers: [{ id: "osm", type: "raster", source: "osm" }],
        },
      });
      const bounds = new LngLatBounds();
      const pin = (p: Point, name: string, label: string, color: string) => {
        if (!map || signal.aborted) return;
        const el = document.createElement("button");
        el.textContent = label;
        el.style.cssText =
          "color:white;background:" +
          color +
          ";border-radius:7px;padding:3px 6px";
        new Marker({ element: el })
          .setLngLat(p)
          .setPopup(new Popup().setText(name))
          .addTo(map);
      };
      const locations = new globalThis.Map<string, Point>();
      const points = [] as { p: Point; name: string; rent: number | null }[];
      let misses = 0;
      for (const [address, rent, name] of JSON.parse(json)) {
        if (signal.aborted) return;
        if (!address) {
          misses++;
          continue;
        }
        try {
          const p = locations.get(address) ?? (await locate(address, signal));
          locations.set(address, p);
          points.push({ p, name: name || address, rent });
          bounds.extend(p);
        } catch {
          misses++;
        }
        await new Promise((r) => setTimeout(r, 400));
      }
      if (signal.aborted) return;
      let officePoint: Point | undefined;
      if (active)
        try {
          officePoint = await locate(active, signal);
          bounds.extend(officePoint);
          pin(officePoint, "勤務先", "勤務先", "#413b80");
        } catch {
          misses++;
        }
      if (signal.aborted) return;
      if (!points.length) {
        report("物件の位置を取得できませんでした。");
        return;
      }
      map.fitBounds(bounds, { padding: 45, maxZoom: 15 });
      const [lng, lat] = points[0].p;
      const heights = async (p: Point) => {
        try {
          const r = await fetch("/api/elevation", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(p),
            signal,
          });
          const h = (await r.json()).elevation;
          return typeof h === "number" ? h : undefined;
        } catch {
          return;
        }
      };
      const elevation = heights(points[0].p);
      const hazard = "https://disaportaldata.gsi.go.jp/raster/";
      const pref = rows[0]?.address?.startsWith("埼玉")
        ? "11"
        : rows[0]?.address?.startsWith("千葉")
          ? "12"
          : "13";
      const layers = [
        ["洪水", hazard + "01_flood_l2_shinsuishin_data", 17],
        ["傾斜", "https://cyberjapandata.gsi.go.jp/xyz/slopemap", 15],
        ...["dosekiryu", "kyukeisha", "jisuberi"].map((n) => [
          "土砂",
          hazard + "05_" + n + "keikaikuiki_data/" + pref,
          17,
        ]),
      ] as const;
      const drawLayer = () => {
        if (!map || signal.aborted) return;
        layers.forEach(([group, url, level], i) => {
          if (layer !== group) return;
          const id = "hazard" + i;
          map!.addSource(id, {
            type: "raster",
            tiles: [url + "/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: Number(level),
            attribution: "出典：国土地理院・ハザードマップポータルサイト",
          });
          map!.addLayer({
            id,
            type: "raster",
            source: id,
            paint: { "raster-opacity": 0.6 },
          });
        });
      };
      if (map.isStyleLoaded()) drawLayer();
      else map.once("load", drawLayer);

      const stations: Point[] = [];
      const facilities: { p: Point; label: string; name: string }[] = [];
      let note = "";
      try {
        const query =
          '[out:json][timeout:8];(node["railway"="station"](around:1800,' +
          lat +
          "," +
          lng +
          ' );node["amenity"="hospital"](around:3000,' +
          lat +
          "," +
          lng +
          ');node["shop"~"^(supermarket|convenience)$"](around:900,' +
          lat +
          "," +
          lng +
          "););out 60;";
        const r = await fetch(
          "https://overpass-api.de/api/interpreter?data=" +
            encodeURIComponent(query),
          { signal: AbortSignal.any([signal, AbortSignal.timeout(11000)]) },
        );
        for (const n of (await r.json()).elements) {
          const p: Point = [n.lon, n.lat],
            label = n.tags.railway
              ? "駅"
              : n.tags.amenity === "hospital"
                ? "病院"
                : n.tags.shop === "supermarket"
                  ? "スーパー"
                  : "コンビニ";
          if (label === "駅") stations.push(p);
          facilities.push({ p, label, name: n.tags.name || label });
          pin(p, n.tags.name || label, label, "#226857");
        }
      } catch {
        note = " 周辺施設の取得に失敗しました。";
      }
      if (signal.aborted) return;
      for (const { p, name, rent } of points) {
        const nearest = Math.min(...stations.map((s) => distance(p, s)));
        pin(
          p,
          name +
            (nearest <= 1800 ? " ／ 表示駅まで約" + nearest + "m" : "") +
            (officePoint
              ? " ／ 勤務先まで約" + distance(officePoint, p) + "m"
              : ""),
          rent == null ? "物件" : rent / 10000 + "万",
          "#b84619",
        );
      }
      const h = await elevation;
      if (signal.aborted) return;
      note += " 先頭物件の概算標高 " + (h == null ? "不明" : h + "m") + "。";
      for (const kind of ["駅", "病院", "スーパー", "コンビニ"]) {
        const closest = facilities
          .filter((f) => f.label === kind)
          .sort(
            (a, b) => distance(points[0].p, a.p) - distance(points[0].p, b.p),
          )[0];
        if (!closest) continue;
        note +=
          " " +
          kind +
          "：" +
          closest.name +
          " 約" +
          distance(points[0].p, closest.p) +
          "m。";
        if (kind === "駅" && h != null) {
          const other = await heights(closest.p);
          if (other != null)
            note += " 駅との標高差 " + Math.abs(other - h).toFixed(1) + "m。";
        }
      }
      if (signal.aborted) return;
      report(points.length + "件を表示。位置不明 " + misses + "件。" + note);
    }
    report("位置を確認しています…");
    draw().catch(() => {
      if (!signal.aborted)
        report("地図を表示できません。WebGLとネットワークを確認してください。");
    });
    return () => {
      controller.abort();
      map?.remove();
    };
  }, [active, json, layer]);
  return (
    <div className="my-3">
      <p>
        先頭10件の住所と任意の勤務先をこのアプリのサーバー経由で国土地理院の住所検索に送信します。OSM地図・Overpassに位置情報を送信します。ピンは概算、距離は直線です。施設は先頭物件周辺のみ。
      </p>
      <input
        aria-label="勤務先住所"
        placeholder="勤務先住所（任意）"
        value={office}
        onChange={(e) => set(e.target.value)}
      />
      <button onClick={() => start(office)}>同意して地図を表示</button>
      <select
        aria-label="地図レイヤー"
        value={layer}
        onChange={(e) => choose(e.target.value)}
      >
        {["通常", "洪水", "土砂", "傾斜"].map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <small>
        出典：国土地理院・ハザードマップポータルサイト。土砂は先頭物件の都県のみ。色がない場所も安全とは限りません。凡例と最新情報は公式地図で確認してください。
      </small>
      <a
        href="https://disaportal.gsi.go.jp/maps/"
        target="_blank"
        rel="noreferrer"
      >
        重ねるハザードマップ ↗
      </a>
      <a
        target="_blank"
        rel="noreferrer"
        href="https://doboku.metro.tokyo.lg.jp/start/03-jyouhou/ekijyouka/top.aspx/"
      >
        東京都の液状化予測図 ↗
      </a>
      <a
        target="_blank"
        rel="noreferrer"
        href="https://www.mlit.go.jp/toshi/toshi_tobou_tk_000038.html"
      >
        全国の液状化傾向図 ↗
      </a>
      <p>{status}</p>
      <div style={{ height: active === undefined ? 0 : 390 }} ref={root} />
    </div>
  );
}
