import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SplitLedger",
    short_name: "SplitLedger",
    description: "專為聚餐、旅遊與室友日常設計的 iOS 友善多人分帳本",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F4F1",
    theme_color: "#4E6E62",
    orientation: "portrait",
    lang: "zh-Hant",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
