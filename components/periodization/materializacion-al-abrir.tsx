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

/**
 * EL AVISO DEL HORIZONTE — «avisa automático, pero no se hace automático sin
 * aviso» (el dueño, Funciona-3).
 *
 * Tras pintar el plan pregunta (solo lectura) qué semanas del horizonte están
 * vacías. Si hay alguna, enseña un recuadro discreto: «Las semanas del 19 y
 * 26 oct están vacías — Rellenar · Ahora no». NADA se escribe hasta pulsar
 * «Rellenar», que pasa por la guarda de las semanas del entrenador del motor
 * y deja «Deshacer» en el toast.
 *
 * «Ahora no» lo silencia PARA ESAS SEMANAS en este navegador
 * (`localStorage`, conveniencia de quien mira): si mañana el conjunto de
 * semanas vacías cambia, el aviso vuelve. Si el almacenamiento falla, el aviso
 * simplemente vuelve a salir: nunca se escribe nada por eso.
 *
 * Solo se monta con el horizonte encendido para el plan (la página lo decide
 * con `horizonteActivoDelPlan`), y la acción lo vuelve a comprobar.
 */
export function MaterializacionAlAbrir({
  periodizationId,
  className,
}: {
  periodizationId: string;
  className?: string;
}) {
  const router = useRouter();
  const [semanas, setSemanas] = React.useState<SemanasDelHorizonte | null>(null);
  const [silenciadas, setSilenciadas] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const claveSilencio = `horizonte-ahora-no:${periodizationId}`;

  React.useEffect(() => {
    let cancelado = false;
    semanasDelHorizontePorRellenar(periodizationId)
      .then((r) => {
        if (cancelado) return;
        let silencio: string | null = null;
        try {
          silencio = window.localStorage.getItem(claveSilencio);
        } catch {
          silencio = null;
        }
        setSilenciadas(silencio);
        setSemanas(r);
      })
      .catch(() => {
        // Mudo a propósito: el aviso es un extra.
      });
    return () => {
      cancelado = true;
    };
  }, [periodizationId, claveSilencio]);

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
    setSilenciadas(clave);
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
      setSemanas({ ids: [], weekStarts: [] });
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

  return (
    <div
      role="status"
      data-testid="materializacion-al-abrir"
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-md border border-border/70 bg-muted/40 px-3 py-2",
        className,
      )}
    >
      <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm leading-snug text-foreground">
        {una ? "La semana" : "Las semanas"} del {fechas} {una ? "está vacía" : "están vacías"}.
      </p>
      <div className="ml-auto flex gap-1.5">
        <Button size="sm" className="h-7" onClick={rellenar} disabled={pending}>
          {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
          Rellenar
        </Button>
        <Button size="sm" variant="ghost" className="h-7" onClick={ahoraNo} disabled={pending}>
          Ahora no
        </Button>
      </div>
    </div>
  );
}
