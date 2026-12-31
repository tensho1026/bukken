import { z } from "zod";
const station = z
  .string()
  .trim()
  .min(1)
  .max(36)
  .regex(/^[\p{L}\p{N}ー・()（） ]+$/u);
const request = z.strictObject({ from: station, to: station });
export async function POST(req: Request) {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const data = request.safeParse(await req.json().catch(() => null));
  if (!data.success) return reply({ message: "駅名を確認してください。" }, 400);
  const key = process.env.EKISPERT_KEY;
  if (!key)
    return reply(
      { message: "駅すぱあとAPIキー未設定。乗車時間等を手入力できます。" },
      503,
    );
  try {
    const url = new URL(
      "https://api.ekispert.jp/v1/json/search/course/extreme",
    );
    url.search = new URLSearchParams({
      key,
      viaList: data.data.from + ":" + data.data.to,
      answerCount: "1",
      searchType: "plain",
    }).toString();
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!r.ok) throw Error();
    const c = (await r.json()).ResultSet.Course,
      course = Array.isArray(c) ? c[0] : c,
      route = course.Route;
    const list = Array.isArray(course.Price) ? course.Price : [course.Price];
    const pass = list.find(
      (x: { kind?: string }) => x?.kind === "Teiki1Summary",
    )?.Oneway;
    return reply(
      z
        .object({
          minutes: z.number().int().nonnegative(),
          transfers: z.coerce.number().int().nonnegative(),
          pass: z.coerce.number().int().nonnegative().optional(),
        })
        .parse({
          minutes:
            Number(route.timeOnBoard) +
            Number(route.timeWalk ?? 0) +
            Number(route.timeOther ?? 0),
          transfers: route.transferCount,
          pass,
        }),
    );
  } catch {
    return reply(
      { message: "経路を取得できません。駅名・契約設定を確認してください。" },
      502,
    );
  }
}
