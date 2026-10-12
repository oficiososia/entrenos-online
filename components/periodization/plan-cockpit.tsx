import * as React from "react";

import { cn } from "@/lib/utils";
import {
  BLOCK_MODE_LABELS,
  type BlockMode,
} from "@/lib/periodization/block-modes";
import { formatShortDate } from "@/lib/periodization/utils";
import { ResumenSectionHeading } from "./resumen-section-heading";
import { TabJumpLink } from "./tab-jump-link";
import type {
  CockpitWeekRef,
  HoursKpi,
  PlanCockpit,
} from "@/lib/periodization/plan-cockpit";

/**
 * plan-cockpit.tsx — el "Resumen" del plan.
 *
 * QUÉ CAMBIÓ Y POR QUÉ (rediseño de presentación, ningún dato nuevo ni
 * recalculado):
 *
 * Antes esto eran CINCO fichas idénticas —cada cifra en su cajita con borde y
 * fondo— seguidas de una franja de N tarjetas de mesociclo, también con borde,
 * y de una píldora de metodología, también con borde. Con todo encajonado, todo
 * pesaba lo mismo: la desviación de horas de esta semana (una decisión) se leía
 * igual de fuerte que un contador de avisos a cero. Ésa es la textura de "hecho
 * con IA": la jerarquía la construían los rectángulos, no la tipografía.
 *
 * Ahora hay TRES secciones separadas por aire y por un rótulo, y dentro de cada
 * una manda el tamaño:
 *
 *   1. "Esta semana"  → las dos cifras que mueven una decisión (horas contra su
 *      objetivo, carga contra la semana anterior) en grande y SIN caja, con la
 *      semana y el bloque como encabezado que las hace legibles.
 *   2. "El plan"      → el horizonte hasta el evento dicho en palabras, y el
 *      mapa de bloques como una banda proporcional (el ancho de cada bloque es
 *      su duración) en vez de N tarjetas del mismo tamaño, que mentían sobre la
 *      forma del plan.
 *   3. "Pendiente"    → sólo si hay algo. Un contador a cero no es información.
 *
 * SE QUITÓ el KPI "Avisos": duplicaba la banda ámbar `PlanWarnings`, que se
 * pinta A NIVEL DE PÁGINA justo encima de las pestañas (con los mensajes
 * enteros, no un número) y es visible desde las SEIS (Resumen · Foto ·
 * Calendario · Progresiones · Por validar · Cumplimiento — ver
 * periodization-detail-tabs.tsx). Un contador cuyo texto de apoyo era
 * literalmente "Ver el detalle arriba" es un enlace a algo que ya está en
 * pantalla. Su prop `warningsCount` se retiró con él.
 *
 * Server Component: sin estado. Lo único interactivo es `TabJumpLink` (salto a
 * la pestaña "Por validar" por `replaceState`, sin refetch RSC) y el ancla a los
 * avisos ya no hace falta. Todos los números los computa
 * `lib/periodization/plan-cockpit.ts` (puro y testeado); aquí sólo se pintan.
 */

/* -------------------------------------------------------------------------- */
/* Tono y formateo                                                            */
/* -------------------------------------------------------------------------- */

type Tone = "neutral" | "ok" | "warn";

const TONE_CLS: Record<Tone, string> = {
  neutral: "text-foreground",
  ok: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
};

/** Segundos → "12,5 h" (una décima, es el idioma del coach para el volumen). */
function formatHours(seconds: number): string {
  const hours = seconds / 3600;
  return `${hours.toLocaleString("es-ES", { maximumFractionDigits: 1 })} h`;
}

function formatSignedPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`;
}

function hoursTone(status: HoursKpi["status"]): Tone {
  if (status === "ok") return "ok";
  if (status === "off") return "warn";
  return "neutral";
}

/** El Δ de carga NO es bueno ni malo por sí mismo (una descarga baja a
 *  propósito): sólo se tiñe de ámbar el salto grande hacia arriba, que es el
 *  que puede pasarse de rampa. Todo lo demás, neutro. */
function loadDeltaTone(deltaPct: number): Tone {
  return deltaPct > 15 ? "warn" : "neutral";
}

/**
 * Sólo se dice algo cuando la semana de referencia NO es la actual. Si es la de
 * hoy, rotularla "Semana en curso" bajo un título que ya dice "Esta semana" es
 * ruido; si NO lo es, callarlo haría pasar una semana futura por el presente.
 */
const WEEK_KIND_NOTE: Record<CockpitWeekRef["kind"], string | null> = {
  current: null,
  next: "El plan aún no ha empezado: éstas son las cifras de su primera semana.",
  last: "El plan ya terminó: éstas son las cifras de su última semana.",
};

/* -------------------------------------------------------------------------- */
/* Cifra grande, sin caja                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Una cifra de decisión. La jerarquía es TIPOGRÁFICA, no un rectángulo:
 * etiqueta 12px muted → cifra 30px mono seminegrita → apoyo 12px muted. Es la
 * misma rampa de `components/usage/usage-kpi-card.tsx`, que la revisión de UI
 * señaló como el ejemplo bueno de la app, pero sin la tarjeta alrededor.
 */
function Metric({
  label,
  value,
  delta,
  support,
  tone = "neutral",
}: {
  label: string;
  value: string;
  delta?: { text: string; tone: Tone } | null;
  support?: string | null;
  tone?: Tone;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="flex items-baseline gap-2">
        <span
          className={cn(
            "font-mono text-2xl font-semibold leading-none tabular-nums",
            TONE_CLS[tone],
          )}
        >
          {value}
        </span>
        {delta ? (
          <span
            className={cn(
              "font-mono text-sm font-medium leading-none tabular-nums",
              TONE_CLS[delta.tone],
            )}
          >
            {delta.text}
          </span>
        ) : null}
      </span>
      {support ? (
        <span className="text-xs leading-tight text-muted-foreground">
          {support}
        </span>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Banda de bloques                                                           */
/* -------------------------------------------------------------------------- */

export interface CockpitMesocycle {
  id: string;
  start_date: string;
  end_date: string;
  coach_block_mode: string | null;
  phase: { name: string; color_hex: string };
  weeks: number;
}

/**
 * Modo del bloque, PERO sólo si aporta algo: la fase y el modo se llaman igual
 * muy a menudo ("Descarga · Descarga", "Base · Base"), y repetir la palabra
 * no informa — sólo roba el ancho que
 * necesita el nombre para no partirse en "Desc…".
 */
function blockMode(m: CockpitMesocycle): string | null {
  const label =
    m.coach_block_mode && m.coach_block_mode in BLOCK_MODE_LABELS
      ? BLOCK_MODE_LABELS[m.coach_block_mode as BlockMode]
      : null;
  if (label == null) return null;
  return label.toLowerCase() === m.phase.name.toLowerCase() ? null : label;
}

/**
 * Mapa del plan. Antes eran N tarjetas con borde y ANCHO IGUAL, así que un
 * bloque de 2 semanas ocupaba lo mismo que uno de 6: la franja mentía sobre la
 * forma del plan. Ahora el ancho de cada bloque es proporcional a su duración
 * (`flexGrow: weeks`) y el borde desaparece: lo que separa un bloque del
 * siguiente es el aire y su color de fase, que además ya lleva el dato.
 *
 * La fecha de FIN se cae: es redundante con "empieza el X y dura N semanas", y
 * el siguiente bloque ya dice dónde termina éste.
 */
function PlanBlocks({
  mesocycles,
  highlightId,
}: {
  mesocycles: readonly CockpitMesocycle[];
  highlightId: string | null;
}) {
  if (mesocycles.length === 0) return null;
  return (
    <ol
      aria-label="Bloques del plan"
      // `min-w-0` + `w-full`: sin ellos el `overflow-x-auto` NO llega a actuar.
      // Los hijos de un flex traen `min-width: auto`, así que la banda imponía
      // su ancho mínimo a toda la columna y era la PÁGINA la que se desbordaba
      // a lo ancho en móvil (pasaba ya antes del rediseño, con tarjetas de
      // 8,5rem). Con esto, la banda se recorta y hace scroll ella sola.
      className="flex w-full min-w-0 gap-3 overflow-x-auto pb-1"
    >
      {mesocycles.map((m) => {
        const isCurrent = m.id === highlightId;
        const mode = blockMode(m);
        return (
          <li
            key={m.id}
            className="flex min-w-[6.5rem] shrink-0 basis-0 flex-col gap-1.5"
            style={{ flexGrow: Math.max(1, m.weeks) }}
          >
            {/* El único "borde" que sobrevive aquí lleva dato: la fase. */}
            <span
              className="h-[3px] w-full rounded-full"
              style={{
                backgroundColor: m.phase.color_hex,
                // 0,65 y no 0,4: las fases grises (#94A3B8 Base, #64748B
                // Descarga) se desvanecían hasta no verse, y esta regla es lo
                // ÚNICO que separa un bloque del siguiente.
                opacity: isCurrent ? 1 : 0.65,
              }}
              aria-hidden="true"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex min-w-0 items-baseline gap-1.5">
                <span
                  className={cn(
                    "truncate text-xs",
                    isCurrent
                      ? "font-semibold text-foreground"
                      : "font-medium text-muted-foreground",
                  )}
                >
                  {m.phase.name}
                </span>
                {mode ? (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {mode}
                  </span>
                ) : null}
              </span>
              <span className="truncate font-mono text-xs leading-tight tabular-nums text-muted-foreground">
                {formatShortDate(m.start_date)} · {m.weeks} sem
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* -------------------------------------------------------------------------- */
/* Resumen                                                                    */
/* -------------------------------------------------------------------------- */

interface PlanCockpitPanelProps {
  cockpit: PlanCockpit;
  /** Entrenos GENERADOS pendientes de validar (mismo conteo que el badge). */
  pendingValidationCount: number;
  mesocycles: readonly CockpitMesocycle[];
  currentMesocycleId: string | null;
}

export function PlanCockpitPanel({
  cockpit,
  pendingValidationCount,
  mesocycles,
  currentMesocycleId,
}: PlanCockpitPanelProps) {
  const { week, hours, load, event } = cockpit;

  /* --- Horas de la semana vs su objetivo --------------------------------- */
  const hoursValue = hours.seconds != null ? formatHours(hours.seconds) : "—";
  const hoursSupport =
    hours.targetHours != null
      ? `de ${hours.targetHours.toLocaleString("es-ES", {
          maximumFractionDigits: 1,
        })} h objetivo ${hours.targetSource === "mesocycle" ? "del bloque" : hours.targetSource === "group" ? "del grupo" : "del atleta"}`
      : "Sin horas objetivo declaradas";
  const hoursDelta =
    hours.deviationPct != null
      ? { text: formatSignedPct(hours.deviationPct), tone: hoursTone(hours.status) }
      : null;

  /* --- Carga de la semana vs la anterior --------------------------------- */
  const loadValue =
    load.value != null
      ? load.value.toLocaleString("es-ES", { maximumFractionDigits: 0 })
      : "—";
  const loadDelta =
    load.deltaPct != null
      ? { text: formatSignedPct(load.deltaPct), tone: loadDeltaTone(load.deltaPct) }
      : null;
  const loadSupport =
    load.unit == null
      ? "Sin carga planificada"
      : load.prevValue != null
        ? `anterior ${load.prevValue.toLocaleString("es-ES", {
            maximumFractionDigits: 0,
          })}`
        : "sin semana previa con la que comparar";

  /* --- El bloque al que pertenece la semana de referencia -----------------
     Se busca por la semana, no por "hoy": si el plan no ha empezado, el bloque
     que enmarca las cifras es el de esa primera semana, no el actual. */
  const weekBlock =
    (week ? mesocycles.find((m) => m.id === week.mesocycleId) : null) ?? null;
  const weekBlockMode = weekBlock ? blockMode(weekBlock) : null;
  const weekNote = week ? WEEK_KIND_NOTE[week.kind] : null;

  return (
    // `min-w-0` en toda la columna: ver la nota de `PlanBlocks`. Sin esto, la
    // banda de bloques ensancha la pestaña entera en pantallas estrechas.
    <div className="flex min-w-0 flex-col gap-8">
      {/* ---------------------------------------------------------------- */}
      {/* 1. La semana: lo primero que mira el coach al abrir el plan.      */}
      {/* ---------------------------------------------------------------- */}
      <section aria-labelledby="resumen-semana" className="flex min-w-0 flex-col gap-3">
        <ResumenSectionHeading id="resumen-semana">
          {week?.kind === "current" ? "Esta semana" : "Semana de referencia"}
        </ResumenSectionHeading>

        {week ? (
          <>
            {/* El marco que hace legibles las cifras: qué semana, desde
                cuándo y de qué bloque. Antes esto era una nota de 11px
                DEBAJO de los números; sin él, las cifras no se sabe de qué
                son. */}
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-base font-semibold tracking-tight text-foreground">
                Semana{" "}
                <span className="font-mono tabular-nums">{week.weekNumber}</span>
              </span>
              <span className="font-mono text-sm tabular-nums text-muted-foreground">
                · {formatShortDate(week.weekStart)}
              </span>
              {weekBlock ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  ·
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: weekBlock.phase.color_hex }}
                    aria-hidden="true"
                  />
                  {weekBlock.phase.name}
                  {weekBlockMode ? ` · ${weekBlockMode}` : ""}
                </span>
              ) : null}
            </p>

            {weekNote ? (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                {weekNote}
              </p>
            ) : null}

            {/* Las dos cifras de decisión. Una hairline las separa: son dos,
                pero se leen juntas. No es una caja — es la tinta mínima para
                decir "aquí acaba una y empieza la otra". */}
            <div className="mt-1 flex min-w-0 flex-col gap-5 sm:flex-row sm:gap-0">
              <div className="sm:min-w-0 sm:flex-1 sm:pr-8">
                <Metric
                  label="Horas planificadas"
                  value={hoursValue}
                  delta={hoursDelta}
                  support={hoursSupport}
                  tone={hoursTone(hours.status)}
                />
              </div>
              <div className="sm:min-w-0 sm:flex-1 sm:border-l sm:border-border sm:pl-8">
                <Metric
                  label={load.unit ? `Carga (${load.unit})` : "Carga"}
                  value={loadValue}
                  delta={loadDelta}
                  support={loadSupport}
                />
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Este plan todavía no tiene foto, así que no hay horas ni carga que
            mostrar.
          </p>
        )}
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 2. El plan: horizonte + mapa de bloques.                          */}
      {/* ---------------------------------------------------------------- */}
      <section aria-labelledby="resumen-plan" className="flex min-w-0 flex-col gap-3">
        <ResumenSectionHeading id="resumen-plan">El plan</ResumenSectionHeading>

        {/* "Al evento" ya no es un número en una caja: es una frase. Es lo que
            de verdad significa —dónde estamos del camino— y se lee de un
            vistazo sin traducir un "8 sem" suelto. */}
        {event ? (
          <div className="flex flex-col gap-1">
            {/* El evento de la cabina puede NO ser el de ESTE plan: sin
                vinculado, `resolveCockpitEvent` cae a la próxima carrera A del
                ATLETA (plan-cockpit.ts). Es útil —el coach quiere saberlo—,
                pero se pintaba EXACTAMENTE igual que el evento del plan, así
                que un plan SIN objetivo leía "Faltan 8 semanas para X" y
                parecía anclado a la carrera de otra periodización. El dato
                `isLinked` ya existía; lo que faltaba era decirlo. */}
            {!event.isLinked ? (
              <p className="text-sm text-muted-foreground">
                Este plan{" "}
                <span className="font-medium text-foreground">
                  no tiene evento objetivo
                </span>
                . Como referencia, la próxima carrera A del atleta:
              </p>
            ) : null}
            {event.isPast ? (
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{event.name}</span>{" "}
                ya se disputó · {formatShortDate(event.eventDate)} · prioridad{" "}
                {event.priority}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                <span className="text-foreground">
                  {event.weeks <= 0 ? (
                    "El evento es esta semana:"
                  ) : (
                    <>
                      Falta{event.weeks === 1 ? "" : "n"}{" "}
                      <span className="font-mono font-semibold tabular-nums">
                        {event.weeks}
                      </span>{" "}
                      semana{event.weeks === 1 ? "" : "s"} para
                    </>
                  )}{" "}
                  <span className="font-medium">{event.name}</span>
                </span>{" "}
                · {formatShortDate(event.eventDate)} · prioridad {event.priority}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Sin evento objetivo vinculado a este plan.
          </p>
        )}

        <PlanBlocks
          mesocycles={mesocycles}
          highlightId={weekBlock?.id ?? currentMesocycleId}
        />
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* 3. Pendiente: SÓLO si hay algo. Un cero no es información.        */}
      {/* ---------------------------------------------------------------- */}
      {pendingValidationCount > 0 ? (
        <section
          aria-labelledby="resumen-pendiente"
          className="flex flex-col gap-2"
        >
          <ResumenSectionHeading id="resumen-pendiente">
            Pendiente
          </ResumenSectionHeading>
          {/* Aquí SÍ sobrevive un borde, y sólo aquí: no es decoración, es una
              llamada a la acción. Una regla lateral, no una caja. */}
          <p className="border-l-2 border-amber-500/60 py-0.5 pl-3 text-sm text-muted-foreground">
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {pendingValidationCount.toLocaleString("es-ES")}
            </span>{" "}
            entreno{pendingValidationCount === 1 ? "" : "s"} generado
            {pendingValidationCount === 1 ? "" : "s"} espera
            {pendingValidationCount === 1 ? "" : "n"} tu validación.{" "}
            <TabJumpLink tab="porValidar">Revisarlos</TabJumpLink>
          </p>
        </section>
      ) : null}
    </div>
  );
}
