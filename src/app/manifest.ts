import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "平帳 SplitLedger — 多人協作分帳本",
    short_name: "平帳",
    description: "專為聚餐、旅遊與室友日常設計的 iOS 友善多人分帳本",
    start_url: "/",
    display: "standalone",
    background_color: "#F2F2F7",
    theme_color: "#F2F2F7",
    orientation: "portrait",
    lang: "zh-Hant",
  };
}
