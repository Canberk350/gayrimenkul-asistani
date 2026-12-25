import { Inter, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import { THEME_SCRIPT } from "./components/theme";
import "./globals.css";

// Downloaded at build time and served by the app itself; no internet needed while running.
const sans = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-sans", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin", "latin-ext"], weight: ["600"], variable: "--font-serif", display: "swap" });

export const metadata = {
  title: "Emlak Asistanı",
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The theme script sets data-theme before React loads, so the attribute may differ on hydration.
    <html lang="tr" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
