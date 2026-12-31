import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "すまい帳｜賃貸物件検索",
    short_name: "すまい帳",
    lang: "ja",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f8f8f5",
    theme_color: "#c74b17",
    icons: [192, 512].map((size) => ({
      src: "/home-" + size + ".png",
      sizes: size + "x" + size,
      type: "image/png",
    })),
  };
}
