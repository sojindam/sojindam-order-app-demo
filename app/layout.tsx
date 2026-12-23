import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { RegisterSW } from "@/components/register-sw";
import "./globals.css";

const pretendard = localFont({
  src: "./fonts/PretendardVariable.woff2",
  display: "swap",
  weight: "45 920",
  variable: "--font-pretendard",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "소진담 서산점 거래처 발주",
    template: "%s | 소진담 서산점",
  },
  description: "소진담 서산점 거래 카페를 위한 케이크·쿠키 도매 발주 앱",
  applicationName: "소진담 발주",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "소진담 발주",
    statusBarStyle: "default",
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#c4783a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${pretendard.variable} h-full`}>
      <body className="min-h-full font-sans antialiased">
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
