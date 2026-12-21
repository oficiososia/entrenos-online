"use client";

/**
 * ancla-de-la-temporada.tsx — LA CARRERA A DE LA TEMPORADA (decisión 11,
 * fase 8), en la Temporada de un atleta:
 *   · «Carrera A: X» (o «Anclar bloques a la carrera A» si aún no) — elige (o quita) la carrera A a la que se anclan los
 *     bloques, entre las A del atleta;
 *   · si la A se movió: «La carrera A se movió N semanas · Mover los bloques
 *     N semanas» (vista previa en `MoverBloques`) y «Dejarlos donde están»;
 *   · las B y C próximas: solo un aviso «Añadir afinamiento» que abre su semana
 *     (allí está «Rellenar la semana»). No hay motor de afinamiento.
 * Lo que enseña lo lee `leerAnclaDeLaTemporada` (lib/temporada/ancla-queries.ts);
 * sin la migración no se monta.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import { frasesDeSemanas } from "@/lib/temporada/ancla";
import type { AnclaDeLaTemporada as Ancla } from "@/lib/temporada/ancla-queries";
import { anclarTemporadaAction, dejarBloquesDondeEstanAction } from "@/app/(app)/temporada/ancla-actions";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MoverBloques } from "./mover-bloques";

export function AnclaDeLaTemporada({
  ancla,
  ruta,
}: {
  ancla: Ancla;
  /** La Temporada de este atleta (para abrir la semana de un afinamiento). */
  ruta: string;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const [abierto, setAbierto] = React.useState(false);
  const [viendo, setViendo] = React.useState(false);

  function anclar(carreraId: string | null) {
    setAbierto(false);
    startTransition(async () => {
      const r = await anclarTemporadaAction(ancla.planId, carreraId);
      if (!r.ok) return void toast.error(r.error);
      toast.success(carreraId ? "Bloques anclados a la carrera A" : "Temporada sin carrera A");
      router.refresh();
    });
  }

  function dejar() {
    startTransition(async () => {
      const r = await dejarBloquesDondeEstanAction(ancla.planId);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Los bloques se quedan donde están");
      router.refresh();
    });
  }

  const actual = ancla.ancla;
  const movida = ancla.movida;
  const OPCION = "flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm hover:bg-muted foco";

  return (
    <section aria-label="Carrera A" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Popover open={abierto} onOpenChange={setAbierto}>
          <PopoverTrigger
            disabled={pendiente}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm hover:bg-muted foco"
          >
            {pendiente ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
            {actual ? (
              <>
                <span className="font-medium">Carrera A:</span>
                <span>{`${actual.nombre} · ${formatShortDate(actual.fechaActual)}`}</span>
              </>
            ) : ancla.elegibles.length > 0 ? (
              // Que haya una A en el mapa no ancla los bloques: lo dice así para
              // no contradecir la pastilla de carreras ni la «A» del mapa (21-dic-2026).
              <span className="font-medium">Anclar bloques a la carrera A</span>
            ) : (
              <span className="text-muted-foreground">Sin carrera A por delante</span>
            )}
            <ChevronDown className="size-3.5" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="start" className="flex w-72 flex-col gap-0.5 p-1.5">
            {ancla.elegibles.length === 0 ? <p className="px-2.5 py-2 text-sm text-muted-foreground">No tiene carreras A por delante.</p> : null}
            {ancla.elegibles.map((c) => (
              <button
                key={c.carreraId}
                type="button"
                aria-pressed={actual?.carreraId === c.carreraId}
                onClick={() => anclar(c.carreraId)}
                className={cn(OPCION, actual?.carreraId === c.carreraId && "bg-muted font-medium")}
              >
                <span className="min-w-0 flex-1 truncate">{c.nombre}</span>
                <span className="tabular-nums text-muted-foreground">{formatShortDate(c.fecha)}</span>
              </button>
            ))}
            {actual ? (
              <button type="button" onClick={() => anclar(null)} className={cn(OPCION, "text-muted-foreground")}>
                Sin carrera A
              </button>
            ) : null}
          </PopoverContent>
        </Popover>
        {ancla.afinamientos.map((c) => (
          <span key={c.carreraId} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-dashed border-border px-3 text-sm">
            <span className="font-semibold">{c.prioridad}</span>
            <span>{c.nombre}</span>
            <span className="tabular-nums text-muted-foreground">{formatShortDate(c.fecha)}</span>
            <Link href={`${ruta}?plan=${ancla.planId}&semana=${c.lunes}`} className="font-medium underline-offset-2 hover:underline foco">
              Añadir afinamiento
            </Link>
          </span>
        ))}
      </div>

      {actual && movida ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-800 dark:bg-amber-950/40">
          <span className="font-medium">
            La carrera A se movió {frasesDeSemanas(movida.semanas)} ({formatShortDate(actual.fechaAnclada)} → {formatShortDate(actual.fechaActual)})
          </span>
          {movida.error ? <span className="text-destructive">{movida.error}</span> : null}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={dejar}>
              Dejarlos donde están
            </Button>
            {movida.vista ? (
              <Button className="min-h-11" disabled={pendiente} onClick={() => setViendo(true)}>
                Mover los bloques {Math.abs(movida.semanas)} {Math.abs(movida.semanas) === 1 ? "semana" : "semanas"}
              </Button>
            ) : null}
          </div>
          {movida.vista ? (
            <MoverBloques
              abierto={viendo}
              onCerrar={() => setViendo(false)}
              planId={ancla.planId}
              semanas={movida.semanas}
              carrera={{ nombre: actual.nombre, de: actual.fechaAnclada, a: actual.fechaActual }}
              vista={movida.vista}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
