"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  rellenarSemanasDelHorizonte,
  semanasDelHorizontePorRellenar,
  type SemanasDelHorizonte,
} from "@/app/(app)/periodization/[id]/materializacion-actions";
import { formatShortDate } from "@/lib/periodization/utils";
import { cn } from "@/lib/utils";
import { toastConDeshacer } from "./toast-con-deshacer";
import { DuplicateWeekDialog, type DuplicateWeekTargetOption } from "./duplicate-week-dialog";

/**
 * EL AVISO DE SEMANAS VACÍAS — «avisa automático, pero no se hace automático
 * sin aviso» (el dueño, Funciona-3). Era `materializacion-al-abrir.tsx`, que
 * solo existía con el horizonte encendido; ahora avisa SIEMPRE que las
 * próximas semanas están vacías, y ofrece lo que hay para llenarlas:
 *
 *  · «Duplicar semana del X → (+1 peldaño)» — abre «Duplicar» ya apuntando a
 *    las semanas vacías, con «Progresar» encendido (reinicia por bloque);
 *  · «Rellenar» — solo con el horizonte encendido para el plan: la máquina pone
 *    esas semanas (pasa por la guarda de las semanas del entrenador y deja
 *    «Deshacer»). Con el horizonte apagado, cada semana vacía tiene su propio
 *    «Rellenar» en su fila de la vista de semanas;
 *  · «Ahora no» — lo silencia PARA ESAS SEMANAS en este navegador
 *    (`localStorage`, conveniencia de quien mira): si el conjunto cambia, el
 *    aviso vuelve. Si el almacenamiento falla, el aviso vuelve a salir.
 *
 * NADA se escribe hasta pulsar. Qué semanas son: con el horizonte encendido,
 * las que dice el servidor (`semanasDelHorizontePorRellenar`, mismas tres
 * condiciones que el motor); apagado, las que la página calcula de lo que ya
 * tiene en memoria (`semanasVaciasPorDelante`, vista-semanas.ts) — el mismo
 * número de semanas por delante que el horizonte.
 */
const sinSuscripcion = () => () => {};

function leerSilencio(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

export function AvisoSemanasVacias({
  periodizationId,
  horizonteActivo,
  vaciasLocales,
  base,
  allMicrocycles,
  className,
}: {
  periodizationId: string;
  /** Horizonte encendido para este plan: «Rellenar» disponible y las semanas las decide el servidor. */
  horizonteActivo: boolean;
  /** Las semanas vacías por delante, calculadas en la página (se usan con el horizonte apagado). */
  vaciasLocales: SemanasDelHorizonte;
  /** La semana con entrenos que se puede duplicar sobre ellas, si la hay. */
  base: { id: string; week_start: string; entrenos: number } | null;
  /** Todas las semanas del plan, para el diálogo de duplicar. */
  allMicrocycles: DuplicateWeekTargetOption[];
  className?: string;
}) {
  const router = useRouter();
  const [delServidor, setDelServidor] = React.useState<SemanasDelHorizonte | null>(null);
  const [pending, startTransition] = React.useTransition();
  const claveSilencio = `horizonte-ahora-no:${periodizationId}`;
  // Lo silenciado en este navegador (null en el servidor: sin desajuste de
  // hidratación), y lo que se silencia en esta visita.
  const silencioGuardado = React.useSyncExternalStore(
    sinSuscripcion,
    () => leerSilencio(claveSilencio),
    () => null,
  );
  const [silenciadaAhora, setSilenciadaAhora] = React.useState<string | null>(null);
  const silenciadas = silenciadaAhora ?? silencioGuardado;

  React.useEffect(() => {
    if (!horizonteActivo) return;
    let cancelado = false;
    semanasDelHorizontePorRellenar(periodizationId)
      .then((r) => {
        if (!cancelado) setDelServidor(r);
      })
      .catch(() => {
        // Mudo a propósito: el aviso es un extra.
      });
    return () => {
      cancelado = true;
    };
  }, [periodizationId, horizonteActivo]);

  const semanas = horizonteActivo ? delServidor : vaciasLocales;
  if (!semanas || semanas.ids.length === 0) return null;
  const clave = [...semanas.ids].sort().join(",");
  if (silenciadas === clave) return null;

  const una = semanas.weekStarts.length === 1;
  const fechas = semanas.weekStarts.map((w) => formatShortDate(w)).join(" y ");

  function ahoraNo() {
    try {
      window.localStorage.setItem(claveSilencio, clave);
    } catch {
      // Sin almacenamiento, el aviso volverá la próxima vez: es lo seguro.
    }
    setSilenciadaAhora(clave);
  }

  function rellenar() {
    if (!semanas) return;
    const ids = semanas.ids;
    startTransition(async () => {
      const r = await rellenarSemanasDelHorizonte(periodizationId, ids);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setDelServidor({ ids: [], weekStarts: [] });
      toastConDeshacer(
        r.weekStarts.length === 0
          ? "Esas semanas ya no estaban vacías: no he tocado nada."
          : `He puesto ${r.created} ${r.created === 1 ? "sesión" : "sesiones"} en ${r.weekStarts.length === 1 ? "la semana" : "las semanas"} del ${r.weekStarts.map((w) => formatShortDate(w)).join(", ")}.`,
        r.loteId,
        () => router.refresh(),
      );
      router.refresh();
    });
  }

  // Duplicar sobre las vacías solo si son SEGUIDAS a partir de la primera (el
  // diálogo pega en N semanas consecutivas).
  const primera = semanas.ids[0]!;
  const iPrimera = allMicrocycles.findIndex((m) => m.id === primera);
  let seguidas = 0;
  for (const id of semanas.ids) {
    if (allMicrocycles[iPrimera + seguidas]?.id === id) seguidas += 1;
    else break;
  }

  return (
    <div
      role="status"
      data-testid="aviso-semanas-vacias"
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2",
        className,
      )}
    >
      <CalendarClock className="size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
      <p className="text-sm leading-snug text-foreground">
        {una ? "La semana" : "Las semanas"} del {fechas} {una ? "está vacía" : "están vacías"}.
        {base ? (
          <span className="text-muted-foreground"> La última con entrenos es la del {formatShortDate(base.week_start)}.</span>
        ) : null}
      </p>
      <div className="ml-auto flex flex-wrap gap-1.5">
        {base && iPrimera >= 0 && seguidas > 0 ? (
          <DuplicateWeekDialog
            sourceMicrocycleId={base.id}
            sourceWeekStart={base.week_start}
            sourceAssignmentsCount={base.entrenos}
            allMicrocycles={allMicrocycles}
            initialTargetId={primera}
            initialCuantas={seguidas}
            initialProgresar
            triggerProminente
            triggerLabel={`Duplicar la del ${formatShortDate(base.week_start)} (+1 peldaño)`}
          />
        ) : null}
        {horizonteActivo ? (
          <Button size="sm" variant="outline" className="h-7 pointer-coarse:h-11" onClick={rellenar} disabled={pending}>
            {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            Rellenar con la máquina
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" className="h-7 pointer-coarse:h-11" onClick={ahoraNo} disabled={pending}>
          Ahora no
        </Button>
      </div>
    </div>
  );
}
