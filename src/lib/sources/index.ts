import chintai from "./chintai";
import suumo from "./suumo";
import homes from "./homes";
import athome from "./athome";
import { type Adapter, type Query, type Result, result } from "./types";
export const adapters = [suumo, homes, athome, chintai];
export function search(
  q: Query,
  adapters: Adapter[] = [suumo, homes, athome, chintai],
  ms = 42000,
  startPage = 1,
  report?: (r: Result) => void,
  abort?: AbortSignal,
) {
  return Promise.all(
    adapters
      .map(async (a): Promise<Result> => {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              controller.abort();
              reject(new Error());
            }, ms);
          });
          const row = result.parse(
            await Promise.race([
              a.search(
                q,
                abort
                  ? AbortSignal.any([abort, controller.signal])
                  : controller.signal,
                startPage,
              ),
              timeout,
            ]),
          );
          if (row.source !== a.source) throw new Error();
          return row;
        } catch {
          return {
            source: a.source,
            status: "error",
            message: controller.signal.aborted
              ? "取得がタイムアウトしました。"
              : "取得に失敗しました。時間をおいて再検索してください。",
            applied: [],
            properties: [],
          };
        } finally {
          clearTimeout(timer);
        }
      })
      .map(async (promised) => {
        const r = await promised;
        report?.(r);
        return r;
      }),
  );
}
