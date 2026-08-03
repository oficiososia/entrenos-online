import "server-only";

import { createClient } from "@/lib/supabase/server";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import {
  parseEquipmentProfile,
  parseRestrictions,
  type AthleteInjuryRow,
  type EngineConstraints,
  type EquipmentProfile,
} from "@/lib/athletes/injuries";

/**
 * injuries-queries.ts — Loader de la FICHA DEPORTIVA (lesiones + material +
 * experiencia por disciplina).
 *
 * Es el `constraints-queries.ts` de la spec (§3.1): UNA query por generación,
 * el resultado se pasa por parámetro a las funciones puras de
 * `lib/athletes/injuries.ts` (mismo patrón que `levelByDiscipline` en
 * `AssignCatalogOptions`).
 *
 * FAIL-SOFT INTEGRAL. Todo lo de aquí puede correr contra una BD donde la
 * migración `20260803160000_athlete_injuries_ficha.sql` todavía NO está
 * aplicada (preview de Vercel, entorno de un compañero, orden de despliegue).
 * En ese caso NADA rompe: se devuelve `available: false` y la ficha del atleta
 * pinta una pista en vez de un 500, y el motor genera exactamente como antes.
 * Es el mismo criterio defensivo que ya usan `assign-catalog-workouts.ts` con
 * `generated_status` (42703) y `roster-queries.ts` con `is_test`.
 */

/** Error de PostgREST/Postgres que significa "la tabla todavía no existe". */
export function isMissingRelationError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  // 42P01 = undefined_table (Postgres). PGRST205 = la tabla no está en la
  // caché de esquema de PostgREST (respuesta típica pre-deploy).
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  return /(relation|table).*(does not exist|not find)/i.test(error.message ?? "");
}

/** True si el error significa "esta pieza de la ficha aún no está desplegada". */
export function isFichaNotDeployedError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  return isMissingRelationError(error) || isMissingColumnError(error);
}

export interface AthleteFichaSnapshot {
  /**
   * `false` = la migración de la ficha no está aplicada en esta BD. La UI
   * muestra una pista y el motor sigue como antes (nada roto).
   */
  available: boolean;
  injuries: AthleteInjuryRow[];
  equipment: EquipmentProfile;
  /** `true` si `athletes.equipment_profile` existe y es legible. */
  equipmentAvailable: boolean;
  /** `discipline_id` → años de experiencia declarados. */
  yearsExperienceByDisciplineId: Map<number, number>;
  /** `true` si `athlete_discipline_levels.years_experience` existe. */
  yearsExperienceAvailable: boolean;
}

const INJURY_COLUMNS =
  "id, athlete_id, body_zone, side, status, severity, title, notes, restrictions, started_on, resolved_on, source, created_at, updated_at";

/**
 * Lesiones del atleta, de la más reciente a la más antigua. `available:false`
 * si la tabla no existe todavía.
 *
 * Orden: las que están EN VIGOR primero (activa → recuperandose → historica) y
 * dentro de cada grupo por fecha de inicio descendente — el coach abre la
 * ficha para ver lo que manda hoy, no el archivo.
 */
export async function fetchAthleteInjuries(
  athleteId: string,
): Promise<{ available: boolean; rows: AthleteInjuryRow[] }> {
  if (!athleteId) return { available: true, rows: [] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athlete_injuries")
    .select(INJURY_COLUMNS)
    .eq("athlete_id", athleteId);

  if (error) {
    if (isFichaNotDeployedError(error)) return { available: false, rows: [] };
    console.error("[fetchAthleteInjuries]", error);
    return { available: true, rows: [] };
  }

  const rows = ((data ?? []) as AthleteInjuryRow[]).map((r) => ({
    ...r,
    restrictions: Array.isArray(r.restrictions) ? r.restrictions : [],
  }));
  return { available: true, rows: sortInjuries(rows) };
}

const STATUS_ORDER: Record<string, number> = { activa: 0, recuperandose: 1, historica: 2 };

/** Orden estable de la ficha: primero lo que manda hoy. Puro (exportado para test). */
export function sortInjuries(rows: readonly AthleteInjuryRow[]): AthleteInjuryRow[] {
  return [...rows].sort((a, b) => {
    const s = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
    if (s !== 0) return s;
    const da = a.started_on ?? a.created_at ?? "";
    const db = b.started_on ?? b.created_at ?? "";
    if (da !== db) return db.localeCompare(da);
    return a.id.localeCompare(b.id);
  });
}

/**
 * `athletes.equipment_profile`. Consulta SEPARADA de `fetchAthleteById` a
 * propósito: si se añadiera a aquel `select` y la columna no existiera, el
 * error tumbaría la ficha ENTERA (nombre, niveles, umbrales…) por un campo
 * accesorio.
 */
export async function fetchAthleteEquipment(
  athleteId: string,
): Promise<{ available: boolean; profile: EquipmentProfile }> {
  if (!athleteId) return { available: true, profile: {} };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athletes")
    .select("equipment_profile")
    .eq("id", athleteId)
    .maybeSingle();

  if (error) {
    if (isFichaNotDeployedError(error)) return { available: false, profile: {} };
    console.error("[fetchAthleteEquipment]", error);
    return { available: true, profile: {} };
  }

  return {
    available: true,
    profile: parseEquipmentProfile((data as { equipment_profile?: unknown } | null)?.equipment_profile),
  };
}

/** `athlete_discipline_levels.years_experience` por `discipline_id`. */
export async function fetchYearsExperience(
  athleteId: string,
): Promise<{ available: boolean; byDisciplineId: Map<number, number> }> {
  const byDisciplineId = new Map<number, number>();
  if (!athleteId) return { available: true, byDisciplineId };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athlete_discipline_levels")
    .select("discipline_id, years_experience")
    .eq("athlete_id", athleteId);

  if (error) {
    if (isFichaNotDeployedError(error)) return { available: false, byDisciplineId };
    console.error("[fetchYearsExperience]", error);
    return { available: true, byDisciplineId };
  }

  for (const row of (data ?? []) as Array<{ discipline_id: number; years_experience: number | null }>) {
    if (row.years_experience != null) byDisciplineId.set(row.discipline_id, row.years_experience);
  }
  return { available: true, byDisciplineId };
}

/** Ficha completa para la página del atleta. Una llamada, tres consultas en paralelo. */
export async function fetchAthleteFicha(athleteId: string): Promise<AthleteFichaSnapshot> {
  const [injuries, equipment, years] = await Promise.all([
    fetchAthleteInjuries(athleteId),
    fetchAthleteEquipment(athleteId),
    fetchYearsExperience(athleteId),
  ]);
  return {
    available: injuries.available,
    injuries: injuries.rows,
    equipment: equipment.profile,
    equipmentAvailable: equipment.available,
    yearsExperienceByDisciplineId: years.byDisciplineId,
    yearsExperienceAvailable: years.available,
  };
}

/**
 * Contrato del motor (`EngineConstraints`) para un atleta. Es el punto de
 * entrada que consumirán el reparto, el scheduler y el selector en F1; en F0
 * lo usa `fillFotoGridCore` solo para AVISAR.
 *
 * Recibe el cliente por parámetro (el motor ya tiene el suyo, y así esta
 * función es testeable con el fake fluent de siempre).
 */
export async function loadEngineConstraints(
  // El cliente de Supabase tiene un tipo enorme con generics: `any` es la
  // convención del repo para los fakes fluent (ver field-actions.ts).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  athleteId: string,
): Promise<{ available: boolean; constraints: EngineConstraints }> {
  const empty = parseRestrictions([], null);
  if (!athleteId) return { available: true, constraints: empty };

  const [injuriesRes, athleteRes] = await Promise.all([
    supabase.from("athlete_injuries").select(INJURY_COLUMNS).eq("athlete_id", athleteId),
    supabase.from("athletes").select("equipment_profile").eq("id", athleteId).maybeSingle(),
  ]);

  if (injuriesRes.error && isFichaNotDeployedError(injuriesRes.error)) {
    return { available: false, constraints: empty };
  }
  if (injuriesRes.error) {
    console.error("[loadEngineConstraints] injuries", injuriesRes.error);
    return { available: true, constraints: empty };
  }

  // El material es opcional: si su columna no está desplegada, se sigue con
  // las lesiones (que son la parte que de verdad recorta el plan).
  let equipment: EquipmentProfile = {};
  if (!athleteRes.error) {
    equipment = parseEquipmentProfile(athleteRes.data?.equipment_profile);
  } else if (!isFichaNotDeployedError(athleteRes.error)) {
    console.error("[loadEngineConstraints] equipment", athleteRes.error);
  }

  const rows = ((injuriesRes.data ?? []) as AthleteInjuryRow[]).map((r) => ({
    ...r,
    restrictions: Array.isArray(r.restrictions) ? r.restrictions : [],
  }));

  return { available: true, constraints: parseRestrictions(rows, equipment) };
}
