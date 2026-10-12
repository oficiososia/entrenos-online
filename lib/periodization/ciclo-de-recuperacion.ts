/**
 * ciclo-de-recuperacion.ts — EL CICLO DE RECUPERACIÓN DEL ATLETA y su cascada
 * de resolución. Es el cable entre `athletes.recovery_cycle_weeks` (la ficha),
 * `periodizations.recovery_cycle_weeks_override` (el plan) y el motor
 * (`mesocycle-progression.ts` + el troceado del macro).
 *
 * ── SEMÁNTICA (decisión del entrenador, 2026-08-21, PREGUNTA 6 del diseño D3) ─
 * **N = semanas de CARGA antes de la descarga.** «3» significa el patrón 3+1:
 * tres semanas de carga y una de descarga (ciclo de 4 semanas). Es el MISMO
 * vocabulario que `loading_pattern` (`4+1|3+1|2+1|1+1`) — la alternativa
 * («bloques de 3, la última suave» = 2+1) quedó descartada.
 *
 * ── LA CASCADA (calcada de `doctrina-horizonte.ts::resolverHorizonte`) ───────
 *   plan (`recovery_cycle_weeks_override`)
 *   → atleta, preguntando a `lib/grupos/quien-manda.ts` (el ÚNICO resolvedor
 *     de grupo vs atleta): excepción del atleta → grupo → ficha
 *     (`athletes.recovery_cycle_weeks`)
 *   → doctrina (null = la cadencia por FASE de siempre, `loadingPatternForPhase`)
 * «Si está en un grupo, manda el grupo» (dueño, 12-oct-2026): el override del
 * PLAN sigue por encima porque es lo más específico (este atleta, este plan).
 * Gana el más específico, y el `origen` viaja SIEMPRE con el número: la
 * cabecera del plan escribía «Ciclo recu: 3 sem» certificando un dato que el
 * motor no miraba; ahora escribe el valor QUE EL MOTOR USA y de dónde salió.
 *
 * ── null = COMPORTAMIENTO DE HOY, BIT A BIT ─────────────────────────────────
 * Sin valor resoluble, el motor hace EXACTAMENTE lo de siempre (cadencia por
 * fase: base→4+1, build→3+1, peak→2+1; troceado en bloques de ~4). No hay
 * interruptor porque no hace falta: solo un atleta CON el campo puesto (o un
 * plan con override) nota diferencia alguna. Lo demuestra el test
 * «con ciclo null ⇒ idéntico» de `mesocycle-progression.test.ts`.
 *
 * ── DÓNDE MUERDE (advertencia de la ontología, NUCLEO-PERIODIZACION §1.4) ───
 * En DOS sitios, no en uno:
 *   1. La ONDULACIÓN dentro del bloque (`mesocycleWeekPlan`): dónde caen las
 *      REC. Ver `cicloSemanasDeCarga` en `mesocycle-progression.ts`.
 *   2. El TROCEADO del macro (`buildDefaultMacro` / `proposeMesocycleStructure`):
 *      cuántas semanas conviene dar a cada mesociclo para que los ciclos
 *      quepan ENTEROS (con 3+1, un base de 8 mejor que uno de 7).
 * Alimentar solo el primero volvería el cableado cosmético (D3 §B7-1).
 *
 * Pura (sin imports de servidor) salvo `fetchCicloDeRecuperacion`, que toma un
 * cliente Supabase estructural (mismo patrón `SupabaseLike` que
 * `seed-target-tss-core.ts`) y es FAIL-SOFT: cualquier error ⇒ null ⇒
 * comportamiento de hoy — un fallo de lectura jamás puede inventar un ciclo.
 */

import { quienManda, type GrupoRef } from "@/lib/grupos/quien-manda";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";

/** Rango usable de semanas de carga. La ficha valida 2-8 (`field-actions.ts`);
 *  el motor tolera 1 (patrón 1+1, existe en el vocabulario) por si un override
 *  lo trae. Fuera de [1,8] el valor NO se usa: cae al siguiente nivel. */
export const CICLO_SEMANAS_DE_CARGA_MIN = 1;
export const CICLO_SEMANAS_DE_CARGA_MAX = 8;

/** De dónde salió el número. NUNCA se enseña el número sin el origen
 *  (mismo criterio que `OrigenHorizonte`). Sin valor usable no hay objeto:
 *  el "origen doctrina" del ciclo es `null` (cadencia por fase de siempre).
 *  · `grupo`     — lo decide el grupo del atleta;
 *  · `excepcion` — el atleta está en un grupo pero tiene excepción: su ficha. */
export type OrigenCiclo = "plan" | "atleta" | "grupo" | "excepcion";

export interface CicloDeRecuperacion {
  /** Semanas de CARGA por descarga (N del patrón «N+1»). Entero en [1,8]. */
  semanasDeCarga: number;
  origen: OrigenCiclo;
  /** Nombre del grupo cuando el origen es `grupo` o `excepcion`. */
  grupo?: string;
}

/** Lo que hace falta saber de un plan para resolver su ciclo. */
export interface CicloDePlan {
  recovery_cycle_weeks_override?: number | null;
}

/** Lo que hace falta saber de un atleta para resolver su ciclo. */
export interface CicloDeAtleta {
  recovery_cycle_weeks?: number | null;
}

/** Lo que hace falta saber del grupo del atleta (ver `lib/grupos/pertenencia.ts`). */
export interface CicloDeGrupo {
  grupo: GrupoRef & { recovery_cycle_weeks: number | null };
  excepciones: { ciclo: boolean };
}

/** Un valor solo cuenta si es un entero dentro del rango usable. */
export function esCicloUsable(v: number | null | undefined): v is number {
  return (
    typeof v === "number" &&
    Number.isInteger(v) &&
    v >= CICLO_SEMANAS_DE_CARGA_MIN &&
    v <= CICLO_SEMANAS_DE_CARGA_MAX
  );
}

/**
 * Cascada plan → (excepción → grupo → ficha) → null. `null` = «doctrina por
 * fase» (el motor decide la cadencia con `loadingPatternForPhase`, exactamente
 * como hasta hoy). Sin grupo (`pertenencia` ausente) es la cascada de siempre.
 *
 * OJO: la cabecera del plan hacía `atleta ?? plan` (el atleta pisaba al plan).
 * El orden correcto es el de aquí — el override del PLAN es lo más específico
 * («este atleta, este plan, descarga cada 2») y gana, igual que en la cascada
 * del horizonte.
 */
export function resolverCicloDeRecuperacion(
  plan?: CicloDePlan | null,
  atleta?: CicloDeAtleta | null,
  pertenencia?: CicloDeGrupo | null,
): CicloDeRecuperacion | null {
  const delPlan = plan?.recovery_cycle_weeks_override;
  if (esCicloUsable(delPlan)) return { semanasDeCarga: delPlan, origen: "plan" };

  const r = quienManda<number>({
    grupo: pertenencia?.grupo ?? null,
    excepcion: pertenencia?.excepciones.ciclo ?? false,
    delGrupo: pertenencia?.grupo.recovery_cycle_weeks ?? null,
    deLaFicha: atleta?.recovery_cycle_weeks ?? null,
    usable: esCicloUsable,
  });
  if (r.valor == null) return null;
  if (r.origen === "grupo" || r.origen === "excepcion") {
    return { semanasDeCarga: r.valor, origen: r.origen, grupo: r.grupo?.nombre };
  }
  return { semanasDeCarga: r.valor, origen: "atleta" };
}

/** Cliente Supabase estructural (mismo patrón que `seed-target-tss-core.ts`):
 *  así este módulo no importa nada de servidor y sigue siendo usable en tests
 *  con un mock de dos líneas. */
export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Resuelve el ciclo de un plan leyendo BD (plan + atleta embebido, y la
 * pertenencia a grupo del atleta — `fetchPertenencia`, fail-soft: sin la
 * migración de grupos, como si no tuviera grupo).
 * FAIL-SOFT por contrato: error de lectura, plan inexistente o columnas
 * ausentes ⇒ `null` ⇒ el motor hace lo de siempre. Lo usan los cuatro
 * motores con acceso a BD (`foto-fill-core`, `seed-plan-volume-core`,
 * `seed-target-tss-core`, `assign-catalog-workouts`); los que ya tienen los
 * dos campos en memoria (`fetch-foto-core`, `analysis-queries`) resuelven con
 * `resolverCicloDeRecuperacion` directamente, sin consulta extra.
 */
export async function fetchCicloDeRecuperacion(
  supabase: SupabaseLike,
  periodizationId: string,
): Promise<CicloDeRecuperacion | null> {
  try {
    const { data, error } = await supabase
      .from("periodizations")
      .select("athlete_id, recovery_cycle_weeks_override, athletes!inner ( recovery_cycle_weeks )")
      .eq("id", periodizationId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as {
      athlete_id?: string | null;
      recovery_cycle_weeks_override: number | null;
      athletes: { recovery_cycle_weeks: number | null } | null;
    };
    // El override del plan gana sin preguntar al grupo: ni una consulta más.
    const pertenencia = esCicloUsable(row.recovery_cycle_weeks_override)
      ? null
      : await fetchPertenencia(supabase, row.athlete_id ?? null);
    return resolverCicloDeRecuperacion(
      { recovery_cycle_weeks_override: row.recovery_cycle_weeks_override },
      { recovery_cycle_weeks: row.athletes?.recovery_cycle_weeks ?? null },
      pertenencia,
    );
  } catch {
    return null;
  }
}
