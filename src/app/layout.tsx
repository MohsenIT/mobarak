import type { Metadata, Viewport } from "next";
import "./globals.css";
import { WEB_APP_NAME } from "@/lib/web-branding";
import { ReadingScreenProvider } from "@/components/quran/ReadingScreen";
import { AppearanceProvider } from "@/components/quran/Appearance";
import { readingAssetUrl } from "@/lib/reading-assets";
import PwaRegistration from "@/components/quran/PwaRegistration";

export const metadata: Metadata = {
  title: WEB_APP_NAME,
  applicationName: WEB_APP_NAME,
  appleWebApp: { capable: true, title: WEB_APP_NAME, statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/logo-5-192.png", sizes: "192x192", type: "image/png" }, { url: "/icons/logo-5-512.png", sizes: "512x512", type: "image/png" }],
    apple: [{ url: "/icons/logo-5-apple-180.png", sizes: "180x180", type: "image/png" }],
  },
  description: "قرآن کریم به خط عثمان‌طه، با تحلیل ریشه‌ای و فهرست کلیدواژه‌ها",
};

export const viewport: Viewport = { themeColor: "#faf4df", viewportFit: "auto" };

const readerFonts = [
  { family: 'Hafs', weight: 400, url: readingAssetUrl('/data/fonts/hafs.woff2') },
  ...[400, 500, 700].map(weight => ({
    family: 'Vazirmatn', weight, url: readingAssetUrl(`/data/fonts/vazirmatn-${weight}.woff2`),
  })),
];

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <style>{readerFonts.map(({ family, weight, url }) =>
          `@font-face{font-family:${family};font-weight:${weight};src:url("${url}") format("woff2");font-display:swap}`,
        ).join('')}</style>
        {readerFonts.filter(font => font.weight === 400).map(font =>
          <link key={font.url} rel="preload" href={font.url} as="font" type="font/woff2" crossOrigin="anonymous" />,
        )}
      </head>
      <body className="antialiased" style={{ background: "var(--paper)", color: "var(--ink)" }}>
        <AppearanceProvider><ReadingScreenProvider>
          {children}
          <PwaRegistration />
        </ReadingScreenProvider></AppearanceProvider>
      </body>
    </html>
  );
}
