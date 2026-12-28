import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "@/app/styles/globals.css";
import AppTopBar from "@/components/AppTopBar";
import { HydrationProvider } from "@/components/HydrationProvider";
import { LanguageProvider } from "@/i18n/LanguageProvider";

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

export const viewport: Viewport = {
  themeColor: "#111827",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script src="/early-init.js" />
      </head>
      <body className={inter.className}>
        <LanguageProvider>
          <HydrationProvider>
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:border focus:border-[var(--ru-color-accent)] focus:bg-[var(--ru-color-surface)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--ru-color-text)]"
            >
              Перейти к содержимому
            </a>
            <AppTopBar />
            <div id="main-content" tabIndex={-1}>
              {children}
            </div>
          </HydrationProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
