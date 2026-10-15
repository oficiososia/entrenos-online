/**
 * semanas-del-atleta.ts — Lo PURO de la semana abierta debajo del mapa de
 * temporada de UN ATLETA: la forma de lo que viaja de la página (servidor) a
 * la semana editable (cliente) y el armado de los bloques con sus semanas.
 * Sin BD.
 *
 * La semana que se abre es la MISMA que la de la vista de semanas de
 * `/periodization/[id]` (`components/periodization/semana-editable.tsx`): lo
 * único que cambia es de dónde salen los bloques — aquí, de los del mapa
 * (`EstructuraGuardada`), con las semanas y asignaciones que lee
 * `fetchAsignacionesDeSemanas`.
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
       * El lunes de la semana que viene ENTERA (con sus asignaciones). Las demás
       * semanas viajan en esqueleto (id, fecha, tipo; sin asignaciones): para
       * pintar una semana basta con ella, y el plan entero pesaba demasiado.
       * `null` = ninguna (el plan no tiene la semana pedida).
       */
      abierta: string | null;
      /** Los bloques del plan con sus semanas (solo `abierta` con asignaciones). */
      bloques: BloqueDeSemanas[];
      /** Semanas (`microcycles.id`) que la máquina puede completar: las que tienen objetivos de zona. */
      semanasQueSePuedenCompletar: string[];
      /** Lecturas secundarias que fallaron: lo que se ve puede estar incompleto. */
      dataIssues: PeriodizationDataIssue[];
      /** Niveles del atleta por disciplina. */
      athleteLevels: Record<string, number>;
      contexto: ContextoDeLaSemanaDelAtleta;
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
 * Las semanas del plan en esqueleto (de la estructura guardada: id, fecha y
 * tipo, sin asignaciones) con las `leidas` (la semana abierta, entera) en su
 * sitio. Lo que el resto de semanas aporta a la semana abierta es su nº y su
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
