/**
 * lesiones-para-adaptar-queries.ts — LO QUE LEEN Y ESCRIBEN LOS CAMINOS QUE
 * PONEN ENTRENOS para adaptar por lesión (gestión de lesiones L2-L4). Recibe
 * el cliente. Una lectura, un sitio:
 *
 *  · `lesionesDelAtleta`: sus lesiones con etapas (las que no son de alta);
 *    `lesionesDeVariosAtletas`, lo mismo para una tanda (el mapa).
 *    Sin la migración, ninguna (como hasta hoy); un fallo de verdad es un
 *    error: nunca se pone carrera a un lesionado a ciegas.
 *  · `fasesDelPlan`: la fase de cada semana para la matriz (la casilla de cada
 *    deporte y, si no, la del bloque) y el limitador del bloque.
 *  · `nombresDeLasEscaleras`: los nombres de sus escaleras de vuelta, para el porqué.
 *  · `registrarAjustes` / `marcarAjustesDeshechos`: el registro de lo aceptado
 *    en `injury_adjustments` (para «Devolver» al alta), fail-soft: lo que
 *    manda es lo escrito en el calendario.
 *
 * Lo usan `lib/grupos/plan-del-grupo-queries.ts` («Aplicar»),
 * `lib/periodization/poner-la-semana-queries.ts`,
 * `lib/periodization/duplicar-semanas.ts` y las acciones del «＋»
 * (`app/(app)/periodization/[id]/sugeridor-actions.ts`).
 */

import { leerLesionesConEtapas, isMissingRelationError } from "@/lib/athletes/injuries-queries";
import { zonasDelAtletaCon } from "@/lib/athletes/zones-queries";
import { ritmosDeSusZonas } from "@/lib/workouts/trasladar-sesion";
import { parseEquipmentProfile, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { materialQueRige } from "@/lib/grupos/material-del-grupo";
import { leerMaterialDelGrupoDelAtleta } from "@/lib/grupos/material-del-grupo-queries";
import type { DecisionPorLesion, EntradaDeLesion, FaseDeLaSemana, RegistroDeAjuste } from "@/lib/athletes/lesiones/por-lesion";
import { cargarTraducciones, nivelesDeAtletas } from "@/lib/grupos/plan-del-grupo-queries";
import { representativeLevelN } from "@/lib/periodization/clone-level-adaptation";
import { leerCasillas } from "@/lib/periodization/mapa-temporada/casillas-queries";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = any;

export type LesionesLeidas = { ok: true; lesiones: AthleteInjuryRow[] } | { ok: false; error: string };

/** Sus lesiones con etapas que no son de alta. Fail-soft solo si falta la migración. */
export async function lesionesDelAtleta(supabase: SupabaseLike, athleteId: string): Promise<LesionesLeidas> {
  const l = await leerLesionesConEtapas(supabase, (q: SupabaseLike) => q.eq("athlete_id", athleteId).in("status", ["activa", "recuperandose"]));
  if (l.error && !l.noDesplegada) return { ok: false, error: "No he podido leer sus lesiones." };
  return { ok: true, lesiones: l.rows };
}

/**
 * Las de VARIOS atletas (las que no son de alta), por atleta: el mapa de
 * temporada y la tabla del equipo bajan con ellas la carga estimada
 * (`ajuste_por_lesion`). Fail-soft solo si falta la migración.
 */
export async function lesionesDeVariosAtletas(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
): Promise<{ ok: true; porAtleta: Map<string, AthleteInjuryRow[]> } | { ok: false; error: string }> {
  const porAtleta = new Map<string, AthleteInjuryRow[]>();
  if (athleteIds.length === 0) return { ok: true, porAtleta };
  const l = await leerLesionesConEtapas(supabase, (q: SupabaseLike) => q.in("athlete_id", [...athleteIds]).in("status", ["activa", "recuperandose"]));
  if (l.error && !l.noDesplegada) return { ok: false, error: "No he podido leer sus lesiones." };
  for (const r of l.rows) porAtleta.set(r.athlete_id, [...(porAtleta.get(r.athlete_id) ?? []), r]);
  return { ok: true, porAtleta };
}

/**
 * TODO lo que un camino del ATLETA necesita para adaptar por lesión, en una
 * llamada: sus lesiones, la fase de las semanas, los nombres de sus escaleras,
 * su piscina y su catálogo a su nivel. `entrada: null` = no tiene lesiones
 * (nada que adaptar). Lo que el llamador ya tiene leído (niveles, piscina) lo
 * pasa para no releerlo. Un fallo al leer las lesiones es un error.
 */
export async function entradaDeLesionDelAtleta(
  supabase: SupabaseLike,
  a: {
    athleteId: string;
    planId: string;
    semanas: ReadonlyArray<{ weekStart: string; mesocycleId: string }>;
    /** El índice del catálogo, o cómo leerlo (solo se lee si tiene lesiones). */
    index: readonly CatalogBlockRow[] | (() => Promise<readonly CatalogBlockRow[]>);
    hoy: string;
    decisiones?: ReadonlyMap<string, DecisionPorLesion>;
    niveles?: Partial<Record<string, number>>;
    diasDePiscina?: readonly number[] | null;
  },
): Promise<{ ok: true; entrada: EntradaDeLesion | null } | { ok: false; error: string }> {
  const les = await lesionesDelAtleta(supabase, a.athleteId);
  if (!les.ok) return les;
  if (les.lesiones.length === 0) return { ok: true, entrada: null };
  const [t, fases, nombres, piscina, ritmos] = await Promise.all([
    cargarTraducciones(supabase),
    fasesDelPlan(supabase, a.planId, a.semanas),
    nombresDeLasEscaleras(supabase, les.lesiones),
    a.diasDePiscina !== undefined
      ? Promise.resolve(a.diasDePiscina)
      : Promise.all([
          supabase.from("athletes").select("equipment_profile").eq("id", a.athleteId).maybeSingle(),
          // Lo que el atleta no puso lo marca su grupo (`materialQueRige`, fail-soft).
          leerMaterialDelGrupoDelAtleta(supabase, a.athleteId),
        ]).then(
          ([r, delGrupo]: [{ data: { equipment_profile?: unknown } | null }, Awaited<ReturnType<typeof leerMaterialDelGrupoDelAtleta>>]) =>
            materialQueRige(parseEquipmentProfile(r.data?.equipment_profile), delGrupo?.material).perfil.pool_days ?? null,
        ),
    // Sus ritmos (de sus zonas): su sesión de texto trasladada pasa los metros a tiempo a SU ritmo.
    zonasDelAtletaCon(supabase, a.athleteId).then(ritmosDeSusZonas),
  ]);
  const niveles = a.niveles ?? (await nivelesDeAtletas(supabase, [a.athleteId], t)).get(a.athleteId) ?? {};
  const index = typeof a.index === "function" ? await a.index() : a.index;
  return {
    ok: true,
    entrada: {
      lesiones: les.lesiones,
      fases,
      diasDePiscina: piscina,
      catalogo: {
        index,
        levelIdByN: t.levelIdByN,
        discCodigoPorId: t.discCodigoPorId,
        niveles,
        nivelPorDefecto: representativeLevelN(niveles),
        nombresDeFamilias: nombres,
      },
      hoy: a.hoy,
      ritmos,
      ...(a.decisiones ? { decisiones: a.decisiones } : {}),
    },
  };
}

/**
 * Las lesiones de para quien se pide («Pide un entreno»): el atleta, o el
 * atleta del plan. Un grupo no tiene lesión propia (la de cada atleta la mira
 * «Aplicar»). Fail-soft: si no se pueden leer, ninguna (el aviso es ayuda, no
 * una guarda: lo que se pide no se escribe en el calendario desde aquí).
 */
export async function lesionesDeQuienSePide(
  supabase: SupabaseLike,
  para: { tipo: "atleta" | "grupo" | "plan"; id: string } | null | undefined,
): Promise<AthleteInjuryRow[]> {
  if (!para || para.tipo === "grupo") return [];
  let athleteId: string | null = para.id;
  if (para.tipo === "plan") {
    const { data } = await supabase.from("periodizations").select("athlete_id").eq("id", para.id).maybeSingle();
    athleteId = (data as { athlete_id?: string | null } | null)?.athlete_id ?? null;
  }
  if (!athleteId) return [];
  const r = await lesionesDelAtleta(supabase, athleteId);
  return r.ok ? r.lesiones : [];
}

/**
 * La fase de cada semana de un plan para la matriz de lesiones: la de su
 * casilla de cada deporte (lo que él puso en el mapa) y, si no, la del
 * bloque; y el limitador del bloque (`coach_limiter_discipline`). Fail-soft:
 * sin poder leerlo, la matriz lee «base» (y lo dice el porqué).
 */
export async function fasesDelPlan(
  supabase: SupabaseLike,
  planId: string,
  semanas: ReadonlyArray<{ weekStart: string; mesocycleId: string }>,
): Promise<Map<string, FaseDeLaSemana>> {
  const out = new Map<string, FaseDeLaSemana>();
  try {
    const { data, error } = await supabase
      .from("mesocycles")
      .select("id, coach_limiter_discipline, training_phases ( code )")
      .eq("periodization_id", planId);
    if (error) return out;
    const bloques = new Map(
      ((data ?? []) as Array<{ id: string; coach_limiter_discipline: string | null; training_phases?: unknown }>).map((m) => {
        const tp = (Array.isArray(m.training_phases) ? m.training_phases[0] : m.training_phases) as { code?: string } | null | undefined;
        return [m.id, { fase: tp?.code ?? null, limitadora: m.coach_limiter_discipline ?? null }] as const;
      }),
    );
    const casillas = await leerCasillas(supabase as never, [...bloques.keys()]);
    for (const s of semanas) {
      const b = bloques.get(s.mesocycleId);
      const tipos = casillas.porBloque.get(s.mesocycleId) ?? {};
      const porDisciplina: Record<string, string> = {};
      for (const d of ["natacion", "ciclismo", "carrera"] as const) {
        const c = tipos[d] as { fase?: string | null } | null | undefined;
        if (c?.fase) porDisciplina[d] = c.fase;
      }
      out.set(s.weekStart, { bloque: b?.fase ?? null, porDisciplina, limitadora: b?.limitadora ?? null });
    }
  } catch {
    /* fail-soft: sin fases, la matriz lee «base» */
  }
  return out;
}

/** Los nombres de las familias de las escaleras de vuelta (para el porqué). Fail-soft. */
export async function nombresDeLasEscaleras(supabase: SupabaseLike, lesiones: readonly AthleteInjuryRow[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(lesiones.flatMap((l) => l.etapas.map((e) => e.vuelta_family_id).filter((x): x is string => !!x)))];
  if (ids.length === 0) return out;
  try {
    const { data } = await supabase.from("workout_families").select("id, name").in("id", ids);
    for (const f of (data ?? []) as Array<{ id: string; name: string | null }>) if (f.name) out.set(f.id, f.name);
  } catch {
    /* fail-soft */
  }
  return out;
}

/** Guarda lo aceptado en `injury_adjustments`. Devuelve sus ids (fail-soft: sin la tabla, ninguno). */
export async function registrarAjustes(supabase: SupabaseLike, registros: readonly RegistroDeAjuste[]): Promise<string[]> {
  if (registros.length === 0) return [];
  const { data, error } = await supabase.from("injury_adjustments").insert([...registros]).select("id");
  if (error) {
    if (!isMissingRelationError(error)) console.error("[lesiones] registrar los ajustes por lesión:", error.message);
    return [];
  }
  return ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
}

/** «Deshacer» de unas sesiones recién puestas: sus ajustes quedan como deshechos. Fail-soft. */
export async function marcarAjustesDeshechosDeSesiones(supabase: SupabaseLike, assignmentIds: readonly string[]): Promise<void> {
  if (assignmentIds.length === 0) return;
  const { error } = await supabase
    .from("injury_adjustments")
    .update({ revertido_en: new Date().toISOString() })
    .in("assignment_id", [...assignmentIds])
    .is("revertido_en", null);
  if (error && !isMissingRelationError(error)) console.error("[lesiones] marcar deshechos los ajustes por lesión:", error.message);
}

/** «Deshacer» de quien los escribió: quedan como deshechos (no se borran: son su historia). Fail-soft. */
export async function marcarAjustesDeshechos(supabase: SupabaseLike, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from("injury_adjustments").update({ revertido_en: new Date().toISOString() }).in("id", [...ids]).is("revertido_en", null);
  if (error && !isMissingRelationError(error)) console.error("[lesiones] marcar deshechos los ajustes por lesión:", error.message);
}
