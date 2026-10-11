"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck } from "lucide-react";

import { materializarAlAbrir } from "@/app/(app)/periodization/[id]/materializacion-actions";
import { formatShortDate } from "@/lib/periodization/utils";
import { cn } from "@/lib/utils";

/**
 * MATERIALIZACIÓN AL ABRIR (R2 · paso 3) — el disparador y su RASTRO inmediato.
 *
 * ── POR QUÉ AQUÍ Y NO EN EL RENDER ─────────────────────────────────────────
 * Materializar una semana arranca el motor entero (catálogo, niveles, ficha del
 * atleta, PATH B, fuerza): segundos, no milisegundos. Hacerlo dentro del render
 * del Server Component dejaría al entrenador esperando una pantalla en blanco
 * cada vez que abre un plan, y encima le cobraría esa espera SIEMPRE, incluso
 * las nueve de cada diez veces en las que no hay nada que materializar.
 *
 * Así que se dispara DESPUÉS del render, desde el cliente: la página aparece a
 * la velocidad de siempre y, si había semanas que materializar, los entrenos
 * llegan un momento después con este recuadro explicándolo. Mismo patrón que
 * `CalendarDriftBanner` (periodization-foto.tsx), que ya resuelve el mismo
 * problema para el desfase foto↔calendario.
 *
 * ── EL RASTRO, DOS VECES ───────────────────────────────────────────────────
 * Este recuadro es el rastro INMEDIATO — «acaba de pasar esto, mientras mirabas».
 * El rastro PERSISTENTE lo escribe el núcleo en `plan_warnings`
 * (`semanas_materializadas`), y ese sigue ahí mañana, en la banda de avisos.
 * Hacen falta los dos: el aviso solo no distingue "hoy" de "el martes", y el
 * recuadro solo se pierde al recargar.
 *
 * ── NO PUEDE ROMPER LA PÁGINA ──────────────────────────────────────────────
 * La acción no lanza nunca y devuelve "no se hizo nada" ante cualquier fallo;
 * aquí, además, el `.catch` deja el componente mudo. Sin veredicto no se enseña
 * nada — el silencio es el fallback seguro, como en el banner de desfase.
 *
 * Solo se monta con el horizonte ENCENDIDO para el plan (la página no lo pinta
 * si `horizonteActivoDelPlan` es false: ni la variable de entorno ni la marca
 * `periodizations.horizonte_activo`), y la acción vuelve a comprobarlo en el
 * servidor: apagado, solo lee esa marca.
 */
export function MaterializacionAlAbrir({
  periodizationId,
  className,
}: {
  periodizationId: string;
  className?: string;
}) {
  const router = useRouter();
  const [hecho, setHecho] = React.useState<{
    weekStarts: string[];
    created: number;
  } | null>(null);
  /**
   * UNA VEZ POR MONTAJE. El `router.refresh()` de abajo vuelve a renderizar el
   * Server Component, y sin este testigo un efecto con dependencias mal puestas
   * se convertiría en un bucle refresh → efecto → refresh. La idempotencia del
   * núcleo ya lo impediría (la segunda pasada no encuentra candidatas), pero un
   * bucle de peticiones no se arregla siendo idempotente.
   */
  const disparado = React.useRef(false);

  React.useEffect(() => {
    if (disparado.current) return;
    disparado.current = true;
    let cancelado = false;

    materializarAlAbrir(periodizationId)
      .then((r) => {
        if (cancelado || r.weekStarts.length === 0) return;
        setHecho(r);
        // Los entrenos ya están escritos en la BD; esto es lo que hace que la
        // página que el coach está mirando los muestre sin recargar a mano.
        router.refresh();
      })
      .catch(() => {
        // Mudo a propósito: la materialización es un extra.
      });

    return () => {
      cancelado = true;
    };
  }, [periodizationId, router]);

  if (!hecho) return null;

  const una = hecho.weekStarts.length === 1;
  const fechas = hecho.weekStarts.map((w) => formatShortDate(w)).join(", ");

  return (
    <div
      role="status"
      data-testid="materializacion-al-abrir"
      className={cn(
        "flex items-start gap-2 rounded-md border border-emerald-300/60 bg-emerald-50/70 px-3 py-2 dark:border-emerald-700/50 dark:bg-emerald-950/25",
        className,
      )}
    >
      <CalendarCheck
        className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
        aria-hidden="true"
      />
      <p className="text-sm leading-snug text-emerald-900/90 dark:text-emerald-100/90">
        <span className="font-medium">
          Se han puesto los entrenos de la {una ? "semana" : "semanas"} del {fechas}.
        </span>{" "}
        {una ? "Entró" : "Entraron"} en el horizonte de materialización al abrir
        el plan ({hecho.created} {hecho.created === 1 ? "sesión" : "sesiones"}).
        Solo se ha escrito donde no había nada.
      </p>
    </div>
  );
}
