/**
 * Lecturas de la ficha deportiva del atleta (lesiones, material, años de
 * experiencia) y carga de las restricciones que consume el motor al generar.
 * Falla en blando si la migración de la ficha no está aplicada (detalle abajo).
 *
 * Lo llaman `app/(app)/athletes/[id]/page.tsx`,
 * `app/(app)/athletes/[id]/injuries-actions.ts`,
 * `lib/periodization/calendar-drift.ts` y, para el copiloto, `lib/ai/tools.ts`
 * (`fichaDeportivaParaPrompt`).
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  bloqueDeDatosDelAtleta,
  limpiarTextoDelAtletaONull,
  TOPE_NOMBRE_DEL_ATLETA,
} from "@/lib/ai/datos-del-atleta";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import { leerPiscinaNatacion } from "@/lib/athletes/piscina-natacion-queries";
import { materialQueRige } from "@/lib/grupos/material-del-grupo";
import { leerMaterialDelGrupoDelAtleta } from "@/lib/grupos/material-del-grupo-queries";
import {
  describeFichaForPrompt,
  parseEquipmentProfile,
  parseRestrictions,
  type AthleteInjuryRow,
  type CuandoRige,
  type EngineConstraints,
  type EquipmentProfile,
} from "@/lib/athletes/injuries";
import { COLUMNAS_DE_ETAPA, ordenadas, type InjuryStageRow } from "@/lib/athletes/lesiones/etapas";
import { AVISO_SIN_SALUD, saludParaLaIA, type PermisoSaludIA } from "@/lib/consentimientos/ia-salud";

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
  /**
   * `true` si ALGUNA de las tres lecturas falló por un motivo REAL (timeout
   * 57014, conexión, RLS) — NO por «la migración aún no está aplicada», que
   * es lo que reporta `available: false` y es fail-soft deliberado.
   *
   * Distinción crítica: sin esto, `available: true` + lista vacía significaba
   * a la vez «leí bien y no tiene nada» y «no pude leer». La ficha elegía la
   * primera lectura y anunciaba «Sin lesiones activas». El motor ya sabía
   * distinguirlo (`loadEngineConstraints` → `'unknown'`); la pantalla no.
   */
  readError: boolean;
}

/**
 * Columnas de `athlete_injuries` (con el plan de gestión de la migración
 * 20261022120000). Las restricciones NO están aquí: viven en sus etapas
 * (`injury_stages`, `COLUMNAS_DE_ETAPA`).
 */
export const INJURY_COLUMNS =
  "id, athlete_id, body_zone, side, status, severity, title, notes, started_on, resolved_on, source, created_at, updated_at, tejido, inicio, objetivo_gestion, etapa_actual_id, alta_prevista, nota_para_atleta";

type ErrorDeLectura = { code?: string | null; message?: string | null } | null | undefined;

/**
 * Las lesiones que devuelve `construir` (sobre `athlete_injuries` ya con su
 * select) con sus etapas, en DOS consultas (sin embebidos). `error` = alguna
 * de las dos falló; `noDesplegada` = falta la migración (tabla o columnas).
 * La usan la ficha, el motor y «Aplicar» del grupo. Recibe el cliente.
 */
export async function leerLesionesConEtapas(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  construir: (q: any) => any,
): Promise<{ rows: AthleteInjuryRow[]; error: ErrorDeLectura; noDesplegada: boolean }> {
  const res = await construir(supabase.from("athlete_injuries").select(INJURY_COLUMNS));
  if (res.error) return { rows: [], error: res.error, noDesplegada: isFichaNotDeployedError(res.error) };
  const lesiones = (res.data ?? []) as Array<Omit<AthleteInjuryRow, "etapas">>;
  if (lesiones.length === 0) return { rows: [], error: null, noDesplegada: false };
  const ids = lesiones.map((l) => l.id);
  const etapas: InjuryStageRow[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const e = await supabase.from("injury_stages").select(COLUMNAS_DE_ETAPA).in("injury_id", ids.slice(i, i + 200));
    if (e.error) return { rows: [], error: e.error, noDesplegada: isFichaNotDeployedError(e.error) };
    etapas.push(...((e.data ?? []) as InjuryStageRow[]));
  }
  const porLesion = new Map<string, InjuryStageRow[]>();
  for (const s of etapas) {
    const fila = {
      ...s,
      restrictions: Array.isArray(s.restrictions) ? s.restrictions : [],
      solo_aviso: Array.isArray(s.solo_aviso) ? s.solo_aviso : [],
    };
    porLesion.set(s.injury_id, [...(porLesion.get(s.injury_id) ?? []), fila]);
  }
  return {
    rows: lesiones.map((l) => ({ ...l, etapas: ordenadas(porLesion.get(l.id) ?? []) })),
    error: null,
    noDesplegada: false,
  };
}

/** Quién lee: el entrenador (RLS de su atleta) o el propio atleta (su JWT). */
export type QuienLeeLesiones = "entrenador" | "atleta";

/**
 * Las lesiones EN VIGOR (activa / recuperándose) con sus etapas, para lo que
 * viaja al reloj (`lib/publish/eventos-de-la-semana.ts`: la bici «En rodillo»,
 * `lib/athletes/lesiones/en-rodillo.ts`). Una lectura, dos puertas:
 *  · el entrenador lee `athlete_injuries` (su RLS);
 *  · el atleta NO puede: su policy de lectura directa se retiró (migración
 *    20261024130100) y un SELECT devolvería CERO filas sin error —publicaría
 *    a carretera a un lesionado—. Lee por `fn_mis_lesiones()` (sin `notes`
 *    ni `title`) y sus etapas por `injury_stages_athlete_read`.
 * Un fallo devuelve `ok: false`: quien publica NO publica a ciegas. Si la
 * gestión de lesiones aún no está desplegada en esa base, ninguna.
 */
export async function leerLesionesParaElReloj(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  athleteId: string,
  quien: QuienLeeLesiones,
): Promise<{ ok: true; lesiones: AthleteInjuryRow[] } | { ok: false }> {
  const enVigor = ["activa", "recuperandose"];
  if (quien === "entrenador") {
    const l = await leerLesionesConEtapas(supabase, (q: { eq: (c: string, v: string) => { in: (c: string, v: string[]) => unknown } }) =>
      q.eq("athlete_id", athleteId).in("status", enVigor),
    );
    if (l.error && !l.noDesplegada) return { ok: false };
    return { ok: true, lesiones: l.rows };
  }
  const r = await supabase.rpc("fn_mis_lesiones");
  if (r.error) {
    if (isFichaNotDeployedError(r.error)) return { ok: true, lesiones: [] };
    return { ok: false };
  }
  const cabeceras = ((r.data ?? []) as Array<Record<string, unknown>>).filter(
    (x) => x.athlete_id === athleteId && enVigor.includes(String(x.status)),
  );
  if (cabeceras.length === 0) return { ok: true, lesiones: [] };
  const ids = cabeceras.map((x) => String(x.id));
  const e = await supabase.from("injury_stages").select(COLUMNAS_DE_ETAPA).in("injury_id", ids);
  if (e.error) return { ok: false };
  const porLesion = new Map<string, InjuryStageRow[]>();
  for (const st of (e.data ?? []) as InjuryStageRow[]) {
    const fila = { ...st, restrictions: Array.isArray(st.restrictions) ? st.restrictions : [], solo_aviso: Array.isArray(st.solo_aviso) ? st.solo_aviso : [] };
    porLesion.set(st.injury_id, [...(porLesion.get(st.injury_id) ?? []), fila]);
  }
  return {
    ok: true,
    lesiones: cabeceras.map(
      (x) =>
        ({
          id: String(x.id),
          athlete_id: athleteId,
          body_zone: x.body_zone,
          side: x.side ?? null,
          status: x.status,
          severity: x.severity ?? null,
          title: null,
          notes: null,
          started_on: x.started_on ?? null,
          resolved_on: x.resolved_on ?? null,
          source: "coach",
          created_at: "",
          updated_at: "",
          tejido: x.tejido ?? null,
          etapa_actual_id: x.etapa_actual_id ?? null,
          alta_prevista: x.alta_prevista ?? null,
          etapas: ordenadas(porLesion.get(String(x.id)) ?? []),
        }) as AthleteInjuryRow,
    ),
  };
}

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
): Promise<{ available: boolean; rows: AthleteInjuryRow[]; readError: boolean }> {
  if (!athleteId) return { available: true, rows: [], readError: false };
  const supabase = await createClient();
  const r = await leerLesionesConEtapas(supabase, (q) => q.eq("athlete_id", athleteId));

  if (r.error) {
    if (r.noDesplegada) {
      return { available: false, rows: [], readError: false };
    }
    console.error("[fetchAthleteInjuries]", r.error);
    // `readError` es a la PANTALLA lo que `'unknown'` es al MOTOR (ver el
    // docblock de `loadEngineConstraints` más abajo). Sin esta señal, un
    // timeout devolvía `available: true` con cero filas y la ficha anunciaba
    // «Sin lesiones activas» — un atleta LESIONADO leído como sano por un
    // fallo de lectura.
    return { available: true, rows: [], readError: true };
  }

  return { available: true, rows: sortInjuries(r.rows), readError: false };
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
): Promise<{ available: boolean; profile: EquipmentProfile; readError: boolean }> {
  if (!athleteId) return { available: true, profile: {}, readError: false };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athletes")
    .select("equipment_profile")
    .eq("id", athleteId)
    .maybeSingle();

  if (error) {
    if (isFichaNotDeployedError(error)) {
      return { available: false, profile: {}, readError: false };
    }
    console.error("[fetchAthleteEquipment]", error);
    // Un perfil vacío por fallo de lectura pinta el editor de material en
    // blanco (sin días de piscina, sin largo) — y si el coach guarda encima,
    // el fallo de lectura se convierte en pérdida de datos.
    return { available: true, profile: {}, readError: true };
  }

  return {
    available: true,
    profile: parseEquipmentProfile((data as { equipment_profile?: unknown } | null)?.equipment_profile),
    readError: false,
  };
}

/** `athlete_discipline_levels.years_experience` por `discipline_id`. */
export async function fetchYearsExperience(
  athleteId: string,
): Promise<{ available: boolean; byDisciplineId: Map<number, number>; readError: boolean }> {
  const byDisciplineId = new Map<number, number>();
  if (!athleteId) return { available: true, byDisciplineId, readError: false };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("athlete_discipline_levels")
    .select("discipline_id, years_experience")
    .eq("athlete_id", athleteId);

  if (error) {
    if (isFichaNotDeployedError(error)) {
      return { available: false, byDisciplineId, readError: false };
    }
    console.error("[fetchYearsExperience]", error);
    return { available: true, byDisciplineId, readError: true };
  }

  for (const row of (data ?? []) as Array<{ discipline_id: number; years_experience: number | null }>) {
    if (row.years_experience != null) byDisciplineId.set(row.discipline_id, row.years_experience);
  }
  return { available: true, byDisciplineId, readError: false };
}

/**
 * Lesiones EN VIGOR (con sus restricciones y notas) y material, en lenguaje
 * natural para un prompt (`describeFichaForPrompt`). Es lo que los copilotos
 * leen en lugar del texto libre `athletes.constraints_notes`, retirado el
 * 12-oct: las lesiones viven en UN sitio, `athlete_injuries`, y ese sitio es el
 * mismo que recorta el plan del motor.
 *
 * `null` = no hay nada que decir. Si la lectura FALLA se dice en el texto —un
 * atleta lesionado no puede leerse como sano por un timeout—.
 *
 * Las lesiones son DATOS DE SALUD: solo entran si `permiso` lo dice
 * (`saludParaLaIA`, lib/consentimientos/ia-salud.ts). Sin él, ni se leen: el
 * texto lleva el material y `AVISO_SIN_SALUD`.
 */
export async function fichaDeportivaParaPrompt(athleteId: string, permiso: PermisoSaludIA): Promise<string | null> {
  const supabase = await createClient();
  const [injuries, equipment, piscina] = await Promise.all([
    permiso.permitido ? fetchAthleteInjuries(athleteId) : null,
    fetchAthleteEquipment(athleteId),
    // El largo de la piscina vive en UNA columna (`athletes.pool_length_m`).
    // Fail-soft: sin la columna o con error, la línea simplemente no sale.
    leerPiscinaNatacion(supabase, "athletes", athleteId),
  ]);
  const { lesiones } = saludParaLaIA(permiso, { lesiones: injuries });
  if (lesiones?.readError) {
    return "Ficha deportiva: NO se han podido leer las lesiones del atleta; pregúntale al entrenador antes de asumir que no tiene ninguna.";
  }
  // Lo que teclea el atleta (título y nota de la lesión) entra limpio, en una
  // línea y recortado, y la ficha entera va DELIMITADA como datos que no se
  // obedecen (auditoría 13-dic, N2: `lib/ai/datos-del-atleta.ts`).
  const filas = (lesiones?.rows ?? []).map((r) => ({
    ...r,
    title: limpiarTextoDelAtletaONull(r.title, TOPE_NOMBRE_DEL_ATLETA),
    notes: limpiarTextoDelAtletaONull(r.notes),
  }));
  const texto = bloqueDeDatosDelAtleta(
    describeFichaForPrompt(filas, equipment.profile, piscina.estado === "ok" ? piscina.piscina : null),
  );
  if (!lesiones) return texto ? `${texto}\n- ${AVISO_SIN_SALUD}` : `- ${AVISO_SIN_SALUD}`;
  return texto;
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
    readError: injuries.readError || equipment.readError || years.readError,
  };
}

/**
 * Estado de `loadEngineConstraints`. Unión discriminada A PROPÓSITO — no el
 * booleano `available` de antes:
 *
 *  - `'ok'`           — lectura correcta (con o sin restricciones reales).
 *  - `'not_deployed'` — la migración de la ficha no está aplicada en esta BD
 *    todavía (fail-soft DELIBERADO, ver docblock de este fichero): se trata
 *    como "sin restricciones" A PROPÓSITO. No es el bug de abajo.
 *  - `'unknown'`      — la lectura FALLÓ por un motivo REAL (timeout 57014,
 *    conexión, RLS mal configurada…). Esto NO es "el atleta no tiene
 *    lesiones": es "no lo sé". Antes este caso devolvía `available: true`
 *    con restricciones VACÍAS — indistinguible de un atleta de verdad sano,
 *    es decir, el motor podía leer a un atleta LESIONADO como sano por un
 *    fallo de lectura. Ver audit/errores-tragados-como-vacio (engram,
 *    proyecto entrenos-online).
 */
export type EngineConstraintsStatus = "ok" | "not_deployed" | "unknown";

/**
 * Resultado de `loadEngineConstraints`. `constraints` SOLO existe en la rama
 * `'ok'` — a propósito: un consumidor no puede leer `result.constraints` sin
 * antes estrechar `status` (no compila leerlo a ciegas), así que un `'unknown'`
 * no puede colarse como "sin restricciones" ni por descuido de quien lo llama.
 */
export type EngineConstraintsResult =
  | { status: "ok"; constraints: EngineConstraints }
  | { status: "not_deployed" }
  | { status: "unknown" };

/**
 * Contrato del motor (`EngineConstraints`) para un atleta. Es el punto de
 * entrada que consumirán el reparto, el scheduler y el selector en F1; en F0
 * lo usa `fillFotoGridCore` solo para AVISAR.
 *
 * Recibe el cliente por parámetro (el motor ya tiene el suyo, y así esta
 * función es testeable con el fake fluent de siempre).
 *
 * CONTRATO DE ERROR (el que este módulo existe para proteger): cualquier
 * fallo REAL (no "ficha no desplegada") en CUALQUIERA de las dos consultas
 * devuelve `status: 'unknown'` — nunca `'ok'` con datos parciales. Un atleta
 * con lesiones reales cuya query de lesiones truena por un 57014 bajo carga
 * NO puede leerse como "sin restricciones" solo porque su material sí se leyó
 * bien (o viceversa): con datos incompletos, no se sabe lo suficiente para
 * decir nada con seguridad, así que no se dice nada — se avisa "no lo sé".
 */
export async function loadEngineConstraints(
  // El cliente de Supabase tiene un tipo enorme con generics: `any` es la
  // convención del repo para los fakes fluent (ver field-actions.ts).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  athleteId: string,
  /**
   * La fecha en la que rigen (la etapa PREVISTA para esa fecha) y la de hoy.
   * Ausente = la etapa actual de cada lesión (lo que rige hoy).
   */
  cuando?: CuandoRige,
): Promise<EngineConstraintsResult> {
  const empty = parseRestrictions([], null);
  if (!athleteId) return { status: "ok", constraints: empty };

  const [injuriesRes, athleteRes, delGrupo] = await Promise.all([
    leerLesionesConEtapas(supabase, (q) => q.eq("athlete_id", athleteId)),
    supabase.from("athletes").select("equipment_profile").eq("id", athleteId).maybeSingle(),
    // Lo que el atleta no puso lo marca su grupo (fail-soft: null = nada).
    leerMaterialDelGrupoDelAtleta(supabase, athleteId),
  ]);

  if (injuriesRes.error) {
    if (injuriesRes.noDesplegada) {
      return { status: "not_deployed" };
    }
    // Fallo REAL (57014, conexión…): JAMÁS "sin restricciones" — ver docblock.
    console.error("[loadEngineConstraints] injuries", injuriesRes.error);
    return { status: "unknown" };
  }

  // El material es opcional cuando su columna NO está desplegada: se sigue
  // con las lesiones (que son la parte que de verdad recorta el plan). Pero
  // un fallo REAL en el material (no "no desplegado") SÍ tumba el resultado a
  // 'unknown' — el material también condiciona el plan (p.ej. pool_days) y
  // perderlo en silencio es el MISMO bug con otro nombre.
  let equipment: EquipmentProfile = {};
  if (athleteRes.error) {
    if (isFichaNotDeployedError(athleteRes.error)) {
      // Deliberado: columna equipment_profile aún no desplegada, se sigue
      // sin material (las lesiones, ya leídas bien, no se descartan por esto).
    } else {
      console.error("[loadEngineConstraints] equipment", athleteRes.error);
      return { status: "unknown" };
    }
  } else {
    equipment = parseEquipmentProfile(athleteRes.data?.equipment_profile);
  }
  equipment = materialQueRige(equipment, delGrupo?.material).perfil;

  return { status: "ok", constraints: parseRestrictions(injuriesRes.rows, equipment, cuando) };
}
