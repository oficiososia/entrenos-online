"use client";

/**
 * foto-fill-toolbar.tsx — EL MOTOR DE LA FOTO, función en reserva
 * («motor_foto», lib/ajustes/funciones-en-reserva.ts): «Rellenar foto» con su
 * «desde la semana X», «Regenerar», los ajustes del plan (`PlanTuningToolbar`)
 * y el aviso de desfase foto ↔ calendario con su «Actualizar las sesiones».
 *
 * Lo monta SOLO la reserva del plan (`/athletes/[id]/temporada/reserva`,
 * sección `motor_foto`), y solo con la función encendida; las acciones que
 * escriben llevan además su propia puerta en el servidor (foto-actions.ts).
 * Hasta el 16-oct-2026 vivía dentro de `periodization-foto.tsx`, que ya es
 * solo la Foto de lectura.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Sparkles, CalendarClock } from "lucide-react";

import { fraseSemanasDelEntrenador } from "@/lib/periodization/aviso-semanas-del-entrenador";
import { formatShortDate } from "@/lib/periodization/utils";
import type { OpcionesRellenarDesde } from "@/lib/periodization/semanas-del-entrenador";
import { mensajeParaElCoach } from "@/lib/errores";
import {
  fillFotoGrid,
  fetchOpcionesRellenarDesde,
  fetchCalendarDrift,
  resyncCalendarWithFoto,
  type CalendarDriftSummary,
} from "@/app/(app)/periodization/[id]/foto-actions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PlanTuningToolbar } from "@/components/periodization/plan-tuning-toolbar";
import { toastConDeshacer } from "./toast-con-deshacer";

/* ---------- Desfase foto ↔ calendario (PROPONE, no pisa) ---------- */

/**
 * Cuando la foto se mueve DESPUÉS de derivarse el calendario —la Capa 3 de
 * `fillFotoGridCore` se cae dentro de su `try/catch` mudo— el calendario se
 * queda con el reparto anterior y hoy NADIE lo dice: el toast de "Regenerar"
 * habla de semanas y celdas, nunca de sesiones.
 *
 * Este banner es la superficie de ese hueco, y solo eso: AVISA y OFRECE. No
 * rehace nada hasta que el coach pulsa. Al aceptar, el servidor vuelve a
 * detectar el alcance por su cuenta (nunca se fía de estos ids) y re-deriva SOLO
 * las asignaciones que el motor puede demostrar que sembró él
 * (`isEngineSeededAssignment`): lo manual, lo validado y las propuestas de IA
 * aceptadas quedan intactas, como en cualquier otra pasada del motor.
 *
 * La detección vive en lib/periodization/calendar-drift.ts (sello de tiempo de
 * la rejilla contra el de las asignaciones del motor; el porqué de NO comparar
 * zonas está ahí). `refreshKey` lo sube el toolbar tras cada rellenado para que
 * el veredicto se re-lea en el mismo gesto, sin recargar la página.
 */
function CalendarDriftBanner({
  periodizationId,
  refreshKey,
}: {
  periodizationId: string;
  refreshKey: number;
}) {
  const router = useRouter();
  const [drift, setDrift] = React.useState<CalendarDriftSummary | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    let cancelled = false;
    fetchCalendarDrift(periodizationId)
      .then((d) => {
        if (!cancelled) setDrift(d);
      })
      .catch(() => {
        // Sin veredicto no se avisa de nada: el silencio es el fallback seguro.
        if (!cancelled) setDrift(null);
      });
    return () => {
      cancelled = true;
    };
  }, [periodizationId, refreshKey]);

  if (!drift || drift.staleWeeks === 0) return null;

  const accept = () => {
    startTransition(async () => {
      try {
        const r = await resyncCalendarWithFoto({ periodizationId });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        setDrift({ staleWeeks: 0, replaceable: 0, weekStarts: [] });
        router.refresh();
        toast.success(
          `Calendario actualizado: ${r.weeks} ${r.weeks === 1 ? "semana" : "semanas"} · ${r.created} sesiones.`,
        );
      } catch (e) {
        toast.error(mensajeParaElCoach(e, "No he podido actualizar el calendario"));
      }
    });
  };

  const weeksLabel =
    drift.weekStarts.length > 0 && drift.weekStarts.length <= 4
      ? ` (${drift.weekStarts.map(formatShortDate).join(", ")})`
      : "";

  return (
    <div className="w-full rounded-xl border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-700/50 dark:bg-amber-950/30">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
        <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
        El calendario va por detrás de la foto
      </div>
      <p className="text-sm leading-snug text-amber-800/90 dark:text-amber-200/90">
        {drift.staleWeeks === 1 ? "1 semana tiene" : `${drift.staleWeeks} semanas tienen`}{" "}
        sesiones del reparto anterior{weeksLabel} · {drift.replaceable}{" "}
        {drift.replaceable === 1 ? "sesión automática" : "sesiones automáticas"} a rehacer
      </p>
      <div className="mt-2">
        <Button size="sm" onClick={accept} disabled={isPending}>
          {isPending ? "Actualizando…" : "Actualizar las sesiones del calendario"}
        </Button>
      </div>
    </div>
  );
}

/* ---------- Fill toolbar (deterministic zone-grid auto-fill) ---------- */

/**
 * La barra de «Rellenar foto» / «Regenerar» — el paso DETERMINISTA que
 * convierte el esqueleto de semanas en un plan con reparto por zona y horas.
 * La monta la sección «Motor de la Foto» de la reserva del plan.
 */
export function FotoFillToolbar({ periodizationId }: { periodizationId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [confirmOverwrite, setConfirmOverwrite] = React.useState(false);
  /**
   * Sube tras CADA rellenado (con éxito o no): es lo que hace que el veredicto
   * de desfase se vuelva a leer justo después de "Regenerar", que es el momento
   * en el que el coach necesita saber si el calendario le siguió el paso.
   */
  const [driftKey, setDriftKey] = React.useState(0);
  /**
   * «RELLENAR DESDE LA SEMANA X». Las semanas del plan y la propuesta por
   * defecto (la primera sin entrenos tuyos) llegan del servidor; `""` = todo el
   * plan. Si la lectura falla, no hay selector y la barra se comporta como
   * siempre (la guarda del motor sigue protegiendo tus semanas igual).
   * `desdeElegido` recuerda si el coach ya tocó el selector, para que una
   * relectura tras rellenar no le cambie la elección por la propuesta nueva.
   */
  const [opciones, setOpciones] = React.useState<OpcionesRellenarDesde | null>(null);
  const [desde, setDesde] = React.useState("");
  const desdeElegido = React.useRef(false);

  React.useEffect(() => {
    let cancelado = false;
    fetchOpcionesRellenarDesde(periodizationId)
      .then((o) => {
        if (cancelado) return;
        setOpciones(o);
        if (o && !desdeElegido.current) setDesde(o.porDefecto ?? "");
      })
      .catch(() => {
        if (!cancelado) setOpciones(null);
      });
    return () => {
      cancelado = true;
    };
  }, [periodizationId, driftKey]);

  const semanasElegibles = (opciones?.semanas ?? []).filter((s) => !s.vivida);

  const run = (mode: "fill-empty" | "overwrite") => {
    setConfirmOverwrite(false);
    startTransition(async () => {
      try {
        const r = await fillFotoGrid({ periodizationId, mode, desdeSemana: desde || null });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        // El server action ya hace `revalidatePath` (foto-actions.ts), pero
        // eso solo marca la cache para la PRÓXIMA visita: no basta para que
        // ESTA página, ya montada, reciba los props frescos (mismo patrón
        // que el resto de mutaciones de periodización — ver p.ej. el
        // comentario en periodization-voice-drawer.tsx sobre
        // ProposalActionWrapper). router.refresh() es lo que fuerza a Next a
        // re-renderizar la página actual con datos frescos, sin esperar a
        // un F5 manual.
        router.refresh();
        // Lo que el motor NO tocó porque era del entrenador se dice SIEMPRE
        // (semanas-del-entrenador.ts): automático sin rastro sería una sorpresa.
        const suyas = fraseSemanasDelEntrenador(
          r.semanasDelEntrenadorExcluidas,
          r.semanasDelEntrenadorWeekStarts,
        );
        if (r.filledMicrocycles === 0) {
          toast.info(
            "Todas las semanas ya tenían rejilla." + suyas,
          );
        } else {
          // El recuento de celdas es el de las REALMENTE escritas; las que el
          // coach marcó a mano se nombran aparte en vez de esconderse en el
          // total (foto-fill-core: `zoneOverridesPreserved`).
          const preserved = r.zoneOverridesPreserved ?? 0;
          toastConDeshacer(
            `Foto rellenada: ${r.filledMicrocycles} semanas · ${r.cells} celdas.` +
              (preserved > 0
                ? ` ${preserved} celda${preserved === 1 ? "" : "s"} editada${preserved === 1 ? "" : "s"} a mano intacta${preserved === 1 ? "" : "s"}.`
                : "") +
              suyas,
            r.loteId,
            () => {
              router.refresh();
              setDriftKey((k) => k + 1);
            },
          );
        }
      } catch (e) {
        toast.error(mensajeParaElCoach(e, "No he podido rellenar la foto"));
      } finally {
        // Siempre, también tras un fallo: si la Capa 3 se quedó a medias, el
        // desfase que deja es justo lo que hay que enseñar.
        setDriftKey((k) => k + 1);
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <CalendarDriftBanner periodizationId={periodizationId} refreshKey={driftKey} />
      <Button
        size="sm"
        onClick={() => run("fill-empty")}
        disabled={isPending}
        className="gap-1.5"
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        {isPending ? "Rellenando…" : "Rellenar foto"}
      </Button>
      {semanasElegibles.length > 1 ? (
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          desde
          <select
            value={desde}
            onChange={(e) => {
              desdeElegido.current = true;
              setDesde(e.target.value);
            }}
            disabled={isPending}
            aria-label="Rellenar desde la semana"
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
          >
            <option value="">todo el plan</option>
            {semanasElegibles.map((s) => (
              <option key={s.weekStart} value={s.weekStart}>
                {`la semana ${s.numero} · ${formatShortDate(s.weekStart)}${s.delEntrenador ? " (tuya)" : ""}`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        onClick={() => setConfirmOverwrite(true)}
        disabled={isPending}
      >
        Regenerar
      </Button>

      {/* Los tres ajustes del plan (volumen, % por zona y periodización
          inversa) que hasta hoy solo se podían pedir escribiéndole al
          copiloto. Van en su propia fila, debajo de «Rellenar/Regenerar»:
          aquello RELLENA la rejilla, esto la REFORMA. Ver el docblock de
          plan-tuning-toolbar.tsx para por qué la inversa vive aquí. */}
      <div className="w-full">
        <PlanTuningToolbar periodizationId={periodizationId} />
      </div>

      <AlertDialog open={confirmOverwrite} onOpenChange={setConfirmOverwrite}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerar toda la rejilla de zonas</AlertDialogTitle>
            <AlertDialogDescription>
              Se recalcula{" "}
              <strong>
                {desde ? `desde el ${formatShortDate(desde)}` : "todo el plan"}
              </strong>
              . Se conservan: semanas con entrenos tuyos, celdas editadas a mano
              (ámbar) y sesiones por zona escritas a mano. ¿Continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => run("overwrite")}>
              Sí, regenerar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
