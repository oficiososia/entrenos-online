"use client";

/**
 * period-objective-pending.tsx — las propuestas de objetivo que se quedaron en
 * el aire, con su botón de aceptar.
 *
 * EL AGUJERO QUE TAPA: `set_period_objective` INSERTA la fila en
 * `period_objectives` con status 'proposed' ANTES de enseñar la card en el
 * chat. Si el coach cerraba el hilo sin responder, esa fila se quedaba ahí sin
 * que ninguna pantalla la mirara — la única consulta que existía
 * (`fetchActivePeriodObjectives`) filtra por 'accepted'. La propuesta existía
 * en la base y era invisible. Aquí vuelven a aparecer.
 *
 * EL PREVIEW NO ES UNA APROXIMACIÓN: el antes→después sale de
 * `aplicarDeltaDeObjetivo`, la MISMA función que usa `acceptPeriodObjective`
 * para escribir. Con el suelo aeróbico correcto — sólo Z1/Z2 — que es el
 * arreglo de hoy: hasta esta mañana aceptar un objetivo subía TODAS las zonas
 * al 2% y resucitaba VO₂ y anaeróbico que nadie había prescrito. Pulsar
 * «Aceptar» aquí ejercita ese camino arreglado.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import {
  acceptPeriodObjective,
  discardPeriodObjective,
  fetchPendingPeriodObjectives,
  type PendingPeriodObjective,
} from "@/app/(app)/periodization/[id]/period-objective-actions";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

const DISCIPLINA: Record<string, string> = {
  swim: "Natación",
  bike: "Ciclismo",
  run: "Carrera",
};

const CONFIANZA: Record<string, string> = {
  alta: "Confianza alta",
  moderada: "Confianza moderada",
  baja: "Confianza baja",
};

const CONFIANZA_CLASE: Record<string, string> = {
  alta: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  moderada: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  baja: "border-destructive/30 bg-destructive/10 text-destructive",
};

const ZONAS: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

function esZona(code: string): code is ZoneCode {
  return (ZONAS as string[]).includes(code);
}

function FilaDeZona({ zona, antes, despues }: { zona: string; antes: number; despues: number }) {
  const a = Math.round(antes);
  const d = Math.round(despues);
  const cambia = a !== d;
  const sube = d > a;
  return (
    <div className="flex items-center gap-2 text-xs">
      {esZona(zona) ? (
        <ZoneBadge code={zona} size="sm" className="shrink-0" />
      ) : (
        <span className="shrink-0 font-mono text-xs text-muted-foreground">{zona}</span>
      )}
      <span className="tabular-nums text-muted-foreground">{a}%</span>
      <span aria-hidden>→</span>
      <span
        className={cn(
          "font-semibold tabular-nums",
          cambia
            ? sube
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-amber-600 dark:text-amber-400"
            : "text-foreground",
        )}
      >
        {d}%
      </span>
    </div>
  );
}

function Propuesta({
  propuesta,
  periodizationId,
  onResuelta,
}: {
  propuesta: PendingPeriodObjective;
  periodizationId: string;
  onResuelta: () => void;
}) {
  const router = useRouter();
  const [trabajando, setTrabajando] = React.useState<"aceptar" | "descartar" | null>(null);

  const zonas = React.useMemo(
    () =>
      [...new Set([...Object.keys(propuesta.zoneBefore), ...Object.keys(propuesta.zoneAfter)])]
        .sort()
        .filter((z) => (propuesta.zoneBefore[z] ?? 0) > 0 || (propuesta.zoneAfter[z] ?? 0) > 0),
    [propuesta],
  );

  const aceptar = () => {
    setTrabajando("aceptar");
    void acceptPeriodObjective({ objectiveId: propuesta.id, periodizationId }).then((r) => {
      setTrabajando(null);
      if (r.ok) {
        toast.success(
          r.microcyclesLocked && r.microcyclesLocked > 0
            ? `Objetivo aplicado. ${r.microcyclesLocked} semana(s) editadas a mano se han dejado intactas.`
            : "Objetivo aplicado. La foto se ha recalculado.",
        );
        onResuelta();
        router.refresh();
      } else {
        toast.error(r.error);
      }
    });
  };

  const descartar = () => {
    setTrabajando("descartar");
    void discardPeriodObjective({ objectiveId: propuesta.id, periodizationId }).then((r) => {
      setTrabajando(null);
      if (r.ok) {
        toast.success("Propuesta descartada. El texto se conserva como nota.");
        onResuelta();
      } else {
        toast.error(r.error);
      }
    });
  };

  const sinReparto = zonas.length === 0;

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-foreground">
          {DISCIPLINA[propuesta.discipline] ?? propuesta.discipline}
        </span>
        <span className="text-xs text-muted-foreground">
          semanas {propuesta.week_from}–{propuesta.week_to}
        </span>
        {propuesta.confidence ? (
          <Badge
            variant="outline"
            className={cn("text-xs", CONFIANZA_CLASE[propuesta.confidence] ?? "")}
          >
            {CONFIANZA[propuesta.confidence] ?? propuesta.confidence}
          </Badge>
        ) : null}
        {propuesta.volume_delta_pct ? (
          <Badge variant="outline" className="text-xs tabular-nums">
            Volumen {propuesta.volume_delta_pct > 0 ? "+" : ""}
            {propuesta.volume_delta_pct}%
          </Badge>
        ) : null}
      </div>

      <p className="text-sm text-foreground">«{propuesta.free_text}»</p>

      {propuesta.rationale ? (
        <p className="rounded bg-muted px-2.5 py-1.5 text-xs italic text-muted-foreground">
          {propuesta.rationale}
        </p>
      ) : null}

      {sinReparto ? (
        <p className="text-xs text-muted-foreground">
          Estas semanas todavía no tienen repartido el % por zona, así que no podemos
          enseñarte el antes y el después. Rellena la foto primero si quieres verlo.
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Qué le pasa al % por zona
          </span>
          {zonas.map((z) => (
            <FilaDeZona
              key={z}
              zona={z}
              antes={propuesta.zoneBefore[z] ?? 0}
              despues={propuesta.zoneAfter[z] ?? 0}
            />
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Afecta a {propuesta.weeksAffected}{" "}
        {propuesta.weeksAffected === 1 ? "semana" : "semanas"}
        {propuesta.weeksLocked > 0
          ? `, de las que ${propuesta.weeksLocked} están editadas a mano y no se tocan`
          : ""}
        . Para deshacerlo tendrías que ir semana a semana o volver a mover los diales.
      </p>

      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={descartar}
          disabled={trabajando !== null}
          className="gap-1.5"
        >
          {trabajando === "descartar" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <X className="size-3.5" aria-hidden />
          )}
          Descartar
        </Button>
        <Button size="sm" onClick={aceptar} disabled={trabajando !== null} className="gap-1.5">
          {trabajando === "aceptar" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Check className="size-3.5" aria-hidden />
          )}
          Aplicar el objetivo
        </Button>
      </div>
    </li>
  );
}

export interface PeriodObjectivePendingProps {
  periodizationId: string;
}

export function PeriodObjectivePending({ periodizationId }: PeriodObjectivePendingProps) {
  const [pendientes, setPendientes] = React.useState<PendingPeriodObjective[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const recargar = React.useCallback(() => {
    void fetchPendingPeriodObjectives(periodizationId)
      .then((r) => {
        if (r.ok) {
          setPendientes(r.pendientes);
          setError(null);
        } else {
          setPendientes(null);
          // También por la puerta: `r.error` viene de la action y puede traer
          // el mensaje crudo de PostgREST («permission denied for table
          // period_objectives»). Antes el JSX le pegaba delante una frase en
          // español y el inglés se quedaba pegado detrás.
          setError(mensajeParaElCoach(r.error, "No hemos podido leer las propuestas pendientes"));
        }
      })
      .catch((e: unknown) => {
        // Un fallo NO puede acabar pareciendo "no hay propuestas": son cosas
        // distintas y solo una de las dos deja trabajo por hacer.
        setPendientes(null);
        // El «qué intentabas» es el que ya decía la pantalla, palabra por
        // palabra: ahora viaja DENTRO del mensaje en vez de estar pegado en el
        // JSX, que era lo que hacía que se dijera dos veces.
        setError(mensajeParaElCoach(e, "No hemos podido leer las propuestas pendientes"));
      });
  }, [periodizationId]);

  React.useEffect(() => {
    recargar();
  }, [recargar]);

  // Sin nada pendiente esta sección no existe: no hay por qué ocupar sitio con
  // un cajón vacío en una pantalla que ya es larga.
  if (!error && (pendientes === null || pendientes.length === 0)) return null;

  return (
    <section
      aria-labelledby="objetivos-pendientes"
      className="flex flex-col gap-3 rounded-md border border-primary/30 bg-primary/5 p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="objetivos-pendientes" className="text-sm font-semibold text-foreground">
          Propuestas de objetivo sin responder
        </h2>
        <p className="text-xs text-muted-foreground">
          Objetivos que le pediste al copiloto y quedaron a medias. Aquí puedes aplicarlos o
          descartarlos sin volver al chat. Nada se ha escrito todavía.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
          {/*
            Sin prefijo aquí: el texto ya viene con el suyo desde la puerta
            (`mensajeParaElCoach(e, "No he podido cargar…")`). Cuando se
            cablearon los dos a la vez salía la frase repetida —«No hemos
            podido leer las propuestas pendientes: No he podido cargar las
            propuestas pendientes. …»—, que es el precio de tener el contexto
            en dos sitios. Manda el de la puerta, que viaja con el mensaje.
          */}
          {error}
        </p>
      ) : null}

      {pendientes && pendientes.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {pendientes.map((p) => (
            <Propuesta
              key={p.id}
              propuesta={p}
              periodizationId={periodizationId}
              onResuelta={recargar}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
