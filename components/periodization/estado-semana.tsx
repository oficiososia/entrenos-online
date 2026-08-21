/**
 * estado-semana.tsx — Cómo SE VE el estado de una semana (`EstadoSemana`) y el
 * horizonte que lo produce.
 *
 * NO INVENTA LENGUAJE VISUAL. Sigue el precedente que ya existe en la página
 * para "avisar al coach de algo del plan":
 *   - `CalendarDriftBanner` (periodization-foto.tsx) — recuadro ámbar,
 *     título con icono, párrafo que explica y, si procede, una acción.
 *   - `PlanWarnings` (plan-warnings.tsx) — misma banda ámbar, sin severidad
 *     inventada.
 *   - `FotoDataIssuesBanner` — rojo reservado a "esto es un problema de
 *     verdad", no a "esto es información".
 *
 * Y añade UNA distinción nueva, que es el objeto de esta pieza: la semana
 * **Prevista** NO es un aviso. Se pinta en el gris del sistema (`muted`) con
 * borde discontinuo — el lenguaje de "esto todavía no está escrito", no el de
 * "esto está mal". Nada de rojo, nada de "vacío", nada de estado de error.
 *
 * Las palabras NO se escriben aquí: salen todas de
 * `lib/periodization/vocabulario-semanas.ts` (ver `PALABRA_SEMANA_PREVISTA`).
 *
 * La app TUTEA al entrenador y habla de SU atleta en tercera persona.
 */

import * as React from "react";
import { AlertTriangle, CalendarClock, CalendarRange } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Horizonte } from "@/lib/periodization/doctrina-horizonte";
import type { EstadoSemana } from "@/lib/periodization/plan-temporal-state";
import {
  contarEstadosDeSemana,
  describirCuandoEntraEnHorizonte,
  describirHorizonte,
  describirRecuentoSemanas,
  ETIQUETA_ESTADO_SEMANA,
  EXPLICACION_ESTADO_SEMANA,
  TONO_ESTADO_SEMANA,
  type TonoEstadoSemana,
} from "@/lib/periodization/vocabulario-semanas";
import {
  formatHoras,
  type ResumenSemanaPrevista,
} from "@/lib/periodization/resumen-semana-prevista";

/* -------------------------------------------------------------------------- */
/* Distintivo de estado                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Clases por tono. `previsto` deliberadamente SIN color de alerta: es el
 * funcionamiento normal del horizonte.
 */
const CLS_POR_TONO: Record<TonoEstadoSemana, string> = {
  neutro: "border-border bg-muted text-muted-foreground",
  previsto: "border-dashed border-border bg-muted/50 text-muted-foreground",
  aviso:
    "border-amber-300/60 bg-amber-50 text-amber-800 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-300",
  grave:
    "border-red-300/60 bg-red-50 text-red-800 dark:border-red-700/50 dark:bg-red-950/30 dark:text-red-300",
};

/**
 * Distintivo compacto con la palabra del estado. No usa `<Badge>` de ui/ porque
 * necesita el borde discontinuo del tono `previsto`, que no es una variante del
 * componente base; el resto (alto, radio, tipografía) es el mismo.
 */
export function EstadoSemanaBadge({
  estado,
  className,
}: {
  estado: EstadoSemana;
  className?: string;
}) {
  const tono = TONO_ESTADO_SEMANA[estado];
  return (
    <span
      title={EXPLICACION_ESTADO_SEMANA[estado]}
      data-estado={estado}
      data-tono={tono}
      className={cn(
        "inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-4xl border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        CLS_POR_TONO[tono],
        className,
      )}
    >
      {tono === "grave" || tono === "aviso" ? (
        <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
      ) : null}
      {ETIQUETA_ESTADO_SEMANA[estado]}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Las dos anomalías                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Aviso de una de las dos casillas que NO deberían existir
 * (`ESTADOS_SEMANA_ANOMALOS`). Mismo recuadro que `CalendarDriftBanner`, con la
 * escala de color que el resto de la página ya usa: ROJO para `hueco_en_curso`
 * (es la semana que tu atleta está haciendo AHORA y no tiene nada escrito) y
 * ÁMBAR para `hueco_vivido` (ya no se puede arreglar; lo que deja es un hueco
 * en el histórico).
 *
 * No propone acción propia: la que hay —«Generar semana», «Rellenar foto»— ya
 * vive a un palmo, en la misma fila de la semana. Este bloque nombra el
 * problema; no duplica botones.
 */
export function SemanaAnomaliaAviso({
  estado,
  className,
}: {
  estado: Extract<EstadoSemana, "hueco_en_curso" | "hueco_vivido">;
  className?: string;
}) {
  const grave = estado === "hueco_en_curso";
  return (
    <div
      role="status"
      data-estado={estado}
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2",
        grave
          ? "border-red-300/60 bg-red-50 dark:border-red-700/50 dark:bg-red-950/30"
          : "border-amber-300/60 bg-amber-50/70 dark:border-amber-700/50 dark:bg-amber-950/25",
        className,
      )}
    >
      <AlertTriangle
        className={cn(
          "mt-0.5 size-4 shrink-0",
          grave
            ? "text-red-600 dark:text-red-400"
            : "text-amber-600 dark:text-amber-400",
        )}
        aria-hidden="true"
      />
      <p
        className={cn(
          "text-sm leading-snug",
          grave
            ? "text-red-800 dark:text-red-300"
            : "text-amber-800 dark:text-amber-200",
        )}
      >
        <span className="font-medium">{ETIQUETA_ESTADO_SEMANA[estado]}. </span>
        {EXPLICACION_ESTADO_SEMANA[estado]}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La semana PREVISTA                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Lo que se pinta EN LUGAR de siete casillas de día vacías.
 *
 * Enseña lo que la semana SÍ tiene —tipo, horas por disciplina, reparto de
 * zonas— y dice con calma cuándo se le pondrán los entrenos. Es la pieza que
 * evita el riesgo número uno de este cambio: que el coach abra un plan sano y
 * crea que está roto.
 *
 * Si la semana de verdad no tiene NADA (`tieneContenido === false`) no se
 * inventa contenido: se dice sólo lo que se sabe. Prometer volumen que no
 * existe sería la mentira simétrica.
 */
export function SemanaPrevistaPanel({
  resumen,
  offset,
  horizonte,
  className,
}: {
  resumen: ResumenSemanaPrevista;
  /** `offsetSemanas(week_start, today)` — cuántas semanas por delante cae. */
  offset: number;
  horizonte: Horizonte;
  className?: string;
}) {
  const cuando = describirCuandoEntraEnHorizonte(offset, horizonte.semanas);

  return (
    <div
      data-estado="sembrada"
      className={cn(
        "flex flex-col gap-2 rounded-md border border-dashed border-border bg-muted/30 px-3 py-2.5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <EstadoSemanaBadge estado="sembrada" />
        {resumen.tipo ? (
          <span
            className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground"
            title={
              resumen.tipoDerivado
                ? "Tipo de semana derivado por el motor (no guardado a mano)"
                : "Tipo de semana"
            }
          >
            {resumen.tipo}
            {resumen.tipoDerivado ? "*" : ""}
          </span>
        ) : null}
        {resumen.segundosTotales > 0 ? (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {formatHoras(resumen.segundosTotales)} h
          </span>
        ) : null}
      </div>

      {resumen.volumen.length > 0 ? (
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {resumen.volumen.map((v) => (
            <li
              key={v.code}
              className="flex items-baseline gap-1 text-xs text-muted-foreground"
            >
              <span className="text-foreground">{v.label}</span>
              <span className="font-mono tabular-nums text-foreground">
                {formatHoras(v.segundos)}
              </span>
              {v.sesiones != null ? (
                <span className="font-mono tabular-nums">
                  · {v.sesiones} {v.sesiones === 1 ? "sesión" : "sesiones"}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {resumen.zonas.length > 0 ? (
        <ul className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {resumen.zonas.map((z) => (
            <li
              key={z.code}
              className="flex items-baseline gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs tabular-nums text-muted-foreground"
            >
              <span className="text-foreground">{z.code}</span>
              {Math.round(z.pct)}%
            </li>
          ))}
        </ul>
      ) : null}

      <p className="text-xs leading-snug text-muted-foreground">
        {EXPLICACION_ESTADO_SEMANA.sembrada}
        {cuando ? ` ${cuando}.` : ""}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* El horizonte y su origen                                                   */
/* -------------------------------------------------------------------------- */

/**
 * La línea que le dice al coach DE DÓNDE sale el número de semanas y cómo queda
 * repartido su plan: «Entrenos puestos con 2 semanas de antelación (doctrina) ·
 * 38 semanas · 3 con entrenos · 35 previstas».
 *
 * Sólo se monta cuando el horizonte está ENCENDIDO — la página no la pinta si
 * `isHorizonteEnabled()` es false, porque sin horizonte no hay semanas previstas
 * de las que hablar y el plan se comporta exactamente como hoy.
 */
export function HorizonteNota({
  horizonte,
  estados,
  className,
}: {
  horizonte: Horizonte;
  /** Los estados de TODAS las semanas del plan, para el recuento. */
  estados: readonly EstadoSemana[];
  className?: string;
}) {
  const recuento = contarEstadosDeSemana(estados);
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground",
        className,
      )}
    >
      <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{describirHorizonte(horizonte)}</span>
      <span aria-hidden="true">·</span>
      <span className="font-mono tabular-nums">
        {describirRecuentoSemanas(recuento)}
      </span>
    </p>
  );
}

/**
 * Variante mínima para cabeceras estrechas (la Foto): sólo el icono y la frase
 * del horizonte, sin recuento.
 */
export function HorizonteEtiqueta({
  horizonte,
  className,
}: {
  horizonte: Horizonte;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[11px] text-muted-foreground",
        className,
      )}
    >
      <CalendarRange className="size-3.5 shrink-0" aria-hidden="true" />
      {describirHorizonte(horizonte)}
    </span>
  );
}
