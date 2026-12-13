import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "주식 알리미",
    short_name: "주식",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#031d38", // 대기 화면(Splash)과 같은 색
    theme_color: "#f1efec",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
