"use client";
import { useState, useEffect, useMemo } from "react";
import type { Property, Query } from "../lib/sources/types";
import { useBook } from "../lib/store";
import { market, observed, deal } from "../lib/insights";
import { stationMatch, warnings } from "../lib/rules";
import dynamic from "next/dynamic";
const Planner = dynamic(() => import("./planner"), { ssr: false });
const items = {
  手取り: 225000,
  奨学金: 25000,
  食費: 40000,
  光熱費: 12000,
  通信費: 5000,
  その他: 20000,
};
function useLocal<T>(key: string, defaults: T) {
  const [value, set] = useState(defaults);
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        data &&
        Object.keys(defaults as object).every((k) => Number.isFinite(data[k]))
      )
        set(data);
    } catch {}
    const clear = () => set(defaults);
    window.addEventListener("clear-book", clear);
    return () => window.removeEventListener("clear-book", clear);
  }, [key, defaults]);
  return [
    value,
    (next: T) => {
      set(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent("budget", { detail: next }));
      } catch {}
    },
  ] as const;
}
export function Warning({ text }: { text: string }) {
  return (
    <>
      {warnings(text).map((x) => (
        <p className="accent" key={x.name}>
          <b>要確認　{x.name}</b>「{x.quote}」
        </p>
      ))}
    </>
  );
}
export function Assessment({
  p,
  rows,
  q,
}: {
  p: Property;
  rows: Property[];
  q?: Query;
}) {
  const [b, set] = useState(items);
  useEffect(() => {
    const read = () => {
      try {
        const v = JSON.parse(localStorage.getItem("budget") ?? "null");
        if (v && Object.keys(items).every((k) => Number.isFinite(v[k]))) set(v);
      } catch {}
    };
    read();
    window.addEventListener("budget", read);
    return () => window.removeEventListener("budget", read);
  }, []);
  const info = useMemo(() => deal(p, rows), [p, rows]);
  const m = q?.commute,
    route = m?.routes.find(
      (r) =>
        stationMatch(p.station, [r.from]) &&
        p.walk != null &&
        r.minutes + p.walk + m.endWalk <= m.minutes &&
        r.transfers <= m.transfers &&
        (m.pass == null || (r.pass != null && r.pass <= m.pass)),
    );
  const remain = b.手取り - b.奨学金 - b.食費 - b.光熱費 - b.通信費 - b.その他;
  return (
    <>
      <p>
        {info
          ? "類似" +
            info.count +
            "件の中央値 " +
            info.mid.toLocaleString() +
            "円 ／ " +
            Math.abs(info.delta).toLocaleString() +
            "円（" +
            Math.abs(info.rate) +
            "%）" +
            (info.delta > 0 ? "割安" : info.delta < 0 ? "割高" : "同額")
          : "相場判定保留（比較データ不足）"}
      </p>
      {route && m && (
        <p>
          {m.to}まで徒歩込み {route.minutes + p.walk! + m.endWalk}分・乗換
          {route.transfers}回・定期{" "}
          {route.pass == null ? "不明" : route.pass.toLocaleString() + "円／月"}
        </p>
      )}
      <p>
        生活費控除後の月残額　
        {p.rent != null && p.fee != null
          ? (remain - p.rent - p.fee).toLocaleString() + "円"
          : "管理費・賃料不明"}
      </p>
      <Warning text={p.features.join("、")} />
    </>
  );
}
export function Extras({ rows }: { rows: Property[] }) {
  const book = useBook((s) => s.data);
  const [money, save] = useLocal("budget", items);
  const [open, toggle] = useState(false);
  const stats = useMemo(() => market(rows), [rows]),
    old = useMemo(() => observed(book), [book]);
  return (
    <>
      <details className="tools panel mb-4">
        <summary>家計シミュレーション・市場分析</summary>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(money).map(([k, v]) => (
            <label key={k}>
              {k}（月額・円）
              <input
                type="number"
                min={0}
                value={v}
                onChange={(e) =>
                  save({ ...money, [k]: Math.max(0, Number(e.target.value)) })
                }
              />
            </label>
          ))}
        </div>
        <p>
          初期値は仮定です。物件ごとの残額は賃料・管理費と上記支出を差し引いて表示します。
        </p>
        <h4>今回の検索範囲（賃料のみ）</h4>
        <small>
          同じ駅・間取り、面積差5㎡以内、築年差10年以内の他の5件以上で割安度を比較します。地域全体の相場ではありません。
        </small>
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                <th>区分</th>
                <th>件数</th>
                <th>平均（円）</th>
                <th>中央値（円）</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((r) => (
                <tr key={r.key}>
                  <th>{r.key}</th>
                  <td>
                    <meter min={0} max={rows.length || 1} value={r.count} />{" "}
                    {r.count}
                  </td>
                  <td>{r.mean.toLocaleString()}</td>
                  <td>{r.median.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h4>全履歴の初回確認数（URL単位）</h4>
        {old.daily.map(([day, n]) => (
          <p key={day}>
            {day}　
            <meter
              value={n}
              max={Math.max(...old.daily.map((r) => r[1]))}
            />{" "}
            {n}件
          </p>
        ))}
        <p>
          値下げを確認した割合 {old.rate}% ／ 初回〜最終確認の平均 {old.days} 日
        </p>
      </details>
      <details
        className="tools panel mb-4"
        onToggle={(e) => toggle(e.currentTarget.open)}
      >
        <summary>家具配置シミュレーション</summary>
        {open && <Planner />}
      </details>
    </>
  );
}
export function Travel({ q }: { q: Query }) {
  const c = q.commute;
  const [to, set] = useState(c?.to ?? "大門"),
    [routes, write] = useState(
      c?.routes
        .map((r) => [r.from, r.minutes, r.transfers, r.pass].join(","))
        .join("\n") ?? "",
    );
  const [from, choose] = useState("馬込"),
    [status, say] = useState("");
  return (
    <details className="tools" open={!!c}>
      <summary>通勤・定期代で絞り込み</summary>
      <label>
        <input name="useRoute" type="checkbox" defaultChecked={!!c} />{" "}
        通勤条件を使う
      </label>
      <label>
        勤務先の駅
        <input
          name="to"
          value={to}
          onChange={(e) => {
            set(e.target.value);
            write("");
          }}
        />
      </label>
      <label>
        出発駅
        <input value={from} onChange={(e) => choose(e.target.value)} />
      </label>
      <button
        type="button"
        onClick={async () => {
          say("照会中…");
          try {
            const res = await fetch("/api/commute", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ from, to }),
            });
            const r = await res.json();
            if (!res.ok) return say(r.message);
            write((old) =>
              [old, [from, r.minutes, r.transfers, r.pass].join(",")]
                .filter(Boolean)
                .join("\n"),
            );
            say("経路を追加しました。");
          } catch {
            say("通信に失敗しました。");
          }
        }}
      >
        駅すぱあとで経路を追加
      </button>
      <p>{status}</p>
      <label>
        駅名, 駅間分数, 乗換回数, 月額定期（任意）
        <textarea
          name="routes"
          placeholder="1駅1行。手入力も可能"
          value={routes}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <small>
        勤務先の駅を変更すると経路欄を消去します。物件からの徒歩も含めます。
      </small>
      {[
        "通勤上限（分）",
        "降車後の徒歩（分）",
        "乗換上限（回）",
        "定期上限（円）",
      ].map((label, i) => (
        <label key={label}>
          {label}
          <input
            name={["minutes", "endWalk", "transfers", "pass"][i]}
            defaultValue={
              [c?.minutes ?? 30, c?.endWalk ?? 0, c?.transfers ?? 0, c?.pass][i]
            }
            type="number"
            min={0}
          />
        </label>
      ))}
    </details>
  );
}
