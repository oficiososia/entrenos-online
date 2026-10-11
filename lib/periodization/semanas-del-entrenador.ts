/**
 * semanas-del-entrenador.ts — QUÉ SEMANAS SON DEL ENTRENADOR, para que el motor
 * no escriba en ellas.
 *
 * ── EL HUECO QUE CIERRA ─────────────────────────────────────────────────────
 * El modelo del dueño: él pone los entrenos en la semana y los motores ayudan,
 * NUNCA pisan lo suyo. El flujo real: plan vacío → rellena a mano las semanas
 * 1-2 → duplica/progresa → el resto va entrando con «Rellenar foto», un dial,
 * el carácter de un bloque o el horizonte.
 *
 * Hasta este módulo el motor protegía las FILAS del entrenador (no las borraba:
 * `isEngineSeededAssignment`) pero no CONTABA sus SEMANAS: su anti-duplicado
 * solo evitaba el mismo entreno el mismo día. Resultado medido sobre la función
 * real (foto-fill-semanas-del-entrenador.test.ts): una semana con 6 entrenos
 * puestos a mano acababa con 15 — los suyos más la semana entera del motor —, la
 * carga doblada. Lo mismo al mover un dial o el carácter de un bloque, que
 * pasan por el mismo `fillFotoGridCore`.
 *
 * ── LA REGLA ────────────────────────────────────────────────────────────────
 * Una semana es DEL ENTRENADOR si tiene al menos UNA asignación (de cualquier
 * estado) que él puso, movió, duplicó, clonó o aceptó: `is_manual_override =
 * true`, que es la marca que escriben todos esos caminos (assignWorkout,
 * assignSession, moveAssignment, duplicar, clonar, acceptAsCustom y la RPC de
 * aceptar propuestas). Esa semana entera queda FUERA del alcance del motor: ni
 * se borra ni se escribe nada en ella, y el resultado lo cuenta para que la
 * pantalla lo diga («salté 2 semanas tuyas»).
 *
 * Grano SEMANA, no día, a propósito: lo que dobla es la CARGA de la semana. Si
 * el motor rellenara solo los días libres, colocaría su semana completa en
 * menos días y la carga seguiría sumándose a la suya.
 *
 * ── LA EXCEPCIÓN: LA FUERZA DEL MOTOR ───────────────────────────────────────
 * `assignStrengthSessions` también marca `is_manual_override = true` en lo que
 * siembra (para que el borrado de la resistencia no se la lleve). Esa fila NO
 * hace la semana del entrenador: se reconoce por su forma (sin `workout_id`,
 * sin `session_id`, con título de dosis — `isStrengthDoseTitle`), la misma que
 * usa la propia fuerza para no duplicarse.
 *
 * ── SIN LA COLUMNA (migración sin aplicar) ─────────────────────────────────
 * Si `is_manual_override` no existe (42703/PGRST204), cae al criterio de
 * propiedad heredado: lo que el motor no puede demostrar que sembró él
 * (`isEngineSeededAssignment` = false) cuenta como del entrenador. Ante la duda,
 * protegido — el mismo riesgo asimétrico que documenta aquel predicado.
 *
 * ── SI NO SE PUEDE LEER ─────────────────────────────────────────────────────
 * `cargarSemanasDelEntrenador` devuelve error y el llamador NO escribe: rellenar
 * a ciegas sería volver a sumarse encima de su trabajo.
 *
 * Lo usan `assignCatalogWorkouts` (resistencia: el embudo por el que pasan
 * Rellenar/Regenerar, diales, carácter de bloque, objetivo de periodo, el resync
 * del desfase y el horizonte) y `assignStrengthSessions` (fuerza), y la acción
 * de la Foto para proponer «desde qué semana» rellenar.
 */

import { isEngineSeededAssignment, type AssignmentOwnershipFields } from "./assign-catalog-workouts";
import { isStrengthDoseTitle } from "./strength-volume";
import { isMissingColumnError } from "./validation-queue";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Lo que hace falta leer de una asignación para saber si es del entrenador. */
export interface FilaParaAutoria extends AssignmentOwnershipFields {
  microcycle_id: string | null;
}

/** ¿Es la fuerza que siembra el motor (no trabajo del entrenador)? */
export function esFuerzaDelMotor(a: Pick<FilaParaAutoria, "workout_id" | "session_id" | "custom_description">): boolean {
  return a.workout_id == null && (a.session_id ?? null) == null && isStrengthDoseTitle(a.custom_description);
}

/**
 * ¿Esta fila la puso el entrenador? PURA.
 *
 * `is_manual_override === true` → sí (salvo la fuerza del motor).
 * `is_manual_override === false` → no: la escribió el motor.
 * `undefined` (columna sin desplegar) → criterio heredado de propiedad.
 */
export function esFilaDelEntrenador(a: FilaParaAutoria): boolean {
  if (esFuerzaDelMotor(a)) return false;
  if (a.is_manual_override === true) return true;
  if (a.is_manual_override === false) return false;
  return !isEngineSeededAssignment(a);
}

/** Ids de las semanas con al menos una fila del entrenador. PURA. */
export function semanasConFilasDelEntrenador(filas: readonly FilaParaAutoria[]): Set<string> {
  const ids = new Set<string>();
  for (const f of filas) {
    if (f.microcycle_id != null && esFilaDelEntrenador(f)) ids.add(f.microcycle_id);
  }
  return ids;
}

/**
 * Columnas de propiedad SIN `generated_status`/`is_manual_override`: las dos
 * llegaron por migraciones posteriores y el fallback no puede pedir ninguna
 * (mismo criterio que `loadPlannedAssignments` en assign-catalog-workouts.ts).
 */
const SELECT_BASE =
  "microcycle_id, workout_id, session_id, scheduled_time, custom_description, planned_tss, override_warmup_session_id, override_cooldown_session_id";

/**
 * Lee las asignaciones de las semanas dadas (todos los estados) y devuelve las
 * semanas que son del entrenador.
 *
 * TOPE DE 1.000 FILAS DE POSTGREST (`.limit()` no lo levanta y no avisa): con
 * la columna, el filtro `is_manual_override = true` se hace en la BD, así que
 * solo viajan las filas marcadas (las suyas y la fuerza del motor) y por tramos
 * de 50 semanas. Sin la columna hay que traerlas todas para juzgarlas con el
 * criterio heredado, y el tramo baja a 20 semanas.
 */
export async function cargarSemanasDelEntrenador(
  supabase: SupabaseLike,
  microcycleIds: readonly string[],
): Promise<{ ok: true; ids: Set<string> } | { ok: false; error: string }> {
  const ids = new Set<string>();
  if (microcycleIds.length === 0) return { ok: true, ids };

  const leerTramos = async (
    tamano: number,
    leer: (tramo: readonly string[]) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>,
  ): Promise<{ ok: true } | { ok: false; error: { code?: string; message?: string } }> => {
    for (let i = 0; i < microcycleIds.length; i += tamano) {
      const res = await leer(microcycleIds.slice(i, i + tamano));
      if (res.error) return { ok: false, error: res.error };
      for (const id of semanasConFilasDelEntrenador((res.data ?? []) as FilaParaAutoria[])) ids.add(id);
    }
    return { ok: true };
  };

  const conColumna = await leerTramos(50, (tramo) =>
    supabase
      .from("workout_assignments")
      .select(`${SELECT_BASE}, generated_status, is_manual_override`)
      .in("microcycle_id", tramo)
      .eq("is_manual_override", true),
  );
  if (conColumna.ok) return { ok: true, ids };
  if (!isMissingColumnError({ code: conColumna.error.code ?? "", message: conColumna.error.message ?? "" })) {
    return { ok: false, error: conColumna.error.message ?? "No se pudo leer el calendario." };
  }

  ids.clear();
  const sinColumna = await leerTramos(20, (tramo) =>
    supabase.from("workout_assignments").select(SELECT_BASE).in("microcycle_id", tramo),
  );
  if (!sinColumna.ok) return { ok: false, error: sinColumna.error.message ?? "No se pudo leer el calendario." };
  return { ok: true, ids };
}
