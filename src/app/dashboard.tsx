"use client";
import { buildings } from "../lib/insights";
import { Warning } from "./insights";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useBook, mark, update, cache } from "../lib/store";
import { changes, costs, score, merge, stages } from "../lib/analysis";
import type { Property, Query, Source } from "../lib/sources/types";
import type { State } from "../lib/history";
const Chart = dynamic(() => import("./chart"), { ssr: false });
const MapView = dynamic(() => import("./map"), { ssr: false });
const yen = (v?: number) =>
  v == null ? "情報なし" : v.toLocaleString() + "円";
function Detail({ p }: { p: Property }) {
  const [info, show] = useState<Record<string, string>>({});
  const [loading, set] = useState(false);
  async function run() {
    set(true);
    try {
      const data = await cache.fetchQuery({
        queryKey: ["detail", p.url],
        staleTime: 60000,
        queryFn: async () => {
          const res = await fetch("/api/detail", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ source: p.source, url: p.url }),
            signal: AbortSignal.timeout(24000),
          });
          const body = await res.json();
          if (!res.ok) throw Error(body.message);
          return body;
        },
      });
      show({
        ...data.details,
        取得時刻: new Date(data.at).toLocaleString("ja-JP"),
      });
    } catch (e) {
      show({ 取得失敗: e instanceof Error ? e.message : "通信エラー" });
    } finally {
      set(false);
    }
  }
  return (
    <>
      <button type="button" onClick={run} disabled={loading}>
        {loading ? "詳細を取得中…" : "入居日・費用・設備を詳細ページから取得"}
      </button>
      <Warning
        text={Object.entries(info)
          .map(([k, v]) => k + " " + v)
          .join(" ／ ")}
      />
      {Object.entries(info).map(([k, v]) => (
        <p key={k}>
          <b>{k}</b>　{v}
        </p>
      ))}
    </>
  );
}
export function Actions({ p }: { p: Property }) {
  const { data: b, selected } = useBook();
  const [expanded, expand] = useState(false);
  const m = b.flags[p.url] ?? {},
    chosen = selected.some((x) => x.url === p.url),
    s = score(p, b),
    c = costs(p, b.costs);
  const points = b.trends[p.url] ?? [];
  const down = points
    .slice(1)
    .map((v, i) => Math.max(0, (points[i].rent ?? 0) - (v.rent ?? Infinity)))
    .filter(Boolean);
  return (
    <div className="tools">
      <div className="flex flex-wrap items-center gap-2">
        <button
          aria-pressed={!!m.favorite}
          onClick={() => mark(p, { favorite: !m.favorite })}
        >
          {m.favorite ? "★ お気に入り" : "☆ お気に入り"}
        </button>
        <button
          disabled={!chosen && selected.length >= 5}
          aria-pressed={chosen}
          onClick={() =>
            useBook.setState({
              selected: chosen
                ? selected.filter((x) => x.url !== p.url)
                : [...selected, p],
            })
          }
        >
          {chosen ? "比較から外す" : "＋ 比較"}
        </button>
        <select
          aria-label="検討状況"
          value={m.status ?? stages[0]}
          onChange={(e) =>
            mark(p, { status: e.target.value as (typeof stages)[number] })
          }
        >
          {stages.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <strong>{s.points ?? "—"} / 100点</strong>
      </div>
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>メモ・費用・賃料履歴</summary>
        <label>
          メモ
          <textarea
            maxLength={2000}
            value={m.memo ?? ""}
            onChange={(e) => mark(p, { memo: e.target.value })}
          />
        </label>
        <label>
          勤務先までの所要時間（分・手入力）
          <input
            type="number"
            min={0}
            value={m.commute ?? ""}
            onChange={(e) =>
              mark(p, {
                commute: e.target.value
                  ? Math.max(0, +e.target.value)
                  : undefined,
              })
            }
          />
        </label>
        <p>未確認・加点保留　{s.unknown.join("、") || "なし"}</p>
        {c ? (
          <>
            {p.fee == null && (
              <small>
                管理費未記載のため、概算では仮定額 {yen(b.costs.管理費)} を使用
              </small>
            )}
            <h4>
              概算　月額 {yen(c.monthly)} ・ 初期費用 {yen(c.initial)}
            </h4>
            <p>
              {Object.entries(c.detail)
                .map(([k, v]) => k + " " + yen(v))
                .join(" ／ ")}
            </p>
            <p>
              1年 {yen(c.year)} ・ 2年 {yen(c.two)}
            </p>
            <small>
              管理費・敷金・礼金は判読できる掲載額を優先。他は費用設定で仮計算。初期費用は前家賃を除き、2年総額は更新料を含みます。
            </small>
          </>
        ) : (
          <p>賃料がないため計算できません。</p>
        )}
        {points.length > 0 && (
          <>
            <p>
              初回 {new Date(points[0].at).toLocaleDateString("ja-JP")} ／ 最終{" "}
              {new Date(points.at(-1)!.at).toLocaleString("ja-JP")} ／ 経過{" "}
              {Math.floor((Date.now() - Date.parse(points[0].at)) / 86400000)}{" "}
              日
            </p>
            <p>
              値下げ {down.length} 回・累計{" "}
              {yen(down.reduce((a, v) => a + v, 0))}
            </p>
            {expanded && <Chart points={points} />}
          </>
        )}
        <Detail p={p} />
      </details>
    </div>
  );
}
export function Settings() {
  const b = useBook((s) => s.data);
  return (
    <details className="panel tools mb-4">
      <summary>採点・費用設定</summary>
      <small>
        配点合計を100点に換算。未確認は加点しません。通勤は物件ごとに手入力します。
      </small>
      {(["weights", "targets", "costs"] as const).map((group, i) => (
        <section key={group}>
          <h4>
            {
              [
                "配点",
                "条件（円・分・㎡・年）",
                "仮定額（敷金・礼金・仲介料は家賃の月数、保証料は月額の倍率、その他は円）",
              ][i]
            }
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(b[group]).map(([k, v]) => (
              <label key={k}>
                {k}
                <input
                  type="number"
                  min="0"
                  max="9999999"
                  step="any"
                  defaultValue={v}
                  onChange={(e) => {
                    if (e.target.validity.valid)
                      update({
                        [group]: { ...b[group], [k]: +e.target.value },
                      });
                  }}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
    </details>
  );
}
export function Compare() {
  const { selected, data: b } = useBook();
  if (!selected.length) return null;
  const metrics = [
    ["賃料", (p: Property) => p.rent],
    ["管理費", (p: Property) => p.fee],
    ["面積", (p: Property) => p.size, true],
    ["徒歩", (p: Property) => p.walk],
    ["築年数", (p: Property) => p.age],
    ["点数", (p: Property) => score(p, b).points, true],
    ["初期費用", (p: Property) => costs(p, b.costs)?.initial],
    ["1年総額", (p: Property) => costs(p, b.costs)?.year],
    ["2年総額", (p: Property) => costs(p, b.costs)?.two],
  ] as const;
  return (
    <div className="panel tools mt-4">
      <div className="row">
        <h3>比較 {selected.length} / 5</h3>
        <button onClick={() => useBook.setState({ selected: [] })}>解除</button>
      </div>
      <div className="overflow-auto">
        <table>
          <thead>
            <tr>
              <th>項目</th>
              {selected.map((p) => (
                <th key={p.url}>
                  <a href={p.url} target="_blank" rel="noreferrer">
                    {p.name || p.source}
                  </a>
                  <button
                    onClick={() =>
                      useBook.setState({
                        selected: selected.filter((v) => v.url !== p.url),
                      })
                    }
                  >
                    外す
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map(([label, get, high]) => {
              const vals = selected.map(get),
                known = vals.filter((v) => v != null) as number[];
              return (
                <tr key={label}>
                  <th>{label}</th>
                  {vals.map((v, i) => (
                    <td
                      key={i}
                      className={
                        v === (high ? Math.max : Math.min)(...known)
                          ? "best"
                          : ""
                      }
                    >
                      {v?.toLocaleString() ?? "—"}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <small>金額は円、面積は㎡、徒歩は分。費用は概算。</small>
    </div>
  );
}
export function Board({
  state,
  filter,
  render,
}: {
  state: State;
  filter: Source | "";
  render: (p: Property, label: string) => React.ReactNode;
}) {
  const b = useBook((s) => s.data);
  const [tab, set] = useState("サイト別"),
    [sort, order] = useState("新着順"),
    [limit, more] = useState(12),
    [map, toggle] = useState(false);
  const { last, previous } = state;
  const list = last
    ? changes(last, previous, b)
    : new Map<string, { p: Property; tag: string; label: string }>();
  const tracked = ["お気に入り", "管理中", "非表示"].includes(tab);
  const all = tracked
    ? Object.values(b.tracked)
    : [...list.values()].map((c) => c.p);
  const rows = all.filter((p) => {
    const m = b.flags[p.url],
      tag = list.get(p.url)?.tag;
    if (filter && filter !== p.source) return false;
    if (tab === "非表示") return m?.status === "非表示";
    if (m?.status === "非表示") return false;
    if (tab === "お気に入り") return m?.favorite;
    if (tab === "管理中") return true;
    return tab === "全物件" || tab === "建物別"
      ? tag !== "前回のみ"
      : tag === tab;
  });
  function metric(p: Property) {
    const v =
      sort === "家賃"
        ? p.rent
        : sort === "面積"
          ? p.size
          : sort === "築年数"
            ? p.age
            : sort === "徒歩"
              ? p.walk
              : sort === "点数"
                ? score(p, b).points
                : Date.parse(b.trends[p.url]?.[0]?.at ?? p.at);
    return v == null
      ? Infinity
      : ["面積", "点数", "新着順"].includes(sort)
        ? -v
        : v;
  }
  const groups = (tab === "建物別" ? buildings : merge)(
    rows.sort((a, b) => metric(a) - metric(b)),
  );
  return (
    <div className="tools mt-4">
      <div className="flex flex-wrap gap-2">
        {[
          "サイト別",
          "全物件",
          "建物別",
          "新着",
          "値下げ",
          "値上げ",
          "お気に入り",
          "管理中",
          "前回のみ",
          "再掲載候補",
          "非表示",
        ].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              set(t);
              more(12);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab !== "サイト別" && (
        <>
          <div className="row mt-3">
            <b>{groups.length} 組</b>
            <select
              aria-label="並び順"
              value={sort}
              onChange={(e) => order(e.target.value)}
            >
              {["新着順", "家賃", "面積", "徒歩", "築年数", "点数"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <button onClick={() => toggle(!map)}>
              {map ? "地図を閉じる" : "地図"}
            </button>
          </div>
          {map && <MapView rows={groups.slice(0, 10).map((g) => g[0])} />}
          {!groups.length && <p>該当する物件はありません。</p>}
          {groups.slice(0, limit).map(([p, ...others]) => (
            <div key={p.url} className="panel my-3">
              {render(p, list.get(p.url)?.label ?? "保存時の情報")}
              {others.length > 0 && (
                <details>
                  <summary>
                    {tab === "建物別" ? "同じ建物の別掲載" : "同じ物件の候補"}{" "}
                    {others.length} 件
                  </summary>
                  {others.map((o) => render(o, list.get(o.url)?.label ?? ""))}
                </details>
              )}
            </div>
          ))}
          {groups.length > limit && (
            <button onClick={() => more(limit + 12)}>さらに表示</button>
          )}
        </>
      )}
      <style>{tab !== "サイト別" ? ".site{display:none}" : ""}</style>
    </div>
  );
}
export function Presets({
  read,
  apply,
  run,
  busy,
}: {
  read: () => Query | undefined;
  apply: (q: Query) => void;
  run: (queries: Query[]) => void;
  busy: boolean;
}) {
  const b = useBook((s) => s.data);
  const [name, set] = useState("");
  return (
    <details className="tools panel mb-4">
      <summary>保存検索・履歴・定期検索</summary>
      <fieldset disabled={busy}>
        <div className="row">
          <input
            placeholder="条件名"
            aria-label="条件名"
            maxLength={40}
            value={name}
            onChange={(e) => set(e.target.value)}
          />
          <button
            disabled={!name.trim()}
            onClick={() => {
              const q = read();
              if (q) {
                update({
                  presets: [
                    ...b.presets.filter((p) => p.name !== name.trim()),
                    { name: name.trim(), q },
                  ],
                });
                set("");
              }
            }}
          >
            条件を保存
          </button>
        </div>
        {b.presets.map((v) => (
          <div className="row mt-2" key={v.name}>
            <b>{v.name}</b>
            <button onClick={() => apply(v.q)}>復元</button>
            <button onClick={() => run([v.q])}>検索</button>
            <button
              onClick={() =>
                update({ presets: b.presets.filter((x) => x !== v) })
              }
            >
              削除
            </button>
          </div>
        ))}
        {b.presets.length > 0 && (
          <div className="flex gap-3 flex-wrap mt-3">
            <button onClick={() => run(b.presets.map((v) => v.q))}>
              まとめて検索
            </button>
            <button
              onClick={() => {
                const a = document.createElement("a");
                a.download = "watch.json";
                a.href = URL.createObjectURL(
                  new Blob([
                    JSON.stringify(
                      b.presets.filter((p) => !p.q.localOnly),
                      null,
                      2,
                    ),
                  ]),
                );
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              定期検索用に書き出す
            </button>
          </div>
        )}
        <p>
          定期検索とLINE・メール通知には、書き出した条件と別途常駐プロセスの設定が必要です。
        </p>
      </fieldset>
      <h4>検索履歴（最新20回）</h4>
      {b.archive.map((h) => (
        <div key={h.data.searchedAt} className="row mt-2">
          <small>
            {new Date(h.data.searchedAt).toLocaleString("ja-JP")} {h.q.city}{" "}
            {h.rows.length}件
          </small>
          <button disabled={busy} onClick={() => apply(h.q)}>
            条件復元
          </button>
          <button
            disabled={busy}
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("open-search", { detail: h.data.searchedAt }),
              )
            }
          >
            結果
          </button>
        </div>
      ))}
    </details>
  );
}
