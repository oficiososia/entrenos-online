/**
 * LAS CABECERAS DE SEGURIDAD de la app del entrenador, las que sirve
 * `next.config.ts` (`headers()`). Origen: la batería de ataques del 28-nov-2026
 * contra «Preparar carrera» y «Competiciones»: la app no servía ninguna propia
 * (solo el HSTS de Vercel) y «Aprobar y entregar» se podía meter en un iframe
 * ajeno (clickjacking). La hermana de Nexo es `entrenos-atleta/lib/seguridad/
 * cabeceras.ts` (S-10); esta es distinta a propósito:
 *   · sin `form-action 'self'`: Chrome lo aplica también a la redirección que
 *     sigue a un envío, y alguna conexión (OAuth) puede salir así; hay que
 *     probarlo antes de ponerlo;
 *   · sin GPS: el entrenador solo usa el micrófono (dictado y notas de voz).
 * La CSP de scripts (`script-src` con nonce) la pone `proxy.ts` con
 * `lib/seguridad/csp-scripts.ts` (13-dic). Puro.
 */

export interface Cabecera {
  key: string;
  value: string;
}

/** Para TODAS las rutas. */
export const CABECERAS_DE_SEGURIDAD: readonly Cabecera[] = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  // Los navegadores viejos que no leen `frame-ancestors`.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];
