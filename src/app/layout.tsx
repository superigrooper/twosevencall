import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "@/app/styles/globals.css";
import AppTopBar from "@/components/AppTopBar";
import { HydrationProvider } from "@/components/HydrationProvider";
import LocalServerProfileGate from "@/components/LocalServerProfileGate";
import { LocalServerProfileProvider } from "@/components/LocalServerProfileProvider";
import SkipToContent from "@/components/SkipToContent";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import { resolveLocalServerConfig } from "@/server/config/localServerConfig";

const inter = Inter({ subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "TWOSEVENCALL",
  description:
    "Менеджер покерных турниров: настройка, проведение, учёт участников, выплат, таймер, режим H.O.R.S.E. и отчёты.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TWOSEVENCALL",
  },
  icons: {
    icon: [
      {
        url: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
      },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#111827",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialProfile = resolveLocalServerConfig() ? "local" : "web";

  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script src="/early-init.js" />
      </head>
      <body className={inter.className}>
        <LanguageProvider>
          <LocalServerProfileProvider initialProfile={initialProfile}>
            <HydrationProvider>
              <SkipToContent />
              <AppTopBar />
              <div id="main-content" tabIndex={-1}>
                <LocalServerProfileGate>{children}</LocalServerProfileGate>
              </div>
            </HydrationProvider>
          </LocalServerProfileProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
