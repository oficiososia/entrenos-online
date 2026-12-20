/**
 * mini-semana-queries.ts — LA MINI SEMANA DE CADA BLOQUE, su lectura y su
 * escritura (el modelo, puro, en `mini-semana.ts`; diseño en
 * docs/specs/mini-semana-mesociclo/propuesta.md). Vive en el mesociclo:
 * `mesocycles.semana_tipo_propia` (la marca: propia, aunque esté vacía) +
 * `mesocycle_week_sessions` (sus sesiones tipo), migración 20261018190000.
 * Vale IGUAL para el plan de un grupo y el de un atleta: la RLS de la tabla es
 * `fn_mesocycle_managed_by_coach`, que cubre los dos dueños, y aquí solo se
 * comprueba que el bloque es de ESE plan (la lectura de `mesocycles` ya va
 * filtrada por su RLS). La semana tipo de la temporada
 * (`periodization_day_preferences`) NO se toca nunca desde aquí.
 *
 * QUÉ EXPORTA, Y PARA QUIÉN (API estable):
 *   · `leerMiniSemanasDelPlan(supabase, planId)` — todos los bloques del plan
 *     con su mini semana y la semana tipo de la temporada (para la herencia):
 *     el panel bajo el mapa (las páginas del grupo y del atleta), y quien
 *     necesite el plan entero («Poner la semana», el mapa, el motor);
 *   · `leerMiniSemanaDelMesociclo(supabase, mesocycleId)` — la PROPIA de un
 *     bloque, o `null` si usa la de la temporada (o falta la migración);
 *   · `leerMiniSemanasParaElMapa(supabase, planIds)` — lo mismo, en tanda y
 *     fail-soft, para los llamadores del mapa que no la pintan (la forma del
 *     plan, la tabla del equipo, el plan del hueco);
 *   · el «＋» NO pasa por aquí para los pines: lee las sesiones del día del
 *     bloque con `leerMiniSemanaDelMesociclo` (`cargarReglasDelDia`,
 *     sugeridor-de-huecos-datos.ts);
 *   · `guardarMiniSemana(supabase, { planId, mesocicloId, sesiones })` — la
 *     mini semana ENTERA del bloque tras un gesto (decisión 18: cada toque se
 *     guarda); al primer toque la deja como propia;
 *   · `usarLaSemanaTipoDeLaTemporada(supabase, { planId, mesocicloId })` —
 *     quitar la propia: el bloque vuelve a la de la temporada;
 *   · `filaASesion` / `sesionAFila` — la conversión fila ↔ `SesionTipo`.
 *
 * FAIL-SOFT sin la migración (42703 de las columnas, 42P01 de la tabla): la
 * lectura dice `pendiente` y todos los bloques usan la de la temporada (como
 * hasta hoy); escribir devuelve `MENSAJE_MINI_SEMANA_PENDIENTE` sin tocar
 * nada. Un fallo de lectura es `error`, nunca «vacío» inventado. Nunca lanza.
 *
 * GUARDAR, en tres escrituras (PostgREST no tiene transacción entre ellas):
 * (1) borra las sesiones que ya no están, (2) `upsert` de las que quedan por
 * id —una sola sentencia: el UNIQUE (día, orden) es DIFERIBLE y dos sesiones
 * que se intercambian no chocan—, (3) la marca. Si (2) falla tras (1), lo
 * borrado queda borrado y lo demás como estaba: nunca se pierde una sesión que
 * él no quitó. Sin `revalidatePath`: el panel es optimista y guarda su estado.
 */

import { VALID_ZONE_CODES } from "@/lib/library/types";
import { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";
import { leerDayPreferences, type DayPreferenceItem } from "./day-preferences";
import { zonaDeFocoAColumna, zonasDeFoco } from "./mapa-temporada/zonas-de-foco";
import {
  CARACTERES_DE_SESION,
  DISCIPLINAS_DE_LA_MINI_SEMANA,
  TIPOS_DE_SESION,
  ordenarSesiones,
  validarMiniSemana,
  type CaracterDeSesion,
  type DisciplinaDeLaMiniSemana,
  type MiniSemanaDelBloque,
  type SesionTipo,
  type TipoDeSesion,
} from "./mini-semana";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const MIGRACION_MINI_SEMANA = "20261018190000_semana_tipo_y_tecnica_por_mesociclo";

export const MENSAJE_MINI_SEMANA_PENDIENTE = `Falta aplicar un cambio en la base (migración ${MIGRACION_MINI_SEMANA}) para guardar la mini semana.`;

export const TABLA_MINI_SEMANA = "mesocycle_week_sessions";

const COLUMNAS = "id, mesocycle_id, day_of_week, orden, discipline, tipo, zonas, caracter, duracion_s, nota";

type ErrorBD = { code?: string; message?: string } | null | undefined;

/** ¿Falta la migración (columna o tabla)? */
function faltaLaMigracion(e: ErrorBD): boolean {
  if (!e) return false;
  const err = { code: e.code ?? "", message: e.message ?? "" };
  return isMissingColumnError(err) || isMissingRelationError(err);
}

function mensajeDeEscritura(e: ErrorBD): string {
  if (faltaLaMigracion(e)) return MENSAJE_MINI_SEMANA_PENDIENTE;
  return `No se pudo guardar la mini semana: ${e?.message ?? "error"}`;
}

/** Una fila de `mesocycle_week_sessions`. */
export interface FilaDeSesionTipo {
  id: string;
  mesocycle_id: string;
  day_of_week: number;
  orden: number;
  discipline: string;
  tipo: string;
  zonas: string | null;
  caracter: string | null;
  duracion_s: number | null;
  nota: string | null;
}

function enLista<T extends string>(lista: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (lista as readonly string[]).includes(v);
}

/** Fila → sesión; `null` si la fila no es legible (un valor fuera de lista: se ignora, no se inventa). PURA. */
export function filaASesion(f: FilaDeSesionTipo): SesionTipo | null {
  if (!enLista(DISCIPLINAS_DE_LA_MINI_SEMANA, f.discipline) || !enLista(TIPOS_DE_SESION, f.tipo)) return null;
  return {
    id: f.id,
    dia: Number(f.day_of_week),
    orden: Number(f.orden),
    disciplina: f.discipline as DisciplinaDeLaMiniSemana,
    tipo: f.tipo as TipoDeSesion,
    zonas: zonasDeFoco(f.zonas).filter((z) => VALID_ZONE_CODES.includes(z)),
    caracter: enLista(CARACTERES_DE_SESION, f.caracter) ? (f.caracter as CaracterDeSesion) : null,
    duracionS: f.duracion_s == null ? null : Number(f.duracion_s),
    nota: f.nota ?? null,
  };
}

/** Sesión → fila de ese bloque. PURA. */
export function sesionAFila(s: SesionTipo, mesocycleId: string): FilaDeSesionTipo {
  return {
    id: s.id,
    mesocycle_id: mesocycleId,
    day_of_week: s.dia,
    orden: s.orden,
    discipline: s.disciplina,
    tipo: s.tipo,
    zonas: zonaDeFocoAColumna(s.zonas),
    caracter: s.caracter,
    duracion_s: s.duracionS,
    nota: s.nota,
  };
}

type SesionesLeidas = { ok: true; porMeso: Map<string, SesionTipo[]> } | { ok: false; error: string; pendiente: boolean };

async function leerSesiones(supabase: SupabaseLike, ids: readonly string[]): Promise<SesionesLeidas> {
  const porMeso = new Map<string, SesionTipo[]>();
  if (ids.length === 0) return { ok: true, porMeso };
  const r = await supabase.from(TABLA_MINI_SEMANA).select(COLUMNAS).in("mesocycle_id", ids);
  if (r.error) return { ok: false, error: r.error.message ?? "Error de lectura", pendiente: faltaLaMigracion(r.error) };
  for (const f of (r.data ?? []) as FilaDeSesionTipo[]) {
    const s = filaASesion(f);
    if (!s) continue;
    porMeso.set(f.mesocycle_id, [...(porMeso.get(f.mesocycle_id) ?? []), s]);
  }
  for (const [k, l] of porMeso) porMeso.set(k, ordenarSesiones(l));
  return { ok: true, porMeso };
}

export type MiniSemanasDelPlanLeidas =
  | {
      estado: "ok";
      /** Los bloques del plan, por fecha, con su mini semana (`propia: false` = usa la de la temporada). */
      bloques: MiniSemanaDelBloque[];
      /** La semana tipo de la temporada del plan (de donde hereda un bloque sin la suya). */
      pinesDeLaTemporada: DayPreferenceItem[];
      /** Falta la migración: todos usan la de la temporada y guardar lo dirá. */
      pendiente: boolean;
    }
  | { estado: "error"; mensaje: string };

/** Todos los bloques del plan `planId` con su mini semana, y la semana tipo de la temporada. */
export async function leerMiniSemanasDelPlan(supabase: SupabaseLike, planId: string): Promise<MiniSemanasDelPlanLeidas> {
  try {
    let pendiente = false;
    const basicas = "id, start_date, end_date, order_index";
    const [mRes, base] = await Promise.all([
      supabase.from("mesocycles").select(`${basicas}, semana_tipo_propia`).eq("periodization_id", planId),
      leerDayPreferences(supabase, planId),
    ]);
    let r = mRes;
    if (r.error && faltaLaMigracion(r.error)) {
      pendiente = true;
      r = await supabase.from("mesocycles").select(basicas).eq("periodization_id", planId);
    }
    if (r.error) return { estado: "error", mensaje: r.error.message ?? "Error de lectura" };
    if (!base.ok) return { estado: "error", mensaje: base.error };
    type Fila = { id: string; start_date: string; end_date: string; order_index: number; semana_tipo_propia?: boolean | null };
    const filas = ((r.data ?? []) as Fila[]).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index);
    const propias = filas.filter((f) => f.semana_tipo_propia === true).map((f) => f.id);
    let porMeso = new Map<string, SesionTipo[]>();
    let sinTabla = false;
    if (propias.length > 0) {
      const s = await leerSesiones(supabase, propias);
      if (!s.ok) {
        if (!s.pendiente) return { estado: "error", mensaje: s.error };
        pendiente = true;
        sinTabla = true;
      } else porMeso = s.porMeso;
    }
    return {
      estado: "ok",
      pendiente,
      pinesDeLaTemporada: base.prefs,
      bloques: filas.map((f) => ({
        mesocicloId: f.id,
        inicio: f.start_date,
        fin: f.end_date,
        propia: !sinTabla && f.semana_tipo_propia === true,
        sesiones: porMeso.get(f.id) ?? [],
      })),
    };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "Error de lectura" };
  }
}

/**
 * Las mini semanas de VARIOS planes para el MAPA (plan → bloques con su mini
 * semana), en tanda y FAIL-SOFT: lo que no se pueda leer (tabla o columna sin
 * migrar, un plan que falla) no aparece, y el mapa sigue como hasta ahora (la
 * zona de foco y la mezcla de la casilla). Solo se leen a fondo los planes con
 * algún bloque de mini semana propia. Lo usan los llamadores del mapa que no
 * la pintan (la forma del plan, la tabla del equipo, el plan del hueco): para
 * que su TSS previsto cuadre con el del mapa del plan. Nunca lanza.
 */
export async function leerMiniSemanasParaElMapa(
  supabase: SupabaseLike,
  planIds: readonly string[],
): Promise<Map<string, MiniSemanaDelBloque[]>> {
  const out = new Map<string, MiniSemanaDelBloque[]>();
  const ids = [...new Set(planIds)];
  try {
    const conPropia = new Set<string>();
    for (let i = 0; i < ids.length; i += 40) {
      const { data, error } = await supabase
        .from("mesocycles")
        .select("id, periodization_id")
        .in("periodization_id", ids.slice(i, i + 40))
        .eq("semana_tipo_propia", true);
      if (error) return out;
      for (const f of (data ?? []) as Array<{ periodization_id: string }>) conPropia.add(f.periodization_id);
    }
    await Promise.all(
      [...conPropia].map(async (planId) => {
        const r = await leerMiniSemanasDelPlan(supabase, planId);
        if (r.estado === "ok") out.set(planId, r.bloques);
      }),
    );
  } catch {
    // fail-soft: el mapa sin mini semanas es el de siempre.
  }
  return out;
}

/**
 * La mini semana PROPIA del bloque, o `miniSemana: null` si usa la de la
 * temporada (o si falta la migración: entonces rige la de la temporada, como
 * hasta hoy). Un fallo de lectura es `ok: false`.
 */
export async function leerMiniSemanaDelMesociclo(
  supabase: SupabaseLike,
  mesocycleId: string,
): Promise<{ ok: true; miniSemana: { sesiones: SesionTipo[] } | null } | { ok: false; error: string }> {
  try {
    const { data, error } = await supabase.from("mesocycles").select("id, semana_tipo_propia").eq("id", mesocycleId).maybeSingle();
    if (error) return faltaLaMigracion(error) ? { ok: true, miniSemana: null } : { ok: false, error: error.message ?? "Error de lectura" };
    if (!(data as { semana_tipo_propia?: boolean } | null)?.semana_tipo_propia) return { ok: true, miniSemana: null };
    const s = await leerSesiones(supabase, [mesocycleId]);
    if (!s.ok) return s.pendiente ? { ok: true, miniSemana: null } : { ok: false, error: s.error };
    return { ok: true, miniSemana: { sesiones: s.porMeso.get(mesocycleId) ?? [] } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error de lectura" };
  }
}

/** Que el bloque es de ESE plan (y visible para quien escribe: la RLS de `mesocycles`). */
async function comprobarBloque(supabase: SupabaseLike, input: { planId: string; mesocicloId: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("id", input.mesocicloId)
    .eq("periodization_id", input.planId)
    .maybeSingle();
  if (error) return { ok: false, error: "No se pudo leer el bloque." };
  if (!data) return { ok: false, error: "Ese bloque no es de este plan." };
  return { ok: true };
}

export type MiniSemanaGuardada = { ok: true; sesiones: SesionTipo[] } | { ok: false; error: string };

/**
 * Guarda la mini semana ENTERA del bloque (lo que queda tras el gesto) y la
 * deja como propia. Valida con `validarMiniSemana` antes de escribir nada.
 */
export async function guardarMiniSemana(
  supabase: SupabaseLike,
  input: { planId: string; mesocicloId: string; sesiones: readonly SesionTipo[] },
): Promise<MiniSemanaGuardada> {
  const v = validarMiniSemana(input.sesiones);
  if (!v.ok) return v;
  try {
    const c = await comprobarBloque(supabase, input);
    if (!c.ok) return c;
    const ids = v.sesiones.map((s) => s.id);
    let borra = supabase.from(TABLA_MINI_SEMANA).delete().eq("mesocycle_id", input.mesocicloId);
    if (ids.length > 0) borra = borra.not("id", "in", `(${ids.join(",")})`);
    const b = await borra;
    if (b.error) return { ok: false, error: mensajeDeEscritura(b.error) };
    if (v.sesiones.length > 0) {
      const u = await supabase
        .from(TABLA_MINI_SEMANA)
        .upsert(v.sesiones.map((s) => sesionAFila(s, input.mesocicloId)), { onConflict: "id" });
      if (u.error) return { ok: false, error: mensajeDeEscritura(u.error) };
    }
    const marca = await supabase.from("mesocycles").update({ semana_tipo_propia: true }).eq("id", input.mesocicloId);
    if (marca.error) return { ok: false, error: mensajeDeEscritura(marca.error) };
    const despues = await leerSesiones(supabase, [input.mesocicloId]);
    if (!despues.ok) return { ok: false, error: "Guardado, pero no se pudo releer la mini semana. Recarga la página." };
    return { ok: true, sesiones: despues.porMeso.get(input.mesocicloId) ?? [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
}

export type VueltaALaTemporada = { ok: true } | { ok: false; error: string };

/** Quita la mini semana propia del bloque: vuelve a la semana tipo de la temporada. */
export async function usarLaSemanaTipoDeLaTemporada(
  supabase: SupabaseLike,
  input: { planId: string; mesocicloId: string },
): Promise<VueltaALaTemporada> {
  try {
    const c = await comprobarBloque(supabase, input);
    if (!c.ok) return c;
    // Primero la marca (desde ya hereda); las sesiones que queden no cuentan sin ella.
    const marca = await supabase.from("mesocycles").update({ semana_tipo_propia: false }).eq("id", input.mesocicloId);
    if (marca.error) return { ok: false, error: mensajeDeEscritura(marca.error) };
    const borra = await supabase.from(TABLA_MINI_SEMANA).delete().eq("mesocycle_id", input.mesocicloId);
    if (borra.error && !faltaLaMigracion(borra.error)) console.error("[usarLaSemanaTipoDeLaTemporada]", borra.error.message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar." };
  }
}
