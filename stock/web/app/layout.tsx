import type { Metadata, Viewport } from "next";
import { Guard } from "./Guard";
import "./globals.css";
import Splash from "./Splash";

/**
 * 아이폰이 앱을 여는 동안(웹 화면이 그려지기 전) 보여주는 그림. 없으면 검은 화면이다.
 * [폭, 높이, 배율, 상태 표시줄]. public/splash/ 의 그림은 launch.html?still&top=N 을 찍은 것이다.
 */
const PHONES = [
  [440, 956, 3, 62], [430, 932, 3, 59], [428, 926, 3, 47], [420, 912, 3, 62], [414, 896, 3, 48], [414, 896, 2, 48],
  [402, 874, 3, 62], [393, 852, 3, 59], [390, 844, 3, 47], [375, 812, 3, 50], [375, 667, 2, 20],
];
const STARTUP = PHONES.map(([w, h, r]) => ({
  url: `/splash/${w * r}x${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));

export const metadata: Metadata = {
  title: "주식 알리미",
  description: "보유 종목을 지침에 따라 분석하고 매수·매도 타이밍을 알려주는 개인용 앱",
  appleWebApp: { capable: true, title: "주식", statusBarStyle: "default", startupImage: STARTUP },
  other: { "apple-mobile-web-app-capable": "yes" }, // 아이폰이 시작 화면 그림을 쓰려면 필요하다
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f1efec" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400..700&display=swap" />
      </head>
      <body className="min-h-dvh">
        <Guard />
        <Splash />
        {children}
      </body>
    </html>
  );
}
