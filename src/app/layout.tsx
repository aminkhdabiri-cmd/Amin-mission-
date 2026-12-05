import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { publicAsset } from "@/lib/deployment";

export const metadata: Metadata = {
  title: "AMIN | MISSION 1406",
  description: "مرکز فرماندهی آفلاین برنامهٔ مطالعاتی کنکور ۱۴۰۶؛ Every Task Counts. Every Day Matters.",
  applicationName: "AMIN | MISSION 1406",
  manifest: publicAsset("manifest.json"),
  appleWebApp: {
    capable: true,
    title: "MISSION 1406",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: publicAsset("icon.svg"),
    apple: publicAsset("icon.svg"),
  },
};

export const viewport: Viewport = {
  themeColor: "#090b13",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
