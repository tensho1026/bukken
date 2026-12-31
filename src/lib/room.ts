import { z } from "zod";
const dimension = z.number().min(1).max(2000);
export const room = z.object({
  w: dimension,
  h: dimension,
  items: z
    .array(
      z.object({
        label: z.string().max(40),
        x: z.number().finite(),
        y: z.number().finite(),
        w: dimension,
        h: dimension,
      }),
    )
    .max(80),
});
export type Room = z.infer<typeof room>;
export type Piece = Room["items"][number];
export function clash(a: Piece, b: Piece) {
  return (
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  );
}
export function invalid(r: Room, i: number) {
  const a = r.items[i];
  return (
    a.x < 0 ||
    a.y < 0 ||
    a.x + a.w > r.w ||
    a.y + a.h > r.h ||
    r.items.some((p, j) => j !== i && clash(a, p))
  );
}
