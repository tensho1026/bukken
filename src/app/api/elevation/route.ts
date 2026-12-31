import { z } from "zod";
export async function POST(req: Request) {
  const xy = z.tuple([
    z.number().min(122).max(154),
    z.number().min(20).max(46),
  ]);
  const point = xy.safeParse(await req.json().catch(() => null));
  if (!point.success) return Response.json({}, { status: 400 });
  try {
    const [lon, lat] = point.data;
    const r = await fetch(
      "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=" +
        lon +
        "&lat=" +
        lat +
        "&outtype=JSON",
      {
        signal: AbortSignal.timeout(6500),
        redirect: "error",
        cache: "no-store",
      },
    );
    if (!r.ok) throw Error();
    const elevation = z.number().parse((await r.json()).elevation);
    return Response.json({ elevation });
  } catch {
    return Response.json({}, { status: 502 });
  }
}
