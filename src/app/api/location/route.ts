import { z } from "zod";
const input = z.strictObject({ address: z.string().trim().min(2).max(120) });
const coordinates = z.tuple([
  z.number().min(122).max(154),
  z.number().min(20).max(46),
]);
let available = 0;
export async function POST(req: Request) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply({}, 415);
  const body = input.safeParse(await req.json().catch(() => null));
  if (!body.success) return reply({}, 400);
  if (Date.now() < available) return reply({}, 429);
  available = Date.now() + 350;
  try {
    const url = new URL(
      "https://msearch.gsi.go.jp/address-search/AddressSearch",
    );
    url.searchParams.set("q", body.data.address);
    const res = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return reply({}, 502);
    const data = await res.json();
    const point = coordinates.safeParse(data[0]?.geometry?.coordinates);
    return point.success ? reply({ point: point.data }) : reply({}, 404);
  } catch {
    return reply({}, 502);
  }
}
