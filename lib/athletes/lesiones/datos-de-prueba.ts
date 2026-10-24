/**
 * datos-de-prueba.ts — SOLO DE TESTS: una lesión «sin carrera» con su etapa,
 * un índice del catálogo a nivel 6 (un entreno por disciplina y zona,
 * id = 100·disciplina + zona) y la entrada de `adaptarLasSesiones` con ellos.
 * Lo importan los tests de `por-lesion`, `poner-la-semana`, `duplicar-por-lesion`,
 * `sugeridor-por-lesion` y `validar-pedido`. La app no lo importa.
 */

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import { etapaDesdeEstado, type InjuryStageRow } from "@/lib/athletes/lesiones/etapas";
import type { EntradaDeAdaptarSesiones } from "@/lib/athletes/lesiones/por-lesion";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";

export const HOY = "2026-10-22";
export const DISC = new Map([
  [1, "natacion"],
  [2, "ciclismo"],
  [3, "carrera"],
]);
export const NIVEL = new Map([[6, 60]]);

/** Su catálogo a nivel 6: un entreno por disciplina y zona (id = 100·disc + zona). */
export function indice(extra: Partial<CatalogBlockRow>[] = []): CatalogBlockRow[] {
  const filas: CatalogBlockRow[] = [];
  for (const d of [1, 2, 3]) {
    for (const z of [1, 2, 3, 4, 5]) {
      filas.push({
        workoutId: d * 100 + z,
        disciplineId: d,
        zoneId: d * 10 + z,
        zoneCode: `Z${z}`,
        objectiveId: 1,
        levelId: 60,
        estimatedTss: null,
        targetDurationS: 3600,
        variationIndex: 1,
        familyId: `fam-${d}-${z}`,
      } as CatalogBlockRow);
    }
  }
  return [...filas, ...(extra as CatalogBlockRow[])];
}

export function lesionSinCarrera(over: Partial<AthleteInjuryRow> = {}, etapa: Partial<InjuryStageRow> = {}): AthleteInjuryRow {
  const e = { ...etapaDesdeEstado({ id: "e1", injuryId: "inj", status: "activa", started_on: "2026-10-01", resolved_on: null, restrictions: ["sin:carrera"] }), ...etapa };
  return {
    id: "inj",
    athlete_id: "ana",
    body_zone: "rodilla",
    side: "der",
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    started_on: "2026-10-01",
    resolved_on: null,
    source: "coach",
    created_at: "",
    updated_at: "",
    objetivo_gestion: "mantener_forma",
    etapa_actual_id: "e1",
    etapas: [e],
    ...over,
  };
}

export function entrada(over: Partial<EntradaDeAdaptarSesiones> = {}): EntradaDeAdaptarSesiones {
  return {
    sesiones: [],
    lesiones: [lesionSinCarrera()],
    diasDePiscina: null,
    catalogo: { index: indice(), levelIdByN: NIVEL, discCodigoPorId: DISC, niveles: { carrera: 6, ciclismo: 6, natacion: 6 }, nivelPorDefecto: 6 },
    hoy: HOY,
    ...over,
  };
}

