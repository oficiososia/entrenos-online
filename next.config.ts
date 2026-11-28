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

  // El indicador de desarrollo de Next va abajo a la DERECHA: por defecto se
  // pinta abajo a la izquierda, justo encima de la cuenta del entrenador al pie
  // del lateral, y tapaba su botón (solo en `next dev`; producción no lo lleva).
  devIndicators: { position: "bottom-right" },

  // Nota: el coach no tiene PWA (public/ vacío), así que no añadimos headers
  // para /icon.svg, /manifest.webmanifest o /sw.js. Si se añaden en el futuro,
  // configurar Cache-Control aquí (ver entrenos-atleta/next.config.ts).

  // Cabeceras de seguridad (lib/seguridad/cabeceras.ts): sin iframes ajenos,
  // nosniff, referer corto y solo el micrófono.
  async headers() {
    return [{ source: "/:path*", headers: [...CABECERAS_DE_SEGURIDAD] }];
  },
};

export default nextConfig;
