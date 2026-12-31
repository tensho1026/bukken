import { create } from "zustand";
import Dexie from "dexie";
import { QueryClient } from "@tanstack/react-query";
import { ledger, type Ledger, type Meta, remember, priorFor } from "./analysis";
import { saved, type State, type Snapshot, matches, key } from "./history";
import {
  response,
  type Property,
  type Query,
  type Source,
} from "./sources/types";
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 90000 } },
});
const db = new Dexie("sumai-v2");
db.version(1).stores({ book: "id" });
const table = db.table("book");
type Library = { data: Ledger; selected: Property[]; fault: string };
export const useBook = create<Library>(() => ({
  data: ledger.parse({}),
  selected: [],
  fault: "",
}));
let pending = Promise.resolve();
function write(id: string, value: unknown) {
  pending = pending
    .then(async () => {
      await table.put({ id, value });
    })
    .catch(() => {
      useBook.setState({
        fault:
          "端末に保存できません。空き容量とブラウザ設定を確認してください。",
      });
    });
}
export function update(patch: Partial<Ledger>) {
  const data = { ...useBook.getState().data, ...patch };
  useBook.setState({ data });
  write("data", data);
}
export function mark(p: Property, patch: Meta) {
  const b = useBook.getState().data;
  update({
    flags: { ...b.flags, [p.url]: { ...b.flags[p.url], ...patch } },
    tracked: { ...b.tracked, [p.url]: p },
  });
}
export function persist(state: State) {
  write("state", state);
}
export async function restore() {
  const [s, b] = await table.bulkGet(["state", "data"]);
  if (b) useBook.setState({ data: ledger.parse(b.value) });
  if (s) return saved.parse(s.value);
  const raw = localStorage.getItem("sumai:v1");
  if (raw !== null) {
    const state = saved.parse(JSON.parse(raw));
    await table.put({ id: "state", value: state });
    localStorage.removeItem("sumai:v1");
    return state;
  }
}
export async function erase() {
  cache.clear();
  useBook.setState({ data: ledger.parse({}), selected: [], fault: "" });
  const task = pending.then(() => table.clear());
  pending = task.catch(() => {});
  localStorage.removeItem("sumai:v1");
  await task;
}
export async function execute(
  q: Query,
  current: State,
  retry?: Source,
  force = false,
) {
  const clientKey = ["search", key(q), retry ?? ""];
  const data = await cache.fetchQuery({
    queryKey: clientKey,
    staleTime: retry || force || q.localOnly ? 0 : 15000,
    queryFn: async () => {
      const res = await fetch(
        "/api/search" + (retry ? "?source=" + encodeURIComponent(retry) : ""),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(q),
          signal: AbortSignal.timeout(50000),
        },
      );
      if (!res.ok) throw Error();
      return response.parse(await res.json());
    },
  });
  if (retry && current.last) {
    const row = data.results.find((r) => r.source === retry);
    if (!row) throw Error();
    data.results = current.last.data.results.map((r) =>
      r.source === retry ? row : r,
    );
    cache.removeQueries({ queryKey: ["search", key(q)] });
  }
  const b = useBook.getState().data;
  const previous = retry ? current.previous : (priorFor(q, b) ?? current.last);
  if (!q.localOnly && !retry && previous?.data.searchedAt === data.searchedAt)
    return {
      ...current,
      last: previous,
      previous: b.archive.find((x) => x !== previous && key(x.q) === key(q)),
    };
  const rows = data.results.flatMap((r) =>
    r.status === "manual"
      ? current.items.filter((p) => p.source === r.source && matches(p, q))
      : r.properties,
  );
  const last: Snapshot = { q, data, rows };
  update(remember(b, last));
  return { ...current, last, previous };
}
