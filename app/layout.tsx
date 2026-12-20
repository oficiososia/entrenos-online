import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import localFont from "next/font/local";
import { LucideProvider } from "lucide-react";
import { Analytics } from "@vercel/analytics/next";
import { Suspense } from "react";
import "./globals.css";

import { ThemeProvider } from "@/components/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";

// Tipografía de Nexo (hoy solo para el logotipo «by Nexo»), la de la app del atleta
// (`entrenos-atleta/docs/marca/HANDOFF.md`, 28-oct-2026): Schibsted Grotesk
// 400–700, LOCAL y no de Google Fonts, para que el build no dependa de su red.
// Son dos ficheros (latin y latin-ext) porque `next/font/local` no admite un
// `unicode-range` por fichero; `--font-nexo` los encadena en globals.css. Solo
// el segundo lleva la reserva del sistema: si la llevara el primero, sus
// métricas se quedarían con los glifos de latin-ext. Las cifras siguen en
// Geist Mono por ahora: la app del entrenador las alinea en tablas densas.
const nexoLatin = localFont({
  src: "./fonts/schibsted-grotesk-latin.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-nexo-latin",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
const nexoLatinExt = localFont({
  src: "./fonts/schibsted-grotesk-latin-ext.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-nexo-latin-ext",
  display: "swap",
  preload: false,
  fallback: ["system-ui", "sans-serif"],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

// Rediseño iPhone · Tritones Rioja (20-dic-2026). La letra de la app es la
// del SISTEMA (SF Pro en el iPad y el Mac); Inter es el respaldo de Windows,
// que no trae una sans de interfaz a su altura. Sin precarga: en Apple no se
// usa y el iPad es el dispositivo principal. Las pilas, en `app/globals.css`.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
  preload: false,
});

// Barlow 600/700, la letra de la marca Tritones: títulos y cifras grandes
// (`font-titulo`, los `<h1>`). Local, como la de Nexo, para no depender de red.
const barlow = localFont({
  src: [
    { path: "./fonts/barlow-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/barlow-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-barlow",
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600"],
});

// El dominio Supabase es el primer fetch en cada request autenticada;
// abrirle el túnel TCP/TLS antes ahorra ~100-200ms en mobile 4G.
const SUPABASE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return null;
  }
})();

export const metadata: Metadata = {
  title: "Nexo",
  description: "Planifica tus entrenamientos y sigue tu progreso.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${nexoLatin.variable} ${nexoLatinExt.variable} ${inter.variable} ${barlow.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {SUPABASE_HOST && (
          <>
            <link rel="preconnect" href={SUPABASE_HOST} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={SUPABASE_HOST} />
          </>
        )}
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          {/* El trazo de los iconos de Nexo (1.75) por defecto; quien pasa
              `strokeWidth` sigue mandando. */}
          <LucideProvider strokeWidth={1.75}>
            <Suspense>
              {children}
            </Suspense>
          </LucideProvider>
          <Toaster richColors position="top-right" />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
