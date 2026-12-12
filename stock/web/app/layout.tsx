import type { Metadata, Viewport } from "next";
import { Guard, LOCK_SCRIPT } from "./Guard";
import "./globals.css";

export const metadata: Metadata = {
  title: "주식 알리미",
  description: "보유 종목을 지침에 따라 분석하고 매수·매도 타이밍을 알려주는 개인용 앱",
  appleWebApp: { capable: true, title: "주식", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f1efec" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOCK_SCRIPT }} />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400..700&display=swap" />
      </head>
      <body className="min-h-dvh">
        <Guard />
        {children}
      </body>
    </html>
  );
}
