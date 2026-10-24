/**
 * semanas-del-atleta.ts — Lo PURO del MES abierto debajo del mapa de
 * temporada de UN ATLETA (sus semanas apiladas, como el calendario de TP): la
 * forma de lo que viaja de la página (servidor) a la semana editable
 * (cliente), qué semanas del plan caen en el mes (las que se leen enteras) y
 * el armado de los bloques con sus semanas. Sin BD.
 *
 * Cada semana del mes es la fila de siempre
 * (`components/periodization/semana-editable.tsx` + `microcycle-grid.tsx`):
 * lo único propio es de dónde salen los bloques — aquí, de los del mapa
 * (`EstructuraGuardada`), con las semanas y asignaciones que lee
 * `fetchAsignacionesDeSemanas`.
 *
 * Y el mes que CRUZA de temporada (el 1-nov; noviembre abre con la semana del
 * 26-oct, del contenedor anterior): `tramosDelMes` reparte sus semanas entre
 * las de cada plan, para pintar cada tramo con el suyo.
 *
 * Lo llaman `semanas-del-atleta-queries.ts` (la lectura) y
 * `components/periodization/mapa-temporada/mapa-del-atleta.tsx`; lo prueba
 * `semanas-del-atleta.test.ts`.
 */

import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import type { MarcaDelGrupo } from "@/lib/grupos/plan-del-grupo-queries";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import type { SemanaConAsignaciones } from "@/lib/periodization/asignaciones-de-semanas-queries";
import type { BloqueDeSemanas } from "@/lib/periodization/indice-de-semanas";
import type { PeriodizationDataIssue, UserSessionSummary } from "@/lib/periodization/queries";
import type { EscalerasPorCelda } from "@/lib/periodization/trayectoria-escalera";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import type { EstructuraGuardada } from "./cambios-de-bloques";
import type { Volumenes } from "@/lib/strava/volumenes";
import { lunesDelMes } from "./temporada";

/** Lo que la semana editable necesita además de las semanas (ver `ContextoDeSemana`). */
export interface ContextoDeLaSemanaDelAtleta {
  userSessions: UserSessionSummary[];
  athleteZones: AthleteDisciplineZones[];
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  escaleras: EscalerasPorCelda;
  hechoPorAsignacion: Record<string, ActividadHecha>;
  unreadByAssignment: Record<string, number>;
  /** Plan del grupo: la marca de cada sesión que viene del grupo, por id. Ausente = no recibe el de un grupo. */
  grupoPorAsignacion: Record<string, MarcaDelGrupo> | undefined;
}

export type SemanasDelAtleta =
  | {
      estado: "ok";
      planId: string;
      /**
       * El mes (`YYYY-MM`) cuyas semanas del plan vienen ENTERAS (con sus
       * asignaciones). Las demás semanas viajan en esqueleto (id, fecha, tipo;
       * sin asignaciones): para pintar un mes basta con las suyas, y el plan
       * entero pesaba demasiado.
       */
      mes: string;
      /** Los bloques del plan con sus semanas (solo las de `mes` con asignaciones). */
      bloques: BloqueDeSemanas[];
      /** Semanas (`microcycles.id`) que la máquina puede completar: las que tienen objetivos de zona. */
      semanasQueSePuedenCompletar: string[];
      /** Lecturas secundarias que fallaron: lo que se ve puede estar incompleto. */
      dataIssues: PeriodizationDataIssue[];
      /** Niveles del atleta por disciplina. */
      athleteLevels: Record<string, number>;
      contexto: ContextoDeLaSemanaDelAtleta;
      /**
       * LO HECHO de cada semana del mes (por su lunes), para el resumen de la
       * semana frente a lo planificado (`leerLoHechoDeLasSemanas`,
       * lib/strava/volumenes-queries.ts). `error` = no se pudo leer: el
       * resumen dice «—», nunca ceros.
       */
      hecho: { estado: "ok"; porLunes: Record<string, Volumenes> } | { estado: "error"; mensaje: string };
      /** El «hoy» con que se leyó lo hecho (`YYYY-MM-DD`): el de después no existe aún. */
      hoy: string;
    }
  | { estado: "error"; mensaje: string };

/**
 * Los bloques del mapa (`guardado.bloques`) con sus semanas: cada semana en el
 * bloque al que pertenece, por fecha. Un bloque sin semanas sale con la lista
 * vacía; una semana de un bloque que el mapa no tiene se descarta (no se
 * pinta sin saber de qué bloque es).
 */
export function bloquesConSemanas(
  bloques: EstructuraGuardada["bloques"],
  semanas: readonly SemanaConAsignaciones[],
): BloqueDeSemanas[] {
  return bloques.map((b) => ({
    id: b.id,
    start_date: b.inicio,
    end_date: b.fin,
    microcycles: semanas
      .filter((s) => s.mesocycle_id === b.id)
      .map(({ mesocycle_id: _bloque, ...semana }) => {
        void _bloque;
        return semana;
      })
      .sort((a, c) => a.week_start.localeCompare(c.week_start)),
  }));
}

/**
 * Las semanas del plan que salen en el mes (`lunesDelMes`: también las
 * partidas con el mes de al lado): las que se leen ENTERAS, en UNA lectura.
 */
export function semanasDelPlanEnElMes<S extends { lunes: string }>(guardadas: readonly S[], mes: string): S[] {
  const delMes = new Set(lunesDelMes(mes));
  return guardadas.filter((s) => delMes.has(s.lunes));
}

/**
 * Las semanas del plan en esqueleto (de la estructura guardada: id, fecha y
 * tipo, sin asignaciones) con las `leidas` (las del mes abierto, enteras) en
 * su sitio. Lo que el resto de semanas aporta al mes abierto es su nº y su
 * fecha (`indiceDeSemanas`), y para eso basta el esqueleto.
 */
export function semanasEnEsqueleto(
  guardadas: EstructuraGuardada["semanas"],
  leidas: readonly SemanaConAsignaciones[],
): SemanaConAsignaciones[] {
  const enteras = new Map(leidas.map((s) => [s.id, s] as const));
  return guardadas.map(
    (s) =>
      enteras.get(s.id) ?? {
        id: s.id,
        mesocycle_id: s.mesocycle_id,
        week_start: s.lunes,
        notes: null,
        target_tss: null,
        microcycle_type: s.microcycle_type,
        assignments: [],
      },
  );
}

/** Los niveles del mapa (`Partial`) sin las disciplinas que no tienen nivel. */
export function nivelesCompletos(niveles: Partial<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [disciplina, n] of Object.entries(niveles)) {
    if (n != null) out[disciplina] = n;
  }
  return out;
}

/**
 * Las semanas del mes (`lunes`, en orden) en tramos seguidos de la misma
 * fuente: `fuente` = índice en `fuentes` (los lunes que tiene cada plan, el
 * abierto primero) o `null` = ninguno la tiene. PURA.
 */
export function tramosDelMes(
  lunes: readonly string[],
  fuentes: ReadonlyArray<{ has(lunes: string): boolean }>,
): Array<{ fuente: number | null; lunes: string[] }> {
  const out: Array<{ fuente: number | null; lunes: string[] }> = [];
  for (const l of lunes) {
    const i = fuentes.findIndex((f) => f.has(l));
    const fuente = i < 0 ? null : i;
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.fuente === fuente) ultimo.lunes.push(l);
    else out.push({ fuente, lunes: [l] });
  }
  return out;
}
