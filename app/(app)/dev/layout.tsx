import * as React from "react";
import { notFound } from "next/navigation";

/**
 * Cierra TODA la rama `/dev/*` (hoy solo `/dev/design`, un storybook-lite de
 * tokens/componentes de dominio) fuera de desarrollo local.
 *
 * `docs/IMPLEMENTATION_PLAN.md` #7 ya pedía gatearla con
 * `NODE_ENV !== 'production'`, pero ese guard nunca se implementó: la ruta
 * respondía 200 a cualquier coach autenticado que escribiera la URL, en
 * cualquier entorno (verificado en producción — engram `ux/inventario-superficie-y-legado`).
 *
 * SEÑAL DE ENTORNO ELEGIDA: `NODE_ENV`, no `VERCEL_ENV`. El despliegue es
 * Vercel: tanto los preview deployments (por PR) como producción se
 * construyen con `next build`, que fija `NODE_ENV=production` en AMBOS
 * casos — solo `VERCEL_ENV` distingue preview de production. Gatear por
 * `NODE_ENV === "development"` (en vez de `!== "production"`) cierra la
 * ruta en preview Y en producción, y solo la deja abierta corriendo
 * `next dev` en local. Es la señal correcta: este storybook es una
 * herramienta de desarrollo activo, no algo que un coach — ni siquiera
 * revisando un preview de un PR — deba poder alcanzar.
 *
 * Un layout (en vez de un guard dentro de cada page.tsx) cierra toda la
 * rama de una vez: una futura `/dev/algo-nuevo` nace cerrada por defecto en
 * vez de depender de que cada page recuerde añadir el guard.
 */
export default function DevLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  return <>{children}</>;
}
