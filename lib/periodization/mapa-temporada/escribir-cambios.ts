/**
 * escribir-cambios.ts — EL ÚNICO ESCRITOR de los bloques de un plan desde el
 * mapa de temporada: escribe en BD un `PlanDeCambios` (cambios-de-bloques.ts)
 * sobre CUALQUIER plan, del grupo o de un atleta: mesociclos (con su patrón de
 * descarga, `loading_pattern`), semanas, tipo de semana (`microcycle_type`,
 * carga/descarga/entrada, `descargas.ts`), fechas del plan y casillas. No decide nada: lo que se escribe es
 * exactamente lo que `planificarCambios` dice, y lo que no se puede tocar ya
 * llegó como bloqueo.
 *
 * Orden de escritura (para que ningún `on delete cascade` se lleve nada):
 * bloques nuevos → bloques que siguen → semanas que cambian de bloque →
 * semanas nuevas → tipos de semana → semanas vacías que salen → bloques que
 * salen (ya sin semanas) → fechas del plan → casillas. La profundidad de la
 * descarga de cada bloque (`deload_factor`) se escribe aparte, tras los
 * bloques (`guardarFactoresDeDescarga`): sin su migración
 * (20261017200000_mesocycles_deload_factor) se guarda todo lo demás y se avisa
 * con `MENSAJE_FACTOR_DESCARGA_PENDIENTE`. Igual las horas puestas a mano en
 * una semana (`planned_hours_override`, `guardarHorasAMano`), tras las semanas:
 * sin su migración (20261018120000) se guarda lo demás y se avisa con
 * `MENSAJE_HORAS_A_MANO_PENDIENTE`. Y la subida por semana de carga del plan
 * (`load_ramp_per_week`, `guardarSubidaDelPlan`), tras las fechas: sin su
 * migración (20261026120000) se avisa con `MENSAJE_SUBIDA_PENDIENTE`.
 *
 * Crear un plan es este mismo camino desde un plan VACÍO (`ESTRUCTURA_VACIA`):
 * todos los bloques y semanas son nuevos. Así no hay un segundo escritor.
 *
 * ENTRADA SIN SU MIGRACIÓN: mientras no esté aplicada
 * 20261017180000_microcycle_type_entrada, `microcycles_microcycle_type_check`
 * no admite 'ENTRADA' y la escritura choca (23514). Entonces esa semana se
 * guarda como CARGA (lo más parecido: es carga suave) y se avisa con
 * `MENSAJE_ENTRADA_PENDIENTE`, el mismo patrón que las varias zonas de foco
 * (`MENSAJE_VARIAS_ZONAS_PENDIENTE`, casillas-queries.ts).
 *
 * Lo propio de cada dueño llega por opciones: `antesDeQuitarSemanas` (el plan
 * de un atleta tiene entrenos colgando de sus semanas y, entre la vista previa
 * y la escritura, alguien pudo poner uno — se comprueba justo antes de borrar).
 *
 * Lo llaman `lib/grupos/bloques-del-plan-escritura.ts` (el grupo),
 * `plan-del-atleta-escritura.ts` (el atleta) y sus tests. Cliente estructural.
 */

import { idsDeFase } from "@/lib/grupos/plan-del-grupo-escritura";
import type { PlanDeCambios, EstructuraGuardada } from "./cambios-de-bloques";
import { guardarCasillas, type SupabaseLike } from "./casillas-queries";
import { esSemanaDeEntrada } from "@/lib/periodization/microcycle-type-factors";
import { guardarFactoresDeDescarga } from "@/lib/periodization/factor-de-descarga-queries";
import { guardarSubidaDelPlan } from "@/lib/periodization/subida-del-plan-queries";
import { guardarHorasAMano } from "@/lib/periodization/horas-a-mano-queries";

export type ResultadoEscritura<T = null> = { ok: true; data: T } | { ok: false; error: string };

type ErrorBD = { code?: string; message?: string } | null | undefined;

export const MIGRACION_ENTRADA = "20261017180000_microcycle_type_entrada";

export const MENSAJE_ENTRADA_PENDIENTE =
  `Los bloques se han guardado, pero las semanas de entrada se han guardado como carga: falta aplicar un cambio en la base de datos (${MIGRACION_ENTRADA}).`;

/** ¿Choca con el CHECK de `microcycle_type` una escritura que lleva ENTRADA? */
function chocaLaEntrada(error: ErrorBD, tipos: ReadonlyArray<string | null | undefined>): boolean {
  return error?.code === "23514" && tipos.some((t) => esSemanaDeEntrada(t));
}

/** El mismo tipo, con ENTRADA guardada como CARGA (sin la migración). */
function sinEntrada<T extends string | null | undefined>(t: T): T | "CARGA" {
  return esSemanaDeEntrada(t) ? "CARGA" : t;
}

function fallo(error: ErrorBD, donde: string): { ok: false; error: string } {
  console.error(`[bloques del plan] ${donde}`, error);
  return { ok: false, error: `No se pudo ${donde}: ${error?.message ?? "error"}` };
}

/** Un plan sin bloques ni semanas: el «antes» de crear uno. */
export function estructuraVacia(inicio: string, fin: string): EstructuraGuardada {
  return { inicio, fin, bloques: [], semanas: [] };
}

export interface OpcionesDeEscritura {
  /**
   * Se llama con los ids de las semanas que van a salir, justo antes de
   * borrarlas. Un texto = no se borran y la escritura se para con ese error.
   */
  antesDeQuitarSemanas?: (semanaIds: readonly string[]) => Promise<string | null>;
}

/**
 * Escribe los cambios. Devuelve el id de cada bloque por su clave del
 * borrador (los nuevos con el id que les dio la BD) y el aviso de las
 * casillas si falta su migración.
 */
export async function escribirCambiosDeBloques(
  supabase: SupabaseLike,
  planId: string,
  c: PlanDeCambios,
  opts: OpcionesDeEscritura = {},
): Promise<ResultadoEscritura<{ aviso: string | null; idDeBloque: Map<string, string> }>> {
  const fases = await idsDeFase(supabase);
  if (!fases.ok) return fases;
  const idDeFase = (code: string) => fases.data.get(code) ?? fases.data.get("base")!;

  // 1 · Bloques nuevos.
  const idDe = new Map<string, string>();
  const nuevos = c.bloques.filter((b) => !b.existe);
  if (nuevos.length > 0) {
    const { data, error } = await supabase
      .from("mesocycles")
      .insert(
        nuevos.map((b) => ({
          periodization_id: planId,
          phase_id: idDeFase(b.phase_code),
          start_date: b.inicio,
          end_date: b.fin,
          order_index: b.order_index,
          loading_pattern: b.loading_pattern,
          coach_block_objective: b.objetivo,
          weekly_hours_target: b.horas,
        })),
      )
      .select("id, order_index");
    if (error) return fallo(error, "crear los bloques nuevos");
    const porOrden = new Map(((data ?? []) as Array<{ id: string; order_index: number }>).map((m) => [m.order_index, m.id] as const));
    for (const b of nuevos) {
      const id = porOrden.get(b.order_index);
      if (!id) return { ok: false, error: "No se pudieron crear los bloques nuevos." };
      idDe.set(b.clave, id);
    }
  }
  for (const b of c.bloques) if (b.existe) idDe.set(b.clave, b.clave);

  // 2 · Bloques que siguen: fechas, orden, fase, objetivo, horas y descarga.
  for (const b of c.bloques.filter((x) => x.existe)) {
    const { error } = await supabase
      .from("mesocycles")
      .update({
        start_date: b.inicio,
        end_date: b.fin,
        order_index: b.order_index,
        phase_id: idDeFase(b.phase_code),
        coach_block_objective: b.objetivo,
        weekly_hours_target: b.horas,
        loading_pattern: b.loading_pattern,
      })
      .eq("id", b.clave);
    if (error) return fallo(error, "cambiar un bloque");
  }

  // 2b · Profundidad de la descarga (columna aparte: fail-soft sin su migración).
  let avisoFactor: string | null = null;
  if (c.factoresDeDescarga.length > 0) {
    const g = await guardarFactoresDeDescarga(
      supabase,
      c.factoresDeDescarga.map((f) => ({ mesocycleId: idDe.get(f.clave) ?? f.clave, factor: f.factor })),
    );
    if (!g.ok) return g;
    avisoFactor = g.aviso;
  }

  const tipoDe = new Map(c.tiposDeSemana.map((t) => [t.lunes, t.tipo] as const));
  let entradaComoCarga = false;
  // 3 · Semanas que cambian de bloque (conservan su id: lo que cuelga de ellas —huecos del grupo, entrenos del atleta— va con ellas).
  const movidas = new Set<string>();
  for (const s of c.semanasQueSeMueven) {
    const cambios: Record<string, unknown> = { mesocycle_id: idDe.get(s.a) };
    if (tipoDe.has(s.lunes)) {
      cambios.microcycle_type = tipoDe.get(s.lunes);
      movidas.add(s.lunes);
    }
    let { error } = await supabase.from("microcycles").update(cambios).eq("id", s.id);
    if (chocaLaEntrada(error, [cambios.microcycle_type as string | undefined])) {
      entradaComoCarga = true;
      ({ error } = await supabase
        .from("microcycles")
        .update({ ...cambios, microcycle_type: "CARGA" })
        .eq("id", s.id));
    }
    if (error) return fallo(error, "mover una semana de bloque");
  }

  // 4 · Semanas nuevas.
  if (c.semanasNuevas.length > 0) {
    const filas = c.semanasNuevas.map((s) => ({ mesocycle_id: idDe.get(s.a), week_start: s.lunes, microcycle_type: tipoDe.get(s.lunes) ?? null }));
    let { error } = await supabase.from("microcycles").insert(filas);
    if (chocaLaEntrada(error, filas.map((f) => f.microcycle_type))) {
      entradaComoCarga = true;
      ({ error } = await supabase.from("microcycles").insert(filas.map((f) => ({ ...f, microcycle_type: sinEntrada(f.microcycle_type) }))));
    }
    if (error) return fallo(error, "añadir semanas");
    for (const s of c.semanasNuevas) movidas.add(s.lunes);
  }

  // 5 · Tipo de semana de las que se quedan en su bloque pero cambian de carga/descarga.
  const restantes = c.tiposDeSemana.filter((t) => !movidas.has(t.lunes));
  if (restantes.length > 0) {
    const ids = [...idDe.values()];
    for (const t of restantes) {
      const escribir = (tipo: string) =>
        supabase.from("microcycles").update({ microcycle_type: tipo }).eq("week_start", t.lunes).in("mesocycle_id", ids);
      let { error } = await escribir(t.tipo);
      if (chocaLaEntrada(error, [t.tipo])) {
        entradaComoCarga = true;
        ({ error } = await escribir("CARGA"));
      }
      if (error) return fallo(error, "cambiar el tipo de una semana");
    }
  }

  // 5b · Horas a mano de cada semana (columna aparte: fail-soft sin su migración).
  let avisoHoras: string | null = null;
  if (c.horasAMano.length > 0) {
    const g = await guardarHorasAMano(
      supabase,
      c.horasAMano.map((h) => ({ lunes: h.lunes, horas: h.horas })),
      { mesocycleIds: [...idDe.values()] },
    );
    if (!g.ok) return g;
    avisoHoras = g.aviso;
  }

  // 6 · Semanas vacías que salen del plan.
  if (c.semanasQueSeQuitan.length > 0) {
    const parada = opts.antesDeQuitarSemanas ? await opts.antesDeQuitarSemanas(c.semanasQueSeQuitan) : null;
    if (parada) return { ok: false, error: parada };
    const { error } = await supabase.from("microcycles").delete().in("id", c.semanasQueSeQuitan);
    if (error) return fallo(error, "quitar semanas vacías");
  }

  // 7 · Bloques que salen (sus semanas ya se movieron o salieron).
  if (c.bloquesQueSeQuitan.length > 0) {
    const { error } = await supabase.from("mesocycles").delete().in("id", c.bloquesQueSeQuitan);
    if (error) return fallo(error, "quitar bloques");
  }

  // 8 · Fechas del plan.
  const { error: pErr } = await supabase.from("periodizations").update({ start_date: c.inicio, end_date: c.fin }).eq("id", planId);
  if (pErr) return fallo(pErr, "cambiar las fechas del plan");

  // 8b · Subida por semana de carga del plan (columna aparte: fail-soft sin su migración).
  let avisoSubida: string | null = null;
  if (c.subidaPorSemana) {
    const g = await guardarSubidaDelPlan(supabase, planId, c.subidaPorSemana.valor);
    if (!g.ok) return g;
    avisoSubida = g.aviso;
  }

  // 9 · Casillas.
  const avisoEntrada = entradaComoCarga ? MENSAJE_ENTRADA_PENDIENTE : null;
  const juntar = (...avisos: Array<string | null>) => avisos.filter((x): x is string => !!x).join(" ") || null;
  if (c.casillas.length > 0) {
    const g = await guardarCasillas(
      supabase,
      c.casillas.map((x) => ({ mesocycleId: idDe.get(x.clave)!, tipos: x.tipos })),
    );
    if (!g.ok) return g;
    return { ok: true, data: { aviso: juntar(g.aviso, avisoEntrada, avisoFactor, avisoHoras, avisoSubida), idDeBloque: idDe } };
  }
  return { ok: true, data: { aviso: juntar(avisoEntrada, avisoFactor, avisoHoras, avisoSubida), idDeBloque: idDe } };
}
