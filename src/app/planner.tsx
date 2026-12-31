import { useState, useEffect, useRef } from "react";
import { room, invalid, type Room, type Piece } from "../lib/room";
const furniture: [string, number, number][] = [
  ["電子ピアノ", 138, 43],
  ["作業机", 120, 60],
  ["27型モニター", 62, 23],
  ["敷布団", 100, 210],
  ["冷蔵庫", 55, 60],
  ["洗濯機", 56, 58],
  ["ラック", 80, 40],
];
const empty: Room = { w: 360, h: 300, items: [] };
export default function Planner() {
  const [r, set] = useState(empty),
    [index, select] = useState(-1),
    [msg, note] = useState("");
  const drag = useRef<{ x: number; y: number; i: number } | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("room");
      if (raw) set(room.parse(JSON.parse(raw)));
    } catch {
      note("以前の配置を読めませんでした。");
    }
    const clear = () => {
      set(empty);
      select(-1);
    };
    window.addEventListener("clear-book", clear);
    return () => window.removeEventListener("clear-book", clear);
  }, []);
  function save(next: Room) {
    if (!room.safeParse(next).success) return;
    set(next);
    try {
      localStorage.setItem("room", JSON.stringify(next));
      note("");
    } catch {
      note("配置を保存できません。");
    }
  }
  function patch(changes: Partial<Piece>, i = index) {
    save({
      ...r,
      items: r.items.map((a, j) => (j === i ? { ...a, ...changes } : a)),
    });
  }
  const active = r.items[index];
  return (
    <>
      <p>
        寸法はcm単位。初期値は例です。家具を選んでドラッグ、または座標で移動してください。
      </p>
      <div className="flex gap-2">
        {(["w", "h"] as const).map((k) => (
          <label key={k}>
            {k === "w" ? "部屋の幅" : "奥行"}
            <input
              type="number"
              min={1}
              max={2000}
              value={r[k]}
              onChange={(e) => save({ ...r, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap my-3">
        {furniture.map(([label, w, h]) => (
          <button
            key={label}
            disabled={r.items.length >= 80}
            onClick={() => {
              select(r.items.length);
              save({ ...r, items: [...r.items, { label, w, h, x: 0, y: 0 }] });
            }}
          >
            ＋{label}
          </button>
        ))}
      </div>
      <div
        className="floor"
        style={{
          aspectRatio: r.w + "/" + r.h,
          maxWidth: Math.min(620, (450 * r.w) / r.h),
          backgroundSize: 1000 / r.w + "% " + 1000 / r.h + "%",
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const rect = e.currentTarget.getBoundingClientRect(),
            item = r.items[d.i];
          if (!item) return;
          patch(
            {
              x: Math.max(
                0,
                Math.min(
                  r.w - item.w,
                  Math.round(
                    ((e.clientX - rect.left) * r.w) / rect.width - d.x,
                  ),
                ),
              ),
              y: Math.max(
                0,
                Math.min(
                  r.h - item.h,
                  Math.round(
                    ((e.clientY - rect.top) * r.h) / rect.height - d.y,
                  ),
                ),
              ),
            },
            d.i,
          );
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerUp={() => (drag.current = null)}
      >
        {r.items.map((p, i) => (
          <button
            key={i}
            style={{
              left: (p.x / r.w) * 100 + "%",
              top: (p.y / r.h) * 100 + "%",
              width: (p.w / r.w) * 100 + "%",
              height: (p.h / r.h) * 100 + "%",
              background: invalid(r, i) ? "#fbbdad" : "#bde2d8",
              border: i === index ? "2px solid #b74516" : "1px solid #406761",
            }}
            onClick={() => select(i)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect =
                e.currentTarget.parentElement!.getBoundingClientRect();
              select(i);
              drag.current = {
                x: ((e.clientX - rect.left) * r.w) / rect.width - p.x,
                y: ((e.clientY - rect.top) * r.h) / rect.height - p.y,
                i,
              };
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="accent">
        {r.items.some((_, i) => invalid(r, i))
          ? "赤色は家具の重なり・はみ出しです。"
          : "重なりなし"}{" "}
        {msg}
      </p>
      {r.items.length > 0 && (
        <select
          aria-label="家具を選択"
          value={index}
          onChange={(e) => select(Number(e.target.value))}
        >
          <option value={-1}>選択</option>
          {r.items.map((p, i) => (
            <option key={i} value={i}>
              {i + 1} {p.label}
            </option>
          ))}
        </select>
      )}
      {active && (
        <>
          <div className="grid grid-cols-4 gap-2">
            {(["w", "h", "x", "y"] as const).map((k, i) => (
              <label key={k}>
                {["幅", "奥行", "左", "上"][i]}
                <input
                  type="number"
                  value={active[k]}
                  min={i < 2 ? 1 : 0}
                  onChange={(e) => patch({ [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="row">
            <button onClick={() => patch({ w: active.h, h: active.w })}>
              90度回転
            </button>
            <button
              onClick={() => {
                save({ ...r, items: r.items.filter((_, i) => i !== index) });
                select(-1);
              }}
            >
              家具を削除
            </button>
          </div>
        </>
      )}
    </>
  );
}
