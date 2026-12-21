/**
 * Visibilidad de los atletas de prueba (`athletes.is_test`) en la interfaz.
 *
 * La batería de evaluación (`scripts/eval/build-plans.ts` (archivo 2026-10-11-scripts-versionados)) siembra atletas
 * sintéticos marcados `is_test = true` (migración
 * `supabase/migrations/20260717120000_athletes_is_test.sql`). El criterio de
 * producto es SIEMPRE el mismo, lo aplique quien lo aplique:
 *
 *   1. Ocultos por defecto en todo listado, selector y contador.
 *   2. Revelables con `?testAthletes=1` allí donde el coach pueda querer verlos.
 *   3. Nunca se oculta lo que ya está seleccionado (ver `keepRow`): esconder de
 *      golpe el atleta de un plan existente lo rompería en silencio.
 *
 * Este módulo es PURO a propósito (sin `server-only`): lo importan tanto las
 * páginas de servidor como los selectores de cliente, así el nombre del
 * parámetro y la regla de filtrado tienen UNA sola definición.
 * Las consultas viven en `lib/athletes/roster-queries.ts`.
 */

/** Query param que revela los atletas de prueba. Ver `resolveIncludeTestAthletes`. */
export const TEST_ATHLETES_PARAM = "testAthletes";

/** Forma cruda de `searchParams` en las páginas del App Router. */
export type TestVisibilitySearchParams = Record<
  string,
  string | string[] | undefined
>;

/**
 * Cookie que RECUERDA el interruptor entre pantallas (QA ENT-19: el parámetro
 * solo vivía en la URL y se perdía al navegar por el menú). La escribe
 * `TestAthletesToggle`; la lee `leerIncluirAtletasDePrueba` (servidor).
 */
export const TEST_ATHLETES_COOKIE = "testAthletes";

/**
 * La URL manda si trae el parámetro (`1` muestra, cualquier otro valor oculta);
 * sin parámetro, decide la cookie recordada. Puro, para testearlo sin Next.
 */
export function resolveIncludeTestAthletes(
  raw: TestVisibilitySearchParams,
  cookieValue: string | undefined,
): boolean {
  const value = raw[TEST_ATHLETES_PARAM];
  const first = Array.isArray(value) ? value[0] : value;
  if (first !== undefined) return first === "1";
  return cookieValue === "1";
}

/**
 * Quita de `rows` todo lo que pertenezca a un atleta de prueba.
 *
 * @param athleteIdOf  cómo sacar el `athletes.id` de cada fila (una fila puede
 *   ser un atleta, una periodización, una asignación…).
 * @param keepRow  escape hatch para filas que NO deben desaparecer aunque sean
 *   de prueba — típicamente la selección actual de un formulario. Sin él, abrir
 *   un plan de un atleta de prueba vaciaría su selector.
 */
export function hideTestAthletes<T>(
  rows: readonly T[],
  athleteIdOf: (row: T) => string,
  testAthleteIds: ReadonlySet<string>,
  keepRow?: (row: T) => boolean,
): T[] {
  if (testAthleteIds.size === 0) return [...rows];
  return rows.filter(
    (row) => !testAthleteIds.has(athleteIdOf(row)) || (keepRow?.(row) ?? false),
  );
}

/**
 * Los grupos que son SOLO de prueba: tienen atletas y todos son `is_test`
 * («Grupo de prueba» de la batería). Con el interruptor apagado se ocultan
 * como sus atletas; un grupo vacío o con algún atleta real se queda.
 *
 * @param grupoDe  athleteId → group_id de cada pertenencia.
 */
export function gruposSoloDePrueba(
  grupoDe: Readonly<Record<string, string>>,
  testAthleteIds: ReadonlySet<string>,
): Set<string> {
  const conReales = new Set<string>();
  const conPrueba = new Set<string>();
  for (const [athleteId, groupId] of Object.entries(grupoDe)) {
    (testAthleteIds.has(athleteId) ? conPrueba : conReales).add(groupId);
  }
  return new Set([...conPrueba].filter((g) => !conReales.has(g)));
}

/**
 * True si un error de PostgREST/Postgres significa que una columna referenciada
 * no existe (todavía) — SQLSTATE 42703 `undefined_column`, que PostgREST
 * propaga tal cual.
 *
 * Mantiene toda consulta sobre `athletes.is_test` compatible con una base de
 * datos pre-deploy: la migración `20260717120000_athletes_is_test.sql` añade la
 * columna, pero hasta que se aplique de verdad, seleccionar o filtrar por
 * `is_test` falla. Degradar a "sin filtrar" (en vez de lanzar) deja la app
 * usable: si la columna no existe, tampoco hay nada que ocultar.
 */
export function isMissingColumnError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703") return true;
  return /column .*does not exist/i.test(error.message ?? "");
}
