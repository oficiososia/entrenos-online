import type { NextConfig } from "next";

import { CABECERAS_DE_SEGURIDAD } from "./lib/seguridad/cabeceras";

const nextConfig: NextConfig = {
  // Cache Components (Next 16): habilita la directiva `'use cache'`,
  // `cacheTag` / `cacheLife` / `revalidateTag`. Permite cachear queries
  // pesadas del coach (roster, PMC, biblioteca) con invalidación granular.
  cacheComponents: true,

  // Next 16.3+ pide decidir el Partial Prefetching junto a Cache Components.
  // `false` conserva el prefetch de antes (por enlace), el que la app tenía
  // con 16.2; activarlo cambia qué se precarga y hay que probarlo aparte.
  partialPrefetching: false,

  // Bundle JS más pequeño: tree-shaking agresivo de paquetes con muchos
  // named exports. `lucide-react` ya está optimizado por defecto en Next 16,
  // pero añadir `sonner` evita arrastrar utilidades no usadas.
  experimental: {
    optimizePackageImports: ["sonner", "lucide-react"],
  },

  // Preventivo: dominios de Strava CDN por si en el futuro mostramos avatares
  // o fotos de actividad con <Image src="https://..." />.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.cloudfront.net" },
      { protocol: "https", hostname: "dgalywyr863hv.cloudfront.net" },
      { protocol: "https", hostname: "strava-photos.s3.amazonaws.com" },
    ],
  },

  // La guía de carrera en HTML (`lib/preparacion-carrera/guia-html.ts`) y el
  // informe personal en papel leen su CSS y la letra de Nexo del disco: que
  // vayan en la traza de sus rutas.
  outputFileTracingIncludes: {
    "/competiciones/*/guia": ["./components/preparacion-carrera/guia-carrera.css", "./components/preparacion-carrera/fuentes/*.woff2"],
    "/competiciones/papel": ["./components/preparacion-carrera/guia-carrera.css", "./components/preparacion-carrera/informe-carrera.css", "./components/preparacion-carrera/fuentes/*.woff2"],
  },

  // El indicador de desarrollo de Next va abajo a la DERECHA: por defecto se
  // pinta abajo a la izquierda, justo encima de la cuenta del entrenador al pie
  // del lateral, y tapaba su botón (solo en `next dev`; producción no lo lleva).
  devIndicators: { position: "bottom-right" },

  // Nota: el coach no tiene PWA (public/ vacío), así que no añadimos headers
  // para /icon.svg, /manifest.webmanifest o /sw.js. Si se añaden en el futuro,
  // configurar Cache-Control aquí (ver entrenos-atleta/next.config.ts).

  // `/carreras` ya no es una pantalla (28-nov-2026): el calendario vive en
  // «Competiciones» (MOTOR-UNICO.md §10). Aquí y no en una página: un
  // `permanentRedirect` en la página dejaba en el log, con Cache Components,
  // «Could not validate 'instant' … NEXT_REDIRECT» (QA 29-nov, 1.3). 308.
  async redirects() {
    return [{ source: "/carreras", destination: "/competiciones/carreras", permanent: true }];
  },

  // Cabeceras de seguridad (lib/seguridad/cabeceras.ts): sin iframes ajenos,
  // nosniff, referer corto y solo el micrófono.
  async headers() {
    return [{ source: "/:path*", headers: [...CABECERAS_DE_SEGURIDAD] }];
  },
};

export default nextConfig;
