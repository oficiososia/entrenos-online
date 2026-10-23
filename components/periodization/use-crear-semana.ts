"use client";

/**
 * use-crear-semana.ts — El «＋» de un día SIN SEMANA en el mes de la
 * temporada (23-oct-2026, temporada continua: «si pongo algo en una fecha sin
 * semana, la semana se crea sola»). Crea la semana con el único camino de
 * servidor (`asegurarSemanasAction` → `asegurarSemanas`,
 * lib/periodization/semanas-del-dueno-escritura.ts), vuelve a leer la página y
 * devuelve la semana creada para que quien llama abra su hueco. Si la semana
 * nace en OTRO contenedor del dueño (la temporada siguiente), quien llama
 * decide (el grupo se pasa a él).
 *
 * Lo usan `SemanasDelGrupo` (components/grupos/plan-del-grupo/semanas-del-grupo.tsx)
 * y `MesDelAtleta` (components/periodization/mapa-temporada/mapa-del-atleta.tsx),
 * a través de `SemanaFueraDelPlan` (microcycle-grid.tsx).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { asegurarSemanasAction } from "@/app/(app)/periodization/semanas-actions";
import type { DuenoDelCalendario, SemanaAsegurada } from "@/lib/periodization/semanas-del-dueno-escritura";

export function useCrearSemana(dueno: DuenoDelCalendario | null): {
  crear: ((dia: string, despues?: (s: SemanaAsegurada) => void) => void) | undefined;
  creando: boolean;
} {
  const router = useRouter();
  const [creando, start] = React.useTransition();
  const tipo = dueno?.tipo;
  const id = dueno?.id;
  const crear = React.useCallback(
    (dia: string, despues?: (s: SemanaAsegurada) => void) => {
      if (!tipo || !id) return;
      start(async () => {
        let r: Awaited<ReturnType<typeof asegurarSemanasAction>>;
        try {
          r = await asegurarSemanasAction({ tipo, id }, [dia]);
        } catch {
          toast.error("Sin conexión con el servidor.");
          return;
        }
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        const s = r.data.semanas[0];
        router.refresh();
        if (s) despues?.(s);
      });
    },
    [tipo, id, router],
  );
  return { crear: tipo && id ? crear : undefined, creando };
}
