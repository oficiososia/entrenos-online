"use client";

/**
 * LAS COMPROBACIONES, PINTADAS. El eslabón que faltaba.
 *
 * `lib/library/warmup-checks.ts` y `lib/ai/swim/warmup-understanding.ts` llevan
 * meses devolviendo comprobaciones con su veredicto Y su número medido, y hasta
 * hoy **ningún componente del repo las dibujaba** (`grep -rl "comprobaciones"
 * components/` → 0 resultados). Un aviso que no sube a pantalla es un aviso que
 * no existe: esta lista es lo que lo convierte en producto.
 *
 * ── LOS TRES ESTADOS, Y POR QUÉ SON TRES Y NO DOS ────────────────────────────
 * El tipo `Comprobacion` trae `estado` ("ok" | "aviso" | "no_aplica") Y `dura`
 * (¿es regla INNEGOCIABLE?). Las dos juntas dan la distinción que el entrenador
 * necesita ver de un vistazo:
 *  · ok                  → ✔ pasa.
 *  · aviso + dura        → RECHAZADA. Doctrina suya rota; bloquea el guardado.
 *  · aviso + no dura     → aviso. Es FORMA (la banda de tamaño), y él la rompe
 *                          cuando quiere: se informa y no se veta.
 *  · no_aplica           → no se ha podido juzgar. Se ESCRIBE, no se esconde:
 *                          un hueco se lee como "cumple" y no es lo mismo.
 *
 * El `detalle` se pinta SIEMPRE y entero. Es donde vive el número medido y la
 * procedencia de la banda; recortarlo dejaría el veredicto sin su prueba.
 */

import * as React from "react";
import { AlertTriangle, Check, Minus, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * La forma común de `Comprobacion` (`warmup-checks`) y `ComprobacionLectura`
 * (`warmup-understanding`). `dura` solo la trae la primera: cuando falta, la
 * comprobación es de LECTURA y nunca bloquea nada.
 */
export interface ComprobacionPintable {
  id: string;
  estado: "ok" | "aviso" | "no_aplica";
  titulo: string;
  detalle: string;
  dura?: boolean;
}

export type VeredictoPintado = "ok" | "rechazada" | "aviso" | "no_aplica";

/** El veredicto visible = estado × dureza. Es la regla de arriba, en código. */
export function veredictoDe(c: ComprobacionPintable): VeredictoPintado {
  if (c.estado === "ok") return "ok";
  if (c.estado === "no_aplica") return "no_aplica";
  return c.dura ? "rechazada" : "aviso";
}

/** ¿Alguna comprobación rompe una regla INNEGOCIABLE? Lo que bloquea guardar. */
export function hayRechazadas(cs: readonly ComprobacionPintable[]): boolean {
  return cs.some((c) => veredictoDe(c) === "rechazada");
}

const ESTILO: Record<
  VeredictoPintado,
  { icono: typeof Check; clase: string; etiqueta: string }
> = {
  ok: {
    icono: Check,
    clase: "text-emerald-700 dark:text-emerald-400",
    etiqueta: "cumple",
  },
  rechazada: {
    icono: ShieldAlert,
    clase: "text-destructive",
    etiqueta: "rechazada",
  },
  aviso: {
    icono: AlertTriangle,
    clase: "text-amber-700 dark:text-amber-500",
    etiqueta: "aviso",
  },
  no_aplica: {
    icono: Minus,
    clase: "text-muted-foreground",
    etiqueta: "no se puede juzgar",
  },
};

export function WarmupChecksList({
  comprobaciones,
  titulo,
  className,
}: {
  comprobaciones: readonly ComprobacionPintable[];
  titulo?: string;
  className?: string;
}) {
  if (comprobaciones.length === 0) {
    // Ni una comprobación es un dato, no un vacío: se dice.
    return (
      <p className={cn("text-[11px] italic text-muted-foreground", className)}>
        No se ha ejecutado ninguna comprobación sobre esto.
      </p>
    );
  }

  return (
    <div className={className}>
      {titulo ? (
        <p className="mb-1 text-[11px] font-medium text-muted-foreground">{titulo}</p>
      ) : null}
      <ul className="space-y-1">
        {comprobaciones.map((c) => {
          const v = veredictoDe(c);
          const { icono: Icono, clase, etiqueta } = ESTILO[v];
          return (
            <li
              key={c.id}
              data-veredicto={v}
              className={cn(
                "flex items-start gap-1.5 rounded border px-2 py-1",
                v === "rechazada"
                  ? "border-destructive/40 bg-destructive/5"
                  : "border-border/60 bg-background",
              )}
            >
              <Icono className={cn("mt-0.5 size-3 shrink-0", clase)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] leading-snug">
                  <span className={cn("font-medium", clase)}>{c.titulo}</span>
                  {/* La dureza se DICE. Es lo que separa "no me gusta" de "no
                      puede ser", y es la diferencia entre avisar y bloquear. */}
                  {c.dura ? (
                    <span
                      className="ml-1.5 rounded bg-muted px-1 py-px text-[9px] font-medium uppercase tracking-wide text-muted-foreground"
                      title="Regla INNEGOCIABLE de su doctrina: si falla, no se guarda."
                    >
                      innegociable
                    </span>
                  ) : null}
                  <span className="sr-only"> — {etiqueta}</span>
                </p>
                {/* El detalle lleva el NÚMERO medido y la procedencia. Entero. */}
                <p className="text-[10px] leading-relaxed text-muted-foreground">{c.detalle}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos sueltos (los `warnings: string[]` que viajan aparte)                 */
/* -------------------------------------------------------------------------- */

/**
 * Los avisos en texto plano. Van SIEMPRE abiertos, no dentro de un `<details>`:
 * aquí viaja la procedencia del tamaño ("el número lo puso el sistema, no tú"),
 * y esconderlo tras un clic es lo mismo que no decirlo.
 */
export function WarmupAvisos({
  avisos,
  className,
}: {
  avisos: readonly string[];
  className?: string;
}) {
  if (avisos.length === 0) return null;
  return (
    <ul
      className={cn(
        "space-y-1 rounded border border-amber-500/30 bg-amber-500/5 px-2 py-1.5",
        className,
      )}
    >
      {avisos.map((a, i) => (
        <li
          key={i}
          className="flex items-start gap-1.5 text-[10px] leading-relaxed text-amber-700 dark:text-amber-500"
        >
          <AlertTriangle className="mt-0.5 size-2.5 shrink-0" aria-hidden />
          <span>{a}</span>
        </li>
      ))}
    </ul>
  );
}
