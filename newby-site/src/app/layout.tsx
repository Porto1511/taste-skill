import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/layout/sw-register";
import { WalkthroughProvider } from "@/lib/walkthrough";
import { config } from "@/server/config";

export const metadata: Metadata = {
  title: { default: "Newby Site", template: "%s · Newby Site" },
  description: "Drawings, RAMS and site reporting for Newby Decking Services Ltd.",
  applicationName: "Newby Site",
  appleWebApp: { capable: true, title: "Newby Site", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0d0f12",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-[100dvh] antialiased"><WalkthroughProvider on={config.demoAccount}>{children}</WalkthroughProvider><ServiceWorkerRegister /></body>
    </html>
  );
}
