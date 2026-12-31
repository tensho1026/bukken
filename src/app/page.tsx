"use client";
import { Extras, Assessment, Travel } from "./insights";
import { createContext, useContext } from "react";
import { useState, useRef, useEffect } from "react";
import {
  House,
  Plus,
  ShieldCheck,
  Search,
  RotateCcw,
  SlidersHorizontal,
  ExternalLink,
  ChevronDown,
  Trash2,
  X,
  MapPin,
  TrainFront,
  Bookmark,
  LoaderCircle,
  Clock3,
  Info,
  Building2,
} from "lucide-react";
import {
  property,
  query,
  sites,
  source,
  response,
  type Query,
  type Property,
  type Source,
  type Result,
} from "../lib/sources/types";
import { saved, matches, compare, type State } from "../lib/history";
import Skyline from "./skyline";
import { supportedCities } from "../lib/sources/routes";
import { Actions, Compare, Settings, Presets, Board } from "./dashboard";
import {
  useBook,
  persist,
  restore as readState,
  erase,
  execute,
} from "../lib/store";
import { key } from "../lib/history";

const layouts = [
  "1R",
  "1K",
  "1DK",
  "1LDK",
  "2K",
  "2DK",
  "2LDK",
  "3K",
  "3DK",
  "3LDK",
  "4LDK",
];
const kinds = ["マンション", "アパート", "一戸建て", "テラスハウス", "その他"];
const features = [
  "バス・トイレ別",
  "独立洗面台",
  "室内洗濯機置場",
  "2階以上",
  "オートロック",
  "宅配ボックス",
  "エアコン",
  "ペット可",
  "楽器相談可",
  "駐輪場",
  "南向き",
  "ネット無料",
];
const scope = createContext<State>({ items: [] });
const labels = {
  exclude: "除外",
  move: "入居",
  commute: "通勤",
  localOnly: "登録物件のみ",
  pages: "最大ページ数",
  areas: "エリア",
  city: "市区町村",
  stations: "駅・沿線",
  min: "家賃下限",
  max: "家賃上限",
  fees: "管理費込み",
  layouts: "間取り",
  size: "専有面積",
  walk: "駅徒歩",
  age: "築年数",
  kind: "建物種別",
  features: "設備",
};
const statuses = {
  manual: "手動対応",
  supported: "取得成功",
  unavailable: "未対応",
  error: "取得エラー",
};
const time = (t: string) =>
  new Date(t).toLocaleString("ja-JP", { hour12: false });
function fields(q: Query) {
  return (Object.keys(labels) as (keyof Query)[]).filter((k) =>
    k === "localOnly" || k === "pages"
      ? false
      : k === "fees"
        ? q.min != null || q.max != null
        : Array.isArray(q[k])
          ? q[k].length
          : q[k] != null,
  );
}
function summary(q: Query) {
  return (
    fields(q)
      .map((k) => {
        const v = q[k];
        if (k === "commute" && q.commute)
          return q.commute.to + "まで" + q.commute.minutes + "分以内";
        if (k === "fees") return v ? "管理費込み" : "管理費別";
        return (
          labels[k] +
          " " +
          (Array.isArray(v)
            ? v.join("・")
            : typeof v === "number"
              ? v.toLocaleString() +
                (k === "size"
                  ? "㎡以上"
                  : k === "age"
                    ? "年以内"
                    : k === "walk"
                      ? "分以内"
                      : "円")
              : v)
        );
      })
      .join("　") || "指定なし"
  );
}
function fieldData(form: HTMLFormElement) {
  const d = new FormData(form);
  const str = (k: string) => d.get(k)?.toString().trim() || undefined;
  const number = (k: string) => (str(k) ? Number(str(k)) : undefined);
  const multi = (k: string) =>
    str(k)
      ?.split(/[,、，\n]/)
      .map((v) => v.trim())
      .filter(Boolean) ?? [];
  const all = (k: string) => d.getAll(k).map(String);
  const common = {
    walk: number("walk"),
    age: number("age"),
    size: number("size"),
    kind: str("kind"),
    features: all("features"),
  };
  return { str, number, multi, all, common };
}
function choices(name: string, options: string[], defaults: string[] = []) {
  return (
    <div className="chips">
      {options.map((v) => (
        <label key={v}>
          <input
            type="checkbox"
            name={name}
            value={v}
            defaultChecked={defaults.includes(v)}
          />
          {v}
        </label>
      ))}
    </div>
  );
}
function Shared({ item, q }: { item?: Property; q?: Query }) {
  const data = item ?? q;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {(["size", "walk", "age"] as const).map((k, i) => (
          <label key={k}>
            {["面積", "駅徒歩", "築年数"][i]}
            <small> ({["㎡", "分", "年"][i]})</small>
            <input
              name={k}
              type="number"
              min={i ? 0 : 0.01}
              step={i ? 1 : 0.01}
              defaultValue={data?.[k]}
              placeholder={q ? (i ? "上限" : "下限") : "—"}
            />
          </label>
        ))}
      </div>
      <label>
        建物種別
        <select name="kind" defaultValue={data?.kind}>
          <option value="">{q ? "指定なし" : "情報なし"}</option>
          {kinds.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>{q ? "必須設備・こだわり条件" : "設備・特徴"}</legend>
        {choices("features", features, data?.features)}
      </fieldset>
    </>
  );
}
function Results({
  cards,
  manual,
}: {
  cards: { p: Property; label: string }[];
  manual: boolean;
}) {
  const [limit, more] = useState(10);
  return (
    <>
      {cards.slice(0, limit).map(({ p, label }) => (
        <Card key={p.url} p={p} label={label} manual={manual} />
      ))}
      {limit < cards.length && (
        <button className="mt-4" onClick={() => more(limit + 10)}>
          さらに表示（残り{cards.length - limit}件）
        </button>
      )}
    </>
  );
}
function Card({
  p,
  label,
  manual,
}: {
  p: Property;
  label: string;
  manual: boolean;
}) {
  const now = useContext(scope).last;
  const info = [
    ["入居", p.move],
    ["構造", p.structure],
    ["管理費・共益費", p.fee, "円"],
    ["敷金", p.deposit],
    ["礼金", p.gift],
    ["住所", p.address],
    ["最寄駅", p.station],
    ["駅徒歩", p.walk, "分"],
    ["所在階", p.floor, "階"],
    ["部屋番号", p.roomNo],
    ["間取り", p.layout],
    ["専有面積", p.size, "㎡"],
    ["築年数", p.age, "年"],
    ["建物種別", p.kind],
    ["設備・特徴", p.features.join("・") || undefined],
  ];
  return (
    <article>
      {p.photos?.length ? (
        <details className="tools">
          <summary>掲載画像を表示（掲載元へ接続）</summary>
          <div className="flex gap-2 flex-wrap">
            {p.photos.map((url, i) => (
              <figure className="w-[46%]" key={url}>
                <figcaption>{p.photoTypes?.[i] ?? "掲載写真"}</figcaption>
                <img
                  key={url}
                  loading="lazy"
                  className="w-full object-contain max-h-44"
                  src={url}
                  alt="掲載元の写真・図面"
                  referrerPolicy="no-referrer"
                  onError={(e) =>
                    (e.currentTarget.alt = "画像を取得できません")
                  }
                />
              </figure>
            ))}
          </div>
        </details>
      ) : null}
      {label && <strong className="accent">{label}</strong>}
      <h4>
        {p.name || "物件名：情報なし"}　
        {p.rent != null ? p.rent.toLocaleString() + "円" : "賃料：情報なし"}
      </h4>
      <dl className="grid sm:grid-cols-2 gap-2">
        {info.map(([name, val, unit]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {val == null ? "情報なし" : val.toLocaleString() + (unit || "")}
            </dd>
          </div>
        ))}
      </dl>
      <b>
        {p.source}　{manual ? "手動記録" : "取得"} {time(p.at)}
      </b>
      <a href={p.url} target="_blank" rel="noreferrer">
        元サイトで物件を見る ↗　{p.url}
      </a>
      {p.fee == null ? (
        <strong className="accent">管理費不明・総額要確認</strong>
      ) : (
        p.rent != null && (
          <strong>管理費込み月額 {(p.rent + p.fee).toLocaleString()}円</strong>
        )
      )}
      {now && <Assessment p={p} rows={now.rows} q={now.q} />}
      <Actions p={p} />
    </article>
  );
}
function Editor({
  state,
  initial,
  done,
  close,
}: {
  state: State;
  initial?: Property;
  done: (items: Property[]) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onCancel={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const { str, number, common } = fieldData(e.currentTarget);
          try {
            const u = new URL(str("url") || "");
            u.search = "";
            u.hash = "";
            const parsed = property.safeParse({
              ...common,
              url: u.href,
              source: source.options.find(
                (s) => new URL(sites[s]).origin === u.origin,
              ),
              name: str("name"),
              floor: number("floor"),
              structure: str("structure"),
              move: str("move"),
              rent: number("rent"),
              fee: number("fee"),
              deposit: str("deposit"),
              gift: str("gift"),
              address: str("address"),
              station: str("station"),
              layout: str("layout"),
              at: new Date().toISOString(),
            });
            if (!parsed.success) throw Error();
            const rest = state.items.filter((p) => p.url !== initial?.url);
            if (rest.some((p) => p.url === parsed.data.url))
              return setError("登録済みです。物件一覧から編集してください。");
            done([parsed.data, ...rest]);
          } catch {
            setError(
              "4サイトの物件詳細URL（https）と入力値を確認してください。",
            );
          }
        }}
      >
        <div className="row">
          <h2>物件を{initial ? "編集" : "登録"}</h2>
          <button type="button" onClick={close} aria-label="閉じる">
            <X />
          </button>
        </div>
        <p>
          掲載元で確認した項目だけ入力してください。URL の ? 以降と #
          以降は保存しません。自動取得は行いません。
        </p>
        <label>
          物件ページのURL（必須）
          <input
            name="url"
            type="url"
            required
            defaultValue={initial?.url}
            placeholder="https://suumo.jp/chintai/…"
          />
        </label>
        <label>
          物件名
          <input name="name" defaultValue={initial?.name} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {(["rent", "fee", "deposit", "gift"] as const).map((k, i) => (
            <label key={k}>
              {
                [
                  "賃料（円）",
                  "管理費・共益費（円）",
                  "敷金（単位込み）",
                  "礼金（単位込み）",
                ][i]
              }
              <input
                type={i < 2 ? "number" : "text"}
                min="0"
                name={k}
                defaultValue={initial?.[k]}
              />
            </label>
          ))}
        </div>
        <label>
          住所
          <input name="address" defaultValue={initial?.address} />
        </label>
        <label>
          最寄駅・沿線
          <input name="station" defaultValue={initial?.station} />
        </label>
        <label>
          間取り
          <select name="layout" defaultValue={initial?.layout}>
            <option value="">情報なし</option>
            {layouts.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          所在階
          <input type="number" name="floor" defaultValue={initial?.floor} />
        </label>
        <label>
          構造
          <input name="structure" defaultValue={initial?.structure} />
        </label>
        <label>
          入居時期
          <input
            name="move"
            placeholder="即入居可、2027年3月など"
            defaultValue={initial?.move}
          />
        </label>
        <Shared item={initial} />
        {error && <p role="alert">{error}</p>}
        <button className="primary">保存する</button>
        {initial && (
          <button
            type="button"
            onClick={() =>
              confirm("登録から削除しますか？") &&
              done(state.items.filter((p) => p.url !== initial.url))
            }
          >
            登録を削除
          </button>
        )}
      </form>
    </dialog>
  );
}
const empty = query.parse({});
const idle: Result[] = source.options.map((source) => ({
  source,
  status: "manual",
  message: [
    "新着お知らせメールで希望条件に合う物件を確認できます。",
    "公式サイトで検索条件を保存し、新着通知を設定できます。",
    "公式サイトで確認した物件をURLから登録できます。",
    "CHINTAI",
  ][sourceIndex(source)],
  properties: [],
  applied: [],
}));
function sourceIndex(s: Source) {
  return source.options.indexOf(s);
}
export default function Page() {
  const [state, set] = useState<State>({ items: [] });
  const [ready, readySet] = useState(false);
  const [warning, warn] = useState("");
  const [err, error] = useState("");
  const [filter, select] = useState<Source | "">("");
  const [editor, edit] = useState<Property | null>();
  const [busy, loading] = useState(false);
  const [version, reset] = useState(0);
  const [defaults, restore] = useState(empty);
  const lock = useRef(false);
  const cancel = useRef<AbortController | null>(null);
  const [live, preview] = useState<Result[]>([]);
  const [goal, setGoal] = useState({ pages: 1, count: 4 });
  const form = useRef<HTMLFormElement>(null);
  const { items, last, previous } = state;
  const book = useBook((s) => s.data),
    fault = useBook((s) => s.fault);
  const [progress, report] = useState("");
  useEffect(() => {
    let mounted = true;
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .catch(() => warn("オフライン機能を利用できません。"));
    readState()
      .then((data) => {
        if (data && mounted) {
          set(data);
          restore(data.last?.q ?? empty);
        }
      })
      .catch(() => {
        if (mounted)
          warn(
            "保存データを読み込めません。破損または保存制限のため比較できません。",
          );
      })
      .finally(() => {
        if (mounted) readySet(true);
      });
    function open(e: Event) {
      const b = useBook.getState().data;
      const last = b.archive.find(
        (x) => x.data.searchedAt === (e as CustomEvent).detail,
      );
      if (!last || lock.current) return;
      set((state) => ({
        ...state,
        last,
        previous: b.archive.find(
          (x) =>
            x.data.searchedAt < last.data.searchedAt &&
            key(x.q) === key(last.q),
        ),
      }));
      restore(last.q);
      reset((v) => v + 1);
      select("");
    }
    window.addEventListener("open-search", open);
    return () => {
      mounted = false;
      window.removeEventListener("open-search", open);
    };
  }, []);
  function save(next: State) {
    set(next);
    persist(next);
    warn("");
  }
  async function clear() {
    if (!confirm("登録物件・設定・検索履歴をこのブラウザから削除しますか？"))
      return;
    try {
      await erase();
      localStorage.removeItem("room");
      localStorage.removeItem("budget");
      window.dispatchEvent(new Event("clear-book"));
      warn("");
    } catch {
      warn("ブラウザから削除できませんでした。");
    }
    set({ items: [] });
    restore(empty);
    reset((v) => v + 1);
    error("");
    select("");
    report("");
  }
  function input(): Query | undefined {
    if (!form.current) return;
    const { multi, number, str, all, common } = fieldData(form.current);
    const parsed = query.safeParse({
      ...common,
      localOnly: !!str("localOnly"),
      pages: number("pages"),
      move: str("immediate") ? "即入居" : str("move"),
      exclude: all("exclude").length ? all("exclude") : undefined,
      commute: str("useRoute")
        ? {
            to: str("to"),
            endWalk: number("endWalk"),
            minutes: number("minutes"),
            transfers: number("transfers"),
            pass: number("pass"),
            routes: str("routes")
              ?.split(/\n/)
              .filter((line) => line.trim())
              .map((line) => {
                const [from, time, transfers, pass, ...extra] = line
                  .split(/[,、，]/)
                  .map((v) => v.trim());
                return {
                  from,
                  minutes: time && !extra.length ? Number(time) : NaN,
                  transfers: transfers ? Number(transfers) : NaN,
                  pass: pass ? Number(pass) : undefined,
                };
              }),
          }
        : undefined,
      areas: multi("areas"),
      city: str("city"),
      stations: multi("stations"),
      layouts: all("layouts"),
      min: number("min"),
      max: number("max"),
      fees: !!str("fees"),
    });
    if (!parsed.success) {
      error("入力値、家賃の上下限、通勤経路の入力形式を確認してください。");
      return;
    }
    error("");
    return parsed.data;
  }
  async function run(batch?: Query[], retry?: Source, force = false) {
    if (lock.current) return;
    const qs = batch ?? [input()];
    if (!qs.length || !qs[0]) return;
    const controller = new AbortController();
    cancel.current = controller;
    lock.current = true;
    loading(true);
    error("");
    let current = state,
      failed = 0;
    try {
      for (const [i, q] of qs.entries()) {
        if (controller.signal.aborted) break;
        if (!q) continue;
        preview([]);
        setGoal({ pages: q.pages, count: retry ? 1 : 4 });
        if (i && !q.localOnly) {
          report("次の検索まで待機中…");
          await new Promise((r) => setTimeout(r, 5200));
        }
        report("検索中 " + (i + 1) + " / " + qs.length);
        if (batch) {
          restore(q);
          reset((v) => v + 1);
        }
        try {
          current = await execute(
            q,
            current,
            retry,
            force,
            preview,
            controller.signal,
          );
          save(current);
        } catch {
          failed++;
        }
      }
      if (controller.signal.aborted) {
        report("中止しました。未完了の検索は保存していません。");
        return;
      }
      if (failed)
        error(failed + "件の検索に失敗しました。前の結果は保持されています。");
      report(qs.length > 1 ? "検索完了。各結果は検索履歴から開けます。" : "");
      if (window.innerWidth < 900)
        document.getElementById("results")?.scrollIntoView();
    } finally {
      preview([]);
      lock.current = false;
      loading(false);
    }
  }
  const visible =
    last?.data.results.filter((r) => !filter || r.source === filter) ?? [];
  const shown = last?.rows.filter((p) => !filter || p.source === filter) ?? [];
  const unknown = shown.filter((p) => p.fee == null || p.rent == null).length;
  const pending =
    items.some(
      (p) =>
        last?.q.localOnly &&
        !last?.rows.some((row) => row.url === p.url && row.at === p.at) &&
        last &&
        matches(p, last.q),
    ) ||
    last?.rows.some(
      (p) =>
        last.data.results.some(
          (r) => r.source === p.source && r.status === "manual",
        ) && !items.some((v) => v.url === p.url && v.at === p.at),
    );
  return (
    <>
      <header>
        <div className="wrap row">
          <div className="brand">
            <span>
              <House size={23} />
            </span>
            すまい帳
          </div>
          <div className="flex items-center gap-6">
            <small className="hidden sm:flex items-center gap-2">
              <ShieldCheck size={16} />
              このブラウザにのみ保存
            </small>
            <button
              disabled={busy || !ready}
              className="primary"
              onClick={() => edit(null)}
            >
              <Plus size={17} />
              物件を登録
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="hero">
          <div>
            <h1>賃貸物件を探す</h1>
            <p>
              4サイトの公開一覧をまとめて検索し、前回からの変化を確認できます。
            </p>
          </div>
          <Skyline />
        </div>
        {fault && <p role="alert">{fault}</p>}{" "}
        {warning && <p role="alert">{warning}</p>}
        <div className="grid gap-7 min-[900px]:grid-cols-[345px_minmax(0,1fr)] items-start">
          <form
            ref={form}
            key={version + "-" + ready}
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            <fieldset disabled={busy || !ready} className="stack">
              <div className="row">
                <h2>
                  <SlidersHorizontal />
                  検索条件
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    restore(empty);
                    reset((v) => v + 1);
                    error("");
                  }}
                >
                  <RotateCcw size={14} />
                  リセット
                </button>
              </div>
              <label className="flex gap-2 items-center">
                <input
                  type="checkbox"
                  name="localOnly"
                  defaultChecked={defaults.localOnly}
                />
                登録物件だけを検索
              </label>
              <label>
                サイトごとの最大取得ページ数
                <select name="pages" defaultValue={defaults.pages}>
                  <option value={10000}>
                    全ページ（次ページがなくなるまで）
                  </option>
                  {[1, 2, 3, 5, 10, 20].map((n) => (
                    <option key={n} value={n}>
                      {n}ページ
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  <MapPin />
                  エリア
                </span>
                <input
                  name="areas"
                  defaultValue={defaults.areas.join("、")}
                  placeholder="例：馬込、西馬込"
                />
                <small>複数指定は「、」で区切ってください</small>
              </label>
              <label>
                市区町村
                <input
                  list="cities"
                  name="city"
                  defaultValue={defaults.city}
                  placeholder="例：大田区"
                />
                <datalist id="cities">
                  {supportedCities.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <small>東京23区など、候補から選択</small>
              </label>
              <label>
                <span>
                  <TrainFront />
                  駅・沿線 <small>任意</small>
                </span>
                <input
                  name="stations"
                  defaultValue={defaults.stations.join("、")}
                  placeholder="例：馬込駅、都営浅草線"
                />
              </label>
              <fieldset className="divider">
                <legend>家賃（円）</legend>
                <div className="flex items-center gap-2">
                  <input
                    name="min"
                    type="number"
                    min="0"
                    placeholder="下限なし"
                    aria-label="家賃下限"
                    defaultValue={defaults.min}
                  />
                  〜
                  <input
                    name="max"
                    type="number"
                    min="0"
                    placeholder="上限なし"
                    aria-label="家賃上限"
                    defaultValue={defaults.max}
                  />
                </div>
                <label className="flex gap-2 mt-3 items-center">
                  <input
                    type="checkbox"
                    name="fees"
                    defaultChecked={defaults.fees}
                  />
                  管理費・共益費を含める
                </label>
              </fieldset>
              <fieldset>
                <legend>
                  間取り <small>複数選択可</small>
                </legend>
                {choices("layouts", layouts, defaults.layouts)}
              </fieldset>
              <fieldset>
                <legend>除外（記載がある場合）</legend>
                {choices(
                  "exclude",
                  ["木造", "1階", "ユニットバス", "定期借家", "楽器不可"],
                  defaults.exclude,
                )}
              </fieldset>
              <label>
                入居希望月
                <input
                  type="month"
                  name="move"
                  defaultValue={defaults.move === "即入居" ? "" : defaults.move}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  name="immediate"
                  defaultChecked={defaults.move === "即入居"}
                />{" "}
                即入居のみ（月指定より優先）
              </label>
              <Travel q={defaults} />
              <Shared q={defaults} />
            </fieldset>
            <div className="submit">
              {err && <p role="alert">{err}</p>}
              <button disabled={busy || !ready} className="primary w-full">
                {busy ? <LoaderCircle className="animate-spin" /> : <Search />}
                {busy ? "検索中…" : "検索する"}
              </button>
            </div>
          </form>
          <section id="results" aria-live="polite" className="min-w-0">
            <Presets
              read={input}
              busy={busy || !ready}
              run={run}
              apply={(q) => {
                restore(q);
                reset((v) => v + 1);
              }}
            />
            <Settings />
            <Extras rows={last?.rows ?? []} />
            <Compare />
            {progress && <p role="status">{progress}</p>}
            {busy && (
              <section className="panel tools">
                <button onClick={() => cancel.current?.abort()}>
                  検索を中止
                </button>
                <progress
                  className="w-full"
                  max={goal.count}
                  value={live.reduce(
                    (n, x) =>
                      n +
                      (!x.nextPage || x.nextPage > goal.pages
                        ? 1
                        : (x.pagesRead ?? 0) / goal.pages),
                    0,
                  )}
                />
                {live.map((r) => (
                  <details key={r.source}>
                    <summary>
                      {r.source}　{r.pagesRead ?? 0}ページ取得 ／{" "}
                      {r.properties.length}件
                    </summary>
                    <p>{r.message}</p>
                    {r.properties.slice(0, 10).map((p) => (
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        key={p.url}
                      >
                        {p.name || p.station}　{p.rent}円
                      </a>
                    ))}
                  </details>
                ))}
              </section>
            )}
            <div className="row">
              <h2>
                検索結果{" "}
                <em>
                  {last
                    ? !visible.some(
                        (r) =>
                          r.status === "supported" || r.status === "manual",
                      )
                      ? "未取得"
                      : last.rows.filter((p) => !filter || p.source === filter)
                          .length + " 件"
                    : "検索前"}
                </em>
              </h2>
              <small className="flex items-center gap-1">
                <Clock3 size={15} />
                {last ? "完了 " + time(last.data.completedAt) : "未検索"}
              </small>
            </div>
            {last && (
              <p className="mt-3">
                開始 {time(last.data.searchedAt)}
                <br />
                検索条件　{summary(last.q)}
                {!last.q.localOnly &&
                  (last.q.pages === 10000
                    ? " ／ 全ページ"
                    : " ／ 最大" + last.q.pages + "ページ") +
                    "（同条件は15秒キャッシュ）"}
              </p>
            )}
            {visible.some((r) => r.partial || r.skipped) && (
              <p className="accent" role="status">
                取得できなかったページまたは解析できない掲載があります。件数は確認できた候補のみです。
              </p>
            )}
            {last?.q.fees && shown.length > 0 && (
              <div className="notice mt-3">
                <div>
                  合計額確認済み {shown.length - unknown}件 ／ 総額要確認{" "}
                  {unknown}件
                  <p>
                    管理費・共益費が未記載の場合は、家賃だけで上限を超えない限り候補に残します。総額が範囲外の可能性があります。
                  </p>
                </div>
              </div>
            )}
            {pending && (
              <p className="accent">
                登録内容が変わりました。再検索すると反映されます。
              </p>
            )}
            <div className="tabs">
              {(["", ...source.options] as const).map((s) => (
                <button
                  key={s}
                  aria-pressed={filter === s}
                  onClick={() => select(s)}
                >
                  {s || "すべて"}
                </button>
              ))}
            </div>
            <div className="notice">
              <Info size={18} />
              <div>
                <b>
                  {last?.q.localOnly
                    ? "登録物件を検索しました"
                    : "公開一覧から検索します"}
                </b>
                <p>
                  {last?.q.localOnly
                    ? "外部サイトへのアクセスはありません。"
                    : last
                      ? "サイト名を押すと物件一覧が開きます。管理費不明の物件も候補に含めます。"
                      : "市区町村を指定してください。各一覧を取得後、条件で絞り込みます。認証が必要なサイトは停止します。"}
                </p>
              </div>
            </div>
            {last && !last.q.localOnly && (
              <button
                disabled={busy}
                className="mt-2"
                onClick={() => run([last.q], undefined, true)}
              >
                キャッシュを使わず再取得
              </button>
            )}
            <scope.Provider value={state}>
              <Board
                state={state}
                filter={filter}
                render={(p, label) => (
                  <Card
                    key={p.url}
                    p={p}
                    label={label}
                    manual={!!last?.q.localOnly}
                  />
                )}
              />
              {(last?.data.results ?? idle)
                .filter((r) => !filter || filter === r.source)
                .map((r) => {
                  const diff = last && compare(last, previous, r);
                  const manual = r.status === "manual";

                  const ignored = last
                    ? fields(last.q)
                        .filter((k) => !r.applied.includes(k))
                        .map((k) =>
                          k === "fees" && !last.q.fees ? "管理費別" : labels[k],
                        )
                    : [];
                  return (
                    <details
                      open={
                        !last ||
                        manual ||
                        r.status !== "supported" ||
                        !!filter ||
                        !diff?.cards.length
                      }
                      key={filter + r.source + (last?.data.searchedAt || "")}
                      className="site"
                    >
                      <summary>
                        <span className={"logo l" + sourceIndex(r.source)}>
                          <Building2 size={21} />
                        </span>
                        <h3>{r.source}</h3>
                        <em
                          className={
                            r.partial || r.skipped ? "error" : r.status
                          }
                        >
                          {last
                            ? r.partial
                              ? "一部取得"
                              : r.skipped
                                ? "一部解析不可"
                                : statuses[r.status]
                            : "未検索"}
                        </em>
                        <b className="ml-auto">
                          {!manual && r.status !== "supported"
                            ? "—"
                            : diff
                              ? diff.cards.length + " 件"
                              : "—"}
                        </b>
                        <ChevronDown size={17} />
                      </summary>
                      <div className="inside">
                        <p>
                          {last
                            ? r.message
                            : "検索時に公開一覧の取得を試みます。"}
                        </p>
                        {last?.q.fees && diff && diff.cards.length > 0 && (
                          <p>
                            うち総額要確認{" "}
                            {
                              diff.cards.filter(
                                ({ p }) => p.fee == null || p.rent == null,
                              ).length
                            }
                            件
                          </p>
                        )}
                        {last && (r.status === "error" || r.partial) && (
                          <button
                            disabled={busy}
                            onClick={() => run([last.q], r.source)}
                          >
                            このサイトだけ再試行
                          </button>
                        )}
                        <div className="row">
                          <small>
                            {!last
                              ? "検索前"
                              : manual
                                ? "外部への条件適用なし"
                                : r.applied.length
                                  ? "一覧URLに指定：" +
                                    r.applied.map((k) => labels[k]).join("・")
                                  : "適用なし"}
                          </small>
                          <a
                            target="_blank"
                            rel="noreferrer"
                            href={r.sourceUrl ?? sites[r.source]}
                          >
                            {r.sourceUrl && r.sourceUrl !== sites[r.source]
                              ? "検索元を開く"
                              : "公式サイトを開く"}
                            <ExternalLink size={14} />
                          </a>
                        </div>
                        {diff && (
                          <>
                            <p>
                              {ignored.length > 0 &&
                                (r.status === "supported"
                                  ? "取得後に絞り込み："
                                  : "外部未適用：") + ignored.join("・")}
                              {manual && "　登録物件にのみ全条件を適用"}
                              {r.at && "　取得 " + time(r.at)}
                            </p>
                            <b>
                              {diff.reason || "前回と比較"}
                              {manual && "（手動登録分）"}
                            </b>
                            {!diff.cards.length &&
                              (manual || r.status === "supported") && (
                                <p>
                                  {r.partial || r.skipped
                                    ? "取得できた範囲で"
                                    : ""}
                                  条件に合う{manual ? "登録" : ""}
                                  物件はありません。
                                </p>
                              )}
                            <Results
                              manual={manual}
                              cards={[
                                ...diff.cards,
                                ...diff.missing.map((p) => ({
                                  p,
                                  label:
                                    "今回の検索結果にありません（掲載終了は未確認）",
                                })),
                              ].filter(
                                (c) => book.flags[c.p.url]?.status !== "非表示",
                              )}
                            />
                          </>
                        )}
                      </div>
                    </details>
                  );
                })}
            </scope.Provider>
            <div className="panel mt-5">
              <h2>
                <Bookmark />
                登録物件 <em>{items.length} 件</em>
              </h2>
              {!items.length && (
                <p className="mt-3">
                  「物件を登録」から掲載元のURLと確認した情報を追加できます。
                </p>
              )}
              {items.map((p) => (
                <div className="row mt-3" key={p.url}>
                  <div className="min-w-0 break-all">
                    {p.source}　{p.name || p.url}
                  </div>
                  <button disabled={busy} onClick={() => edit(p)}>
                    編集
                  </button>
                </div>
              ))}
            </div>
            <button
              className="ml-auto my-6"
              disabled={busy || !ready}
              onClick={clear}
            >
              <Trash2 size={15} />
              保存データを消す
            </button>
          </section>
        </div>
      </main>
      {editor !== undefined && (
        <Editor
          initial={editor || undefined}
          state={state}
          close={() => edit(undefined)}
          done={(items) => {
            save({ ...state, items });
            edit(undefined);
          }}
        />
      )}
    </>
  );
}
