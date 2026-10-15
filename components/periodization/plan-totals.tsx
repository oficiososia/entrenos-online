import * as React from "react";
import { Dumbbell } from "lucide-react";

import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { formatDuration } from "@/lib/format";
import type { MesocycleRow } from "@/lib/periodization/queries";
import {
  totalesDeAsignaciones,
  type DisciplinaDeResistencia,
  type TotalDeDisciplina,
} from "@/lib/periodization/totales-por-disciplina";

/**
 * TOTALES DEL PLAN, en horas.
 *
 * ── EL NOMBRE ───────────────────────────────────────────────────────────────
 * Esto se llamaba `WeeklyTotals` y vivía en `weekly-totals.tsx`. **Nunca sumó
 * una semana**: recorre `mesocycles → microcycles → assignments`, o sea la
 * periodización entera, y el propio título en pantalla dice «Totales del plan».
 * Un nombre que dice «semanales» encima de una suma de cuatro meses es una mina:
 * el primero que lo lea por el nombre y no por el cuerpo se llevará el número
 * equivocado a otra pantalla.
 *
 * ── LA UNIDAD: HORAS, NO DISTANCIA (decisión del entrenador, 2026-08-29) ─────
 * Debajo de las horas se pintaba el volumen con `formatVolume`, y en un plan de
 * cuatro meses eso daba **«141km»** de natación. Preguntado por la unidad:
 * *«en horas, no en distancia — un plan de cuatro meses se juzga por horas, no
 * por metros.»* Así que la distancia se va de aquí. (Y de paso desaparece el
 * choque con el cambio de `formatVolume` a metros crudos, que habría escrito
 * «141.000 m» — un número que él no escribe en ningún sitio.)
 *
 * ── Y QUÉ HORAS SON: LAS ASIGNADAS, NO EL PRESUPUESTO ───────────────────────
 * Esto suma lo que hay PUESTO en el calendario, sesión a sesión. NO es el
 * presupuesto del plan —las «horas planeadas» de la Foto—, que es lo que el
 * coach quiere repartir. Los dos números son legítimos y distintos: en «IM
 * ancla» el presupuesto son 306h54' y lo asignado 213h07'. Mientras esta
 * casilla pintaba DISTANCIA no chocaban; desde que las dos hablan de horas, sí,
 * y el que las lee no tiene por qué saber que miden cosas distintas. El panel
 * de Cumplimiento ya lo explica en su cabecera (app/(app)/periodization/[id]/
 * page.tsx) — aquí se dice lo mismo y con las mismas palabras.
 *
 * ── DE QUÉ COLUMNA SALEN ────────────────────────────────────────────────────
 * De `workout_assignments.planned_duration_s` cuando la hay, y solo entonces de
 * `workout_blocks.target_duration_seconds`. La regla y sus cifras están en
 * `lib/workouts/assignment-duration.ts`; aquí se leía SIEMPRE la del catálogo,
 * y por eso esta casilla y el panel de Cumplimiento daban 10h 08' y 9h 16' para
 * la misma semana.
 *
 * ── PERO LAS HORAS NO ESTÁN COMPLETAS, Y ESO SE DICE ─────────────────────────
 * Medido el 2026-08-29 sobre las 2.716 asignaciones de los 26 planes de la base,
 * paginando y contrastado con `count: exact`:
 *
 *     con duración ....... 1.629 (60,0 %)
 *     sin duración ....... 1.087 (40,0 %)
 *     · natación .............. 0 de 725 (0,0 %)   ← ni una
 *     · ciclismo ............ 683 de 952 (71,7 %)
 *     · carrera ............. 946 de 1.039 (91,0 %)
 *
 * No es un hueco de datos: es que **un bloque declara O duración O volumen,
 * nunca las dos** (`sin ninguna = 0` en las 2.716). La natación se mide en
 * metros —lo único cronometrado de una sesión de piscina suelen ser los
 * descansos—, así que `target_duration_seconds` es NULL en los 725 bloques de
 * nado asignados. En los 26 planes, **ni uno** tiene cobertura completa: el peor
 * pierde el 53,5 % de sus sesiones y el mejor el 3,6 %.
 *
 * Consecuencia directa: si estas horas se pintaran a secas, natación diría
 * **0 h** en un plan con 141 km de nado. Por eso aquí NO se suma en silencio:
 * cada disciplina dice cuántas de sus sesiones no aportan horas, y el pie lo
 * repite para el plan entero. Es la regla de la casa —mejor sin medir que mal
 * medido— aplicada donde duele: un cero que parece una medida es peor que un
 * hueco que se declara.
 *
 * **Lo que NO se hace aquí, a propósito**: estimar las horas de natación
 * pasando los metros por el ritmo de la zona. Se puede —`lib/library/
 * tiempo-de-la-sesion.ts` hace justo eso y `level_thresholds` tiene ritmo Z4
 * para los 10 niveles de nado— pero es el ritmo DEL NIVEL, no el del atleta al
 * que está asignado este plan, y ese módulo obliga a acompañarlo de su aviso de
 * procedencia. Meter una estimación sin ese aviso dentro de un total agregado
 * la convertiría en un dato medido. Es una decisión del entrenador, no del
 * código.
 */

interface PlanTotalsProps {
  mesocycles: MesocycleRow[];
}

/** Lo que estos totales pintan de cada disciplina: horas y sesiones (los metros se fueron por decisión del entrenador). */
type DisciplineTotal = Pick<TotalDeDisciplina, "duration" | "sessions" | "sinDuracion">;

interface Totals {
  natacion: DisciplineTotal;
  ciclismo: DisciplineTotal;
  carrera: DisciplineTotal;
}

/**
 * Totales del plan entero, por disciplina: la cuenta única de
 * `lib/periodization/totales-por-disciplina.ts` sobre TODAS las asignaciones
 * del plan, sin los metros (las horas de las tres disciplinas de resistencia,
 * que es lo que juzga esta casilla, y las sesiones de fuerza aparte).
 * `totalSessions` es `sesionesTotales`: la suma de «Real N» de cada semana.
 * Puro y exportado para el test colocado (el componente sólo lo pinta).
 */
export function computePlanTotals(mesocycles: MesocycleRow[]): {
  totals: Totals;
  /** Sesiones de fuerza del plan (no suman horas). */
  fuerza: number;
  /** Todas las sesiones puestas: las tres disciplinas y la fuerza. */
  totalSessions: number;
  /** Asignaciones del plan que no aportan horas, sumadas las tres disciplinas. */
  totalSinDuracion: number;
} {
  const t = totalesDeAsignaciones(
    mesocycles.flatMap((meso) => meso.microcycles.flatMap((mc) => mc.assignments)),
  );
  const de = (d: DisciplinaDeResistencia): DisciplineTotal => ({
    duration: t[d].duration,
    sessions: t[d].sessions,
    sinDuracion: t[d].sinDuracion,
  });
  const totals: Totals = { natacion: de("natacion"), ciclismo: de("ciclismo"), carrera: de("carrera") };
  return { totals, fuerza: t.fuerza.sessions, totalSessions: t.sesionesTotales, totalSinDuracion: t.sinDuracionTotal };
}

/**
 * La segunda línea de la casilla: cuántas sesiones son, y cuántas de ellas no
 * cuentan horas. Exportada porque la frase es la parte delicada y merece test
 * propio — es la que impide que un 0 h se lea como «no entrena».
 */
export function lineaDeSesiones(t: DisciplineTotal): string {
  if (t.sessions === 0) return "0 ses";
  if (t.sinDuracion === 0) return `${t.sessions} ses`;
  // Sin número cuando NO hay ninguna con duración: «74 ses · sin duración» ya
  // dice que ninguna la tiene, y repetir el 74 alarga la línea justo en la
  // casilla más estrecha de las tres.
  if (t.sinDuracion === t.sessions) return `${t.sessions} ses · sin duración`;
  return `${t.sessions} ses · ${t.sinDuracion} sin duración`;
}

export function PlanTotals({ mesocycles }: PlanTotalsProps) {
  // Suma la periodización ENTERA, no una semana. Ver el nombre en la cabecera.
  const { totals, fuerza, totalSessions, totalSinDuracion } =
    computePlanTotals(mesocycles);

  const items: Array<{ code: DisciplineCode } & DisciplineTotal> = [
    { code: "natacion", ...totals.natacion },
    { code: "ciclismo", ...totals.ciclismo },
    { code: "carrera", ...totals.carrera },
  ];

  return (
    <div className="rounded-md border border-border bg-card p-3">
      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Totales del plan
      </p>
      {/* QUÉ ESTÁ SUMANDO ESTA CASILLA, como etiqueta corta — la misma que la
          cabecera del panel de Cumplimiento (app/(app)/periodization/[id]/page.tsx).
          Sin ella, este total y el presupuesto de la Foto se leen como dos
          versiones del mismo número: en «IM ancla» son 213h07' contra 306h54'
          y ninguno está roto. */}
      <p className="mb-2 text-xs text-muted-foreground">
        Horas del plan, no de lo hecho · no son las horas de la Foto
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        {items.map((it) => (
          // `flex-wrap` + `whitespace-nowrap`: con la columna del calendario
          // estrecha, «84 ses · 20 sin duración» no cabe al lado del badge y se
          // partía por la mitad («ninguna con / duración») dejando la casilla a
          // tres alturas distintas. Ahora la línea baja ENTERA debajo del badge
          // y en cuanto hay sitio vuelve a su sitio, a la derecha.
          <div
            key={it.code}
            className="flex flex-wrap items-center justify-between gap-x-2 rounded border border-border bg-background px-2 py-1.5"
          >
            <DisciplineBadge code={it.code} size="sm" />
            <div className="ml-auto flex flex-col items-end">
              <span className="font-mono text-xs tabular-nums text-foreground">
                {formatDuration(it.duration)}
              </span>
              <span
                className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground"
                title={
                  it.sinDuracion > 0
                    ? `${it.sinDuracion} de ${it.sessions} sesiones no tienen duración guardada, así que no suman horas. Pasa con todo lo que se mide en metros: el bloque guarda el volumen o el tiempo, nunca los dos.`
                    : undefined
                }
              >
                {lineaDeSesiones(it)}
              </span>
            </div>
          </div>
        ))}
        <div
          data-totales-fuerza
          className="flex flex-wrap items-center justify-between gap-x-2 rounded border border-border bg-background px-2 py-1.5"
        >
          <span
            className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            role="img"
            aria-label="Fuerza"
          >
            <Dumbbell className="size-3" aria-hidden="true" />
          </span>
          <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">{fuerza} ses</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Total{" "}
        <span className="font-mono tabular-nums text-foreground">
          {totalSessions}
        </span>{" "}
        sesiones planificadas
        {totalSinDuracion > 0 ? (
          <>
            {" · "}
            <span
              className="font-mono tabular-nums text-foreground"
              title="Sus bloques guardan volumen en vez de duración, así que las horas de arriba se quedan cortas. Antes que darte unas horas inventadas, te decimos cuántas faltan."
            >
              {totalSinDuracion}
            </span>{" "}
            sin duración, que no suman horas
          </>
        ) : null}
        .
      </p>
    </div>
  );
}
