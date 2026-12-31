import { z } from "zod";
export const sites = {
  SUUMO: "https://suumo.jp/",
  "LIFULL HOME’S": "https://www.homes.co.jp/",
  アットホーム: "https://www.athome.co.jp/",
  CHINTAI: "https://www.chintai.net/",
};
export const source = z.enum(
  Object.keys(sites) as [keyof typeof sites, ...(keyof typeof sites)[]],
);
export type Source = z.infer<typeof source>;
const word = z.string().trim().min(1).max(120);
const list = z.array(word).max(30).default([]);
const num = z.number().int().min(0).max(99999999).optional();
const size = z.number().positive().max(100000).optional();
export const query = z
  .strictObject({
    areas: list,
    exclude: z.array(word).max(15).optional(),
    move: z
      .union([z.literal("即入居"), z.string().regex(/^\d{4}-(0[1-9]|1[012])$/)])
      .optional(),
    commute: z
      .strictObject({
        to: word,
        minutes: z.number().int().positive().max(600),
        endWalk: z.number().int().min(0).max(120),
        pass: num,
        transfers: z.number().int().min(0).max(9),
        routes: z
          .array(
            z.strictObject({
              from: word,
              minutes: z.number().int().min(0).max(600),
              transfers: z.number().int().min(0).max(9),
              pass: num,
            }),
          )
          .min(1)
          .max(30),
      })
      .optional(),
    pages: z.number().int().min(1).max(10000).default(1),
    localOnly: z.boolean().default(false),
    city: word.optional(),
    stations: list,
    min: num,
    max: num,
    fees: z.boolean().default(false),
    layouts: list,
    size,
    walk: num,
    age: num,
    kind: word.optional(),
    features: list,
  })
  .refine((q) => q.min === undefined || q.max === undefined || q.min <= q.max);
export type Query = z.infer<typeof query>;
export const property = z
  .strictObject({
    source,
    url: z.url().max(2048),
    name: word.optional(),
    floor: num,
    structure: word.optional(),
    move: word.optional(),
    photoTypes: z.array(word).max(4).optional(),
    roomNo: word.optional(),
    photos: z
      .array(
        z
          .url()
          .max(2048)
          .refine((s) =>
            /^https:\/\/(?:img\d+\.suumo\.com|image\d*\.homes\.jp|img\.chintai\.net)\//.test(
              s,
            ),
          ),
      )
      .max(4)
      .optional(),
    rent: num,
    fee: num,
    deposit: word.optional(),
    gift: word.optional(),
    address: word.optional(),
    station: word.optional(),
    walk: num,
    layout: word.optional(),
    size,
    age: num,
    kind: word.optional(),
    features: list,
    at: z.iso.datetime(),
  })
  .refine((p) => {
    if (!URL.canParse(p.url)) return false;
    const url = new URL(p.url);
    return (
      url.protocol === "https:" &&
      url.origin === new URL(sites[p.source]).origin &&
      !url.username &&
      !url.password &&
      url.pathname !== "/" &&
      !url.search &&
      !url.hash
    );
  });
export type Property = z.infer<typeof property>;
export const result = z
  .object({
    source,
    status: z.enum(["manual", "supported", "unavailable", "error"]),
    message: word,
    nextPage: z.number().int().positive().optional(),
    partial: z.boolean().optional(),
    pagesRead: num,
    skipped: num,
    pageKey: z.string().max(64).optional(),
    sourceUrl: z.url().optional(),
    properties: z.array(property),
    applied: z.array(query.keyof()),
    at: z.iso.datetime().optional(),
  })
  .refine(
    (r) =>
      (!r.sourceUrl ||
        (r.sourceUrl.startsWith(sites[r.source]) &&
          URL.canParse(r.sourceUrl))) &&
      (r.status === "supported"
        ? !!r.at && r.properties.every((p) => p.source === r.source)
        : !r.properties.length),
  );
export type Result = z.infer<typeof result>;
export const response = z.object({
  searchedAt: z.iso.datetime(),
  completedAt: z.iso.datetime(),
  results: z
    .array(result)
    .min(1)
    .max(source.options.length)
    .refine((rows) => new Set(rows.map((r) => r.source)).size === rows.length),
});
export type Adapter = {
  source: Source;
  search: (
    q: Query,
    signal: AbortSignal,
    startPage?: number,
  ) => Promise<Result>;
};
export function manual(source: Source, message: string): Adapter {
  return {
    source,
    async search() {
      return { source, status: "manual", message, properties: [], applied: [] };
    },
  };
}
