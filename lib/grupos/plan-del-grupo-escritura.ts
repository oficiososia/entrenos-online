/**
 * plan-del-grupo-escritura.ts — LAS ESCRITURAS del plan de temporada del grupo:
 *   · crear el plan del grupo con los bloques que el entrenador eligió en el
 *     mapa de temporada (nada se decide por él; ver `crearPlanDelGrupo`);
 *   · poner, cambiar, quitar y devolver huecos (cambiar sube la revisión;
 *     quitar y devolver no: el borrado es su propia señal); el hueco guarda
 *     la duración que pidió (`duracion_pedida_s`, si la migración
 *     20261016200000 está; si no, se pone igual, sin ella) y «Aplicar» la
 *     lleva a `planned_duration_s` de cada atleta; y el marco que editó en
 *     «lo que se copia» (`marco_editado`, migración 20261017200000; sin
 *     ella, se pone igual y se avisa), que «Aplicar» lleva a cada atleta;
 *   · «Aplicar» (D4): ejecuta EXACTAMENTE las acciones de `aplicar-plan.ts`,
 *     atleta a atleta, cada uno con su lote de deshacer, y lo guarda como una
 *     versión (`group_plan_applications`) — y «Deshacer la aplicación» entera
 *     (D5). Y lo mismo SOLO, tras cada escritura del grupo
 *     (`aplicarCambiosDelGrupo`, fase 4, decisión 6): mismo planificador,
 *     misma escritura, `automatica = true` y lo que cambió a cada atleta
 *     para el aviso de su Temporada. Lo que decidió «por lesión» se escribe como SU cambio
 *     (`group_slot_overrides`, el «no pisar» de siempre) y queda registrado en
 *     `injury_adjustments` (gestión de lesiones, L2);
 *   · lo individual (D3): registrar el cambio a mano de una fila del grupo,
 *     «Volver a lo del grupo» y «Mantener el mío»;
 *   · salir del grupo (D9): lo futuro se queda como suyo, desvinculado.
 *
 * Cliente estructural; RLS decide qué es del entrenador. Ninguna regla de
 * negocio vive aquí: se calculan en los módulos puros y aquí se escriben.
 * Sin la migración 20261013200100 todas devuelven «pendiente de activar» y los
 * ganchos de las filas del atleta no hacen nada.
 *
 * Lo llaman las server actions finas de
 * `app/(app)/athletes/grupos/plan-del-grupo-actions.ts`, los caminos de
 * edición de una fila (`periodization/actions.ts`, `edit-assignment-actions.ts`,
 * `planificador-actions.ts`) y `grupos-escritura.ts` (al sacar atletas).
 */

import { camposDeOpcional } from "@/lib/periodization/sesion-opcional";
import { apuntarAntesDe } from "@/lib/temporada/ultimos-cambios-queries";
import { guardarLote, restaurarSesiones, type SesionGuardada } from "@/lib/periodization/lotes-deshacer";
import { deshacerLote } from "@/lib/periodization/lotes-deshacer";
import { isMissingColumnError, isMissingRelationError } from "@/lib/errores-de-esquema";
import { formatShortDate, todayIso } from "@/lib/periodization/utils";
import {
  erroresDelBorrador,
  faseParaGuardar,
  finDeBloque,
  finDelBorrador,
  inicioDeBloque,
  semanasDelBorrador,
  type BorradorDelMapa,
} from "@/lib/periodization/mapa-temporada/borrador";
import { tiposDeSemanaDelBorrador } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { patronAGuardar } from "@/lib/periodization/mapa-temporada/descargas";
import { guardarCasillas } from "@/lib/periodization/mapa-temporada/casillas-queries";
import { guardarFactoresDeDescarga, leerFactoresDeDescarga } from "@/lib/periodization/factor-de-descarga-queries";
import {
  mapaDeDecisionesPorLesion,
  vistaPorLesion,
  type DecisionPorLesion,
  type VistaPorLesion,
} from "@/lib/athletes/lesiones/por-lesion";
import { asegurarSemanas } from "@/lib/periodization/semanas-del-dueno-escritura";
import { copiarHorasAMano, guardarHorasAMano } from "@/lib/periodization/horas-a-mano-queries";
import {
  claveDeConflicto,
  entrenoConCabecera,
  planificarAplicacion,
  resumirAplicacion,
  type AccionDeAplicar,
  type DecisionDeConflicto,
  type FilaDelAtleta,
  type PlanDeAtleta,
  type ResumenDeAplicacion,
} from "./aplicar-plan";
import {
  diferenciasDeDosis,
  fundirCambio,
  hayDiferencia,
  tipoDeCambio,
  type CambioRegistrado,
  type DiferenciaDeDosis,
  type FotoDeEntreno,
  type GestoSobreLaFila,
} from "./cambios-del-atleta";
import { estructuraParaElAtleta, type EstructuraDelPlan } from "./estructura-del-plan";
import { coordenadaDeEntreno, resolverHueco } from "./hueco";
import { esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import {
  anotarSinDuracionPedida,
  anotarSinMarcoEditado,
  anotarSinTipoSesion,
  anotarSinAjustesPorNivel,
  anotarSinTecnicaComoElGrupo,
  faltaLaTecnicaComoElGrupo,
  faltanLosAjustesPorNivel,
  leerTecnicaComoElGrupo,
  sinAjustesPorNivel,
  sinTecnicaComoElGrupo,
  faltaElTipoSesion,
  sinTipoSesion,
  cargarParaAplicar,
  cargarTraducciones,
  faltaLaDuracionPedida,
  sinDuracionPedida,
  sinMarcoEditado,
  fichasDeEntrenos,
  type AtletaCargado,
  type DatosParaAplicar,
  type DestinoDelAtleta,
} from "./plan-del-grupo-queries";
import { cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import { colgadasDeLosHuecos } from "./colgadas-del-hueco";
import { marcoEditadoSchema, type MarcoEditado } from "@/lib/workouts/marco-editado";
import { faltaElMarcoEditado, MENSAJE_MARCO_PENDIENTE } from "@/lib/workouts/marco-editado-queries";
import { tipoSeguroAlPoner } from "@/lib/athletes/lesiones/tipo-de-sesion";
import type { TipoDeSesion } from "@/lib/periodization/mini-semana";
import { leerAjustesPorNivel, type AjustesPorNivel } from "./ajustes-por-nivel";
import { textoDeLosCambios } from "./tecnica-por-atleta";
import { cambiosDelAtleta, type CambioDelGrupo } from "@/lib/temporada/aviso-del-grupo";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";

/** Dejar a un atleta con la técnica del grupo sin su columna: lo que falta, dicho. */
export const MENSAJE_FALTA_TECNICA_COMO_EL_GRUPO =
  "Para dejarle a un atleta la técnica del grupo falta aplicar la migración 20261026220000_tecnica_como_el_grupo_en_huecos.";

/** Guardar un ajuste por nivel sin su columna: lo que falta, dicho. */
export const MENSAJE_FALTAN_AJUSTES_POR_NIVEL =
  "Para guardar lo de cada nivel falta aplicar la migración 20261025200000_ajustes_por_nivel_en_huecos.";

export type Resultado<T = null> = { ok: true; data: T } | { ok: false; error: string };

export const MENSAJE_PLAN_PENDIENTE =
  "El plan del grupo está pendiente de activar: falta aplicar la migración 20261013200100_plan_del_grupo.";

function fallo(error: { code?: string; message?: string } | null | undefined, donde: string): { ok: false; error: string } {
  if (esGruposSinActivar(error)) return { ok: false, error: MENSAJE_PLAN_PENDIENTE };
  console.error(`[plan del grupo] ${donde}`, error);
  return { ok: false, error: error?.message ?? "No se pudo guardar." };
}

/* -------------------------------------------------------------------------- */
/* Crear el plan del grupo                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Crea el plan del grupo con los bloques que el entrenador ELIGIÓ en el mapa
 * de temporada (`BorradorDelMapa`, lib/periodization/mapa-temporada/borrador.ts):
 * sus límites, su nombre u objetivo, sus horas y la casilla de cada deporte.
 * NADA se decide aquí (decisión del entrenador, 14-oct-2026: crear un plan
 * nunca escribe de un clic ni elige fases por él). Lo único que se calcula es
 * lo que la BD exige y no es una decisión suya: el `phase_id` de cada bloque
 * (`faseParaGuardar`: la que él puso en más deportes, si no la sugerida, si
 * no base) y el tipo de cada semana con el ciclo del grupo (la misma cuenta
 * del motor).
 *
 * No crea un plan que se solape con otro del grupo: ese se abre en el mapa y
 * se editan sus bloques. Si algo falla a medias, borra lo creado.
 * Se deshace con `deshacerCreacionDelPlan` (bloques-del-plan-escritura.ts).
 */
export async function crearPlanDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  args: { borrador: BorradorDelMapa; nombre?: string | null },
): Promise<Resultado<{ planId: string; semanas: number; aviso: string | null }>> {
  const b = args.borrador;
  const errores = erroresDelBorrador(b);
  if (errores.length > 0) return { ok: false, error: errores.join(" ") };

  const { data: g, error: gErr } = await supabase
    .from("athlete_groups")
    .select("id, name, recovery_cycle_weeks")
    .eq("id", grupoId)
    .maybeSingle();
  if (gErr || !g) return fallo(gErr, "leer el grupo");
  const grupo = g as { id: string; name: string; recovery_cycle_weeks: number | null };

  const inicio = b.inicio;
  const fin = finDelBorrador(b);
  const { data: ya, error: yaErr } = await supabase
    .from("periodizations")
    .select("id, name, start_date, end_date")
    .eq("group_id", grupoId)
    .lte("start_date", fin)
    .gte("end_date", inicio)
    .limit(1);
  if (yaErr) return fallo(yaErr, "comprobar si ya tiene plan");
  const solapado = ((ya ?? []) as Array<{ name: string; start_date: string; end_date: string }>)[0];
  if (solapado) {
    return {
      ok: false,
      error: `Se solapa con «${solapado.name}» (${formatShortDate(solapado.start_date)} – ${formatShortDate(solapado.end_date)}): ábrelo en el mapa y cambia sus bloques.`,
    };
  }

  const fases = await idsDeFase(supabase);
  if (!fases.ok) return fases;
  const tipos = tiposDeSemanaDelBorrador(b, grupo.recovery_cycle_weeks ?? null);
  const bloques = b.bloques.map((x, i) => ({
    phase_id: fases.data.get(faseParaGuardar(x)) ?? fases.data.get("base")!,
    start_date: inicioDeBloque(b, i),
    end_date: finDeBloque(b, i),
    order_index: i,
    loading_pattern: patronAGuardar(x.patron),
    coach_block_objective: x.objetivo,
    weekly_hours_target: x.horas_semana,
  }));
  const semanas = semanasDelBorrador(b).map((s) => ({ bloque: s.bloque, week_start: s.lunes, microcycle_type: tipos.get(s.lunes) ?? null }));

  const nombre = (args.nombre ?? "").trim() || `${grupo.name} · temporada`;
  const { data: p, error: pErr } = await supabase
    .from("periodizations")
    .insert({ group_id: grupoId, athlete_id: null, name: nombre.slice(0, 120), start_date: inicio, end_date: fin })
    .select("id")
    .single();
  if (pErr || !p) return fallo(pErr, "crear el plan del grupo");
  const planId = (p as { id: string }).id;

  const r = await insertarEstructura(supabase, planId, bloques, semanas);
  if (!r.ok) {
    await supabase.from("periodizations").delete().eq("id", planId);
    return r;
  }
  const c = await guardarCasillas(
    supabase,
    b.bloques.map((x, i) => ({ mesocycleId: r.data.mesoIdPorOrden[i]!, tipos: x.tipos })),
  );
  if (!c.ok) {
    await supabase.from("periodizations").delete().eq("id", planId);
    return c;
  }
  // La profundidad de la descarga que él ajustó (columna aparte: sin su
  // migración se guarda lo demás y se avisa).
  const conAjuste = b.bloques.flatMap((x, i) =>
    x.factor_descarga != null ? [{ mesocycleId: r.data.mesoIdPorOrden[i]!, factor: x.factor_descarga }] : [],
  );
  const f = conAjuste.length > 0 ? await guardarFactoresDeDescarga(supabase, conAjuste) : ({ ok: true, aviso: null } as const);
  if (!f.ok) {
    await supabase.from("periodizations").delete().eq("id", planId);
    return f;
  }
  // Las horas que él puso a mano en alguna semana (columna aparte, el mismo fail-soft).
  const conHoras = Object.entries(b.horas_a_mano ?? {}).flatMap(([lunes, horas]) => {
    const microcycleId = r.data.semanaIdPorLunes[lunes];
    return microcycleId ? [{ microcycleId, horas }] : [];
  });
  const h = conHoras.length > 0 ? await guardarHorasAMano(supabase, conHoras) : ({ ok: true, aviso: null } as const);
  if (!h.ok) {
    await supabase.from("periodizations").delete().eq("id", planId);
    return h;
  }
  const aviso = [c.aviso, f.aviso, h.aviso].filter((x): x is string => !!x).join(" ") || null;
  return { ok: true, data: { planId, semanas: semanas.length, aviso } };
}

/** `training_phases.code` → id, leído de BD (nunca un id escrito a mano). */
export async function idsDeFase(supabase: SupabaseLike): Promise<Resultado<Map<string, number>>> {
  const { data, error } = await supabase.from("training_phases").select("id, code");
  if (error || !data) return fallo(error, "leer las fases");
  const m = new Map(((data ?? []) as Array<{ id: number; code: string }>).map((r) => [r.code, r.id] as const));
  if (!m.has("base")) return { ok: false, error: "No encuentro las fases de entrenamiento." };
  return { ok: true, data: m };
}

/**
 * La estructura GUARDADA de un plan (sus bloques y semanas, en orden) en la
 * forma que copia «Aplicar» para un atleta sin plan (`estructuraParaElAtleta`).
 * Devuelve también las filas crudas: «Aplicar» copia de ellas la descarga y
 * las horas a mano. La usan `escribirAtleta` y la importación de lo
 * planificado de TP (lib/importacion-tp/planificadas-al-calendario-escritura.ts).
 */
export async function estructuraGuardadaDelPlan(
  supabase: SupabaseLike,
  planId: string,
  startDate: string,
  endDate: string,
): Promise<{
  bloques: Array<{ id: string; phase_id: number; start_date: string; end_date: string; order_index: number; loading_pattern: string | null }>;
  micros: Array<{ id: string; mesocycle_id: string; week_start: string; microcycle_type: string | null }>;
  estructura: EstructuraDelPlan;
}> {
  const { data: mesos } = await supabase
    .from("mesocycles")
    .select("id, phase_id, start_date, end_date, order_index, loading_pattern")
    .eq("periodization_id", planId);
  const bloques = ((mesos ?? []) as Array<{ id: string; phase_id: number; start_date: string; end_date: string; order_index: number; loading_pattern: string | null }>).sort(
    (a, b) => a.order_index - b.order_index,
  );
  const { data: microsCrudos } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, microcycle_type")
    .in("mesocycle_id", bloques.map((b) => b.id));
  const micros = (microsCrudos ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string; microcycle_type: string | null }>;
  const idx = new Map(bloques.map((b, i) => [b.id, i] as const));
  return {
    bloques,
    micros,
    estructura: {
      start_date: startDate,
      end_date: endDate,
      bloques: bloques.map(({ phase_id, start_date, end_date, order_index, loading_pattern }) => ({ phase_id, start_date, end_date, order_index, loading_pattern })),
      semanas: micros
        .map((m) => ({ bloque: idx.get(m.mesocycle_id) ?? 0, week_start: m.week_start, microcycle_type: m.microcycle_type }))
        .sort((a, b) => a.week_start.localeCompare(b.week_start)),
    },
  };
}

export async function insertarEstructura(
  supabase: SupabaseLike,
  planId: string,
  bloques: ReadonlyArray<{
    phase_id: number;
    start_date: string;
    end_date: string;
    order_index: number;
    loading_pattern: string | null;
    coach_block_objective?: string | null;
    weekly_hours_target?: number | null;
  }>,
  semanas: ReadonlyArray<{ bloque: number; week_start: string; microcycle_type: string | null }>,
): Promise<Resultado<{ semanaIdPorLunes: Record<string, string>; mesoIdPorOrden: string[] }>> {
  const { data: mesos, error: mErr } = await supabase
    .from("mesocycles")
    .insert(bloques.map((b) => ({ periodization_id: planId, ...b })))
    .select("id, order_index");
  if (mErr) return fallo(mErr, "crear los bloques");
  const idPorOrden = new Map(((mesos ?? []) as Array<{ id: string; order_index: number }>).map((m) => [m.order_index, m.id] as const));
  const filas = semanas.map((s) => ({
    mesocycle_id: idPorOrden.get(bloques[s.bloque]!.order_index)!,
    week_start: s.week_start,
    microcycle_type: s.microcycle_type,
  }));
  const { data: micros, error: sErr } = await supabase.from("microcycles").insert(filas).select("id, week_start");
  if (sErr) return fallo(sErr, "crear las semanas");
  const semanaIdPorLunes: Record<string, string> = {};
  for (const m of (micros ?? []) as Array<{ id: string; week_start: string }>) semanaIdPorLunes[m.week_start] = m.id;
  return { ok: true, data: { semanaIdPorLunes, mesoIdPorOrden: bloques.map((b) => idPorOrden.get(b.order_index)!) } };
}

/* -------------------------------------------------------------------------- */
/* Huecos                                                                      */
/* -------------------------------------------------------------------------- */

export interface HuecoNuevo {
  planId: string;
  microcycleId: string;
  dia: number;
  workoutId?: number | null;
  titulo?: string | null;
  disciplina?: string | null;
  fijado?: boolean;
  notas?: string | null;
  /**
   * La duración que pidió («Pide un entreno»), en segundos; null/ausente = no
   * la dijo. Se guarda en `duracion_pedida_s` y «Aplicar» la lleva a
   * `planned_duration_s` de cada atleta. Sin la migración 20261016200000 se
   * pone el hueco igual, sin ella (como antes).
   */
  duracionPedidaS?: number | null;
  /**
   * La distancia que pidió (m), p. ej. la planificada en TrainingPeaks;
   * null/ausente = no la dijo. Se guarda en `distancia_pedida_m` y «Aplicar»
   * la lleva a `planned_distance_m` de cada atleta.
   */
  distanciaPedidaM?: number | null;
  /**
   * El marco que editó en «lo que se copia» (`lib/workouts/marco-editado.ts`);
   * null/ausente = el calculado. Se guarda en `marco_editado` y «Aplicar» lo
   * lleva a cada atleta. Sin la migración 20261017200000 se pone el hueco
   * igual, sin él, y se avisa.
   */
  marcoEditado?: MarcoEditado | null;
  /**
   * El tipo de sesión (decisión 7 de la gestión de lesiones), si quien lo pone
   * lo sabe («Poner la semana»: el de la sesión tipo). Si no, se guarda el que
   * se puede afirmar mirando solo el hueco (gym, series, técnica;
   * `tipoSeguroAlPoner`) o nada, y «Aplicar» lo deduce. Sin la migración
   * 20261022120000 se pone el hueco igual, sin él.
   */
  tipoSesion?: TipoDeSesion | null;
  /**
   * El catálogo y sus traducciones YA leídos, para quien pone varios huecos de
   * una vez («Poner la semana» del grupo): sin él, cada `ponerHueco` los lee
   * otra vez para sacar la coordenada del entreno.
   */
  catalogo?: CatalogoPrecargado;
}

/** El índice del catálogo y las traducciones de `cargarTraducciones`, leídos una vez. */
export interface CatalogoPrecargado {
  index: Awaited<ReturnType<typeof cargarIndiceDelCatalogo>>;
  traducciones: Awaited<ReturnType<typeof cargarTraducciones>>;
}

/** La fila sin `marco_editado` (la base no tiene la columna). */
function sinElMarco<T extends Record<string, unknown>>(f: T): T {
  const c = { ...f };
  delete c.marco_editado;
  return c;
}

/** Una duración pedida válida (entero > 0) o null; `false` si la que llega no vale. */
function duracionPedida(v: number | null | undefined): number | null | false {
  if (v == null) return null;
  return Number.isInteger(v) && v > 0 ? v : false;
}

/** Una distancia pedida válida (> 0, en metros) o null; `false` si la que llega no vale. */
function distanciaPedida(v: number | null | undefined): number | null | false {
  if (v == null) return null;
  return Number.isFinite(v) && v > 0 ? Math.round(v) : false;
}

/**
 * Inserta en `group_plan_slots` con `duracion_pedida_s` y `marco_editado` si
 * los lleva y sus columnas existen; si la base dice que falta una (42703 /
 * PGRST204), lo anota para este cliente y repite SIN ella (el hueco se pone
 * como antes de su migración). `sinMarco` = llevaba marco y no se guardó.
 */
async function insertarConOpcionales<T extends { error: { code?: string; message?: string } | null }>(
  supabase: SupabaseLike,
  fila: Record<string, unknown>,
  insertar: (f: Record<string, unknown>) => PromiseLike<T>,
): Promise<{ res: T; sinMarco: boolean }> {
  const llevaMarco = "marco_editado" in fila;
  let f = { ...fila };
  if ("duracion_pedida_s" in f && sinDuracionPedida(supabase)) delete f.duracion_pedida_s;
  if ("tipo_sesion" in f && sinTipoSesion(supabase)) delete f.tipo_sesion;
  if (llevaMarco && sinMarcoEditado(supabase)) f = sinElMarco(f);
  for (let intento = 0; ; intento++) {
    const res = await insertar(f);
    if (intento < 3 && "tipo_sesion" in f && faltaElTipoSesion(res.error)) {
      anotarSinTipoSesion(supabase);
      delete f.tipo_sesion;
      continue;
    }
    if (intento < 3 && "duracion_pedida_s" in f && faltaLaDuracionPedida(res.error)) {
      anotarSinDuracionPedida(supabase);
      delete f.duracion_pedida_s;
      continue;
    }
    if (intento < 3 && "marco_editado" in f && faltaElMarcoEditado(res.error)) {
      anotarSinMarcoEditado(supabase);
      f = sinElMarco(f);
      continue;
    }
    return { res, sinMarco: llevaMarco && !("marco_editado" in f) };
  }
}

async function semanaDelPlan(supabase: SupabaseLike, planId: string, microcycleId: string): Promise<boolean> {
  const { data } = await supabase
    .from("microcycles")
    .select("id, mesocycles ( periodization_id )")
    .eq("id", microcycleId)
    .maybeSingle();
  const m = data as { mesocycles?: { periodization_id?: string } | Array<{ periodization_id?: string }> | null } | null;
  const meso = Array.isArray(m?.mesocycles) ? m?.mesocycles[0] : m?.mesocycles;
  return meso?.periodization_id === planId;
}

/** La coordenada de un entreno del catálogo para guardarla en el hueco. */
async function coordenadaParaHueco(
  supabase: SupabaseLike,
  workoutId: number,
  precargado?: CatalogoPrecargado,
): Promise<Resultado<{ discipline: string; zone: string | null; family_id: string | null; peldano: number | null; nivel_ref: number | null }>> {
  const [index, t] = precargado
    ? [precargado.index, precargado.traducciones]
    : await Promise.all([cargarIndiceDelCatalogo(supabase), cargarTraducciones(supabase)]);
  // Fuera del índice puede ser una alternativa colgada que el hueco eligió («Alternativas»).
  const c =
    coordenadaDeEntreno(index, workoutId, t) ??
    coordenadaDeEntreno(
      (await colgadasDeLosHuecos(supabase, [workoutId])).filter((r) => r.colgadaDe === workoutId),
      workoutId,
      t,
    );
  if (!c) return { ok: false, error: "Ese entreno no está en tu biblioteca de escaleras." };
  const discipline = t.discCodigoPorId.get(c.disciplineId);
  if (!discipline) return { ok: false, error: "No sé de qué disciplina es ese entreno." };
  return { ok: true, data: { discipline, zone: c.zona, family_id: c.familyId, peldano: c.peldano, nivel_ref: c.nivel } };
}

export async function ponerHueco(supabase: SupabaseLike, h: HuecoNuevo): Promise<Resultado<{ id: string; aviso: string | null }>> {
  if (!Number.isInteger(h.dia) || h.dia < 1 || h.dia > 7) return { ok: false, error: "Día no válido." };
  const duracion = duracionPedida(h.duracionPedidaS);
  if (duracion === false) return { ok: false, error: "Duración no válida." };
  const distancia = distanciaPedida(h.distanciaPedidaM);
  if (distancia === false) return { ok: false, error: "Distancia no válida." };
  const marco = h.marcoEditado == null ? null : marcoEditadoSchema.safeParse(h.marcoEditado);
  if (marco && !marco.success) return { ok: false, error: "Lo que se copia no es válido." };
  if (!(await semanaDelPlan(supabase, h.planId, h.microcycleId))) return { ok: false, error: "Esa semana no es de este plan." };
  let fila: Record<string, unknown>;
  if (h.workoutId != null) {
    const c = await coordenadaParaHueco(supabase, h.workoutId, h.catalogo);
    if (!c.ok) return c;
    fila = { ...c.data, workout_id: h.workoutId, titulo: null };
  } else {
    const titulo = (h.titulo ?? "").trim();
    if (!titulo) return { ok: false, error: "Elige un entreno o escribe qué es." };
    if (!h.disciplina) return { ok: false, error: "Di de qué disciplina es." };
    fila = { discipline: h.disciplina, zone: null, family_id: null, peldano: null, nivel_ref: null, workout_id: null, titulo: titulo.slice(0, 200) };
  }
  const { count } = await supabase
    .from("group_plan_slots")
    .select("id", { count: "exact", head: true })
    .eq("microcycle_id", h.microcycleId)
    .eq("day_of_week", h.dia)
    .is("borrado_en", null);
  const tipo =
    h.tipoSesion ??
    tipoSeguroAlPoner({ disciplina: String(fila.discipline), zona: (fila.zone as string | null) ?? null, titulo: (fila.titulo as string | null) ?? null });
  const { res, sinMarco } = await insertarConOpcionales(
    supabase,
    {
      ...fila,
      periodization_id: h.planId,
      microcycle_id: h.microcycleId,
      day_of_week: h.dia,
      orden: count ?? 0,
      fijado: h.fijado === true || h.workoutId == null,
      notas: h.notas?.trim() || null,
      ...(duracion != null ? { duracion_pedida_s: duracion } : {}),
      ...(distancia != null ? { distancia_pedida_m: distancia } : {}),
      ...(marco?.success ? { marco_editado: marco.data } : {}),
      ...(tipo ? { tipo_sesion: tipo } : {}),
    },
    (f) => supabase.from("group_plan_slots").insert(f).select("id").single() as PromiseLike<{
      data: unknown;
      error: { code?: string; message?: string } | null;
    }>,
  );
  const { data, error } = res;
  if (error || !data) return fallo(error, "poner el hueco");
  return { ok: true, data: { id: (data as { id: string }).id, aviso: sinMarco ? MENSAJE_MARCO_PENDIENTE : null } };
}

export interface CambiosDeHueco {
  dia?: number;
  microcycleId?: string;
  workoutId?: number;
  fijado?: boolean;
  notas?: string | null;
  /**
   * «Solo para los que van a esta carrera» (null = para todo el grupo). Sube
   * la revisión: al «Aplicar», a quien no va se le quita lo que tenía.
   */
  carreraId?: string | null;
  /**
   * La duración pedida (s); null = quitarla. Sube la revisión: al «Aplicar»,
   * a cada atleta le llega la nueva en `planned_duration_s`. Sin la migración
   * 20261016200000 no se guarda (y si era lo único que cambiaba, no se toca
   * nada: no hay cambio que llevar a nadie).
   */
  duracionPedidaS?: number | null;
  /** La distancia pedida (m); null = quitarla. Llega a `planned_distance_m` de cada atleta. */
  distanciaPedidaM?: number | null;
  /** El tipo de sesión (decisión 7); null = quitarlo (se deducirá). */
  tipoSesion?: TipoDeSesion | null;
  /**
   * El marco que aceptó o editó en el modal del hueco (lib/workouts/marco-del-entreno.ts);
   * null = quitarlo (sin decidir: se vuelve a proponer). «Aplicar» lo lleva a cada atleta.
   */
  marcoEditado?: MarcoEditado | null;
  /** La hora («HH:MM»); null = sin hora. */
  hora?: string | null;
  /**
   * Deja de ser de la biblioteca (el modal del hueco: «editar el texto»): sin
   * entreno, escalera ni peldaño, y llega tal cual (`titulo`) a todos. Exige `titulo`.
   */
  sinEntreno?: boolean;
  /** El texto de un hueco sin entreno de la biblioteca. */
  titulo?: string | null;
  /** La disciplina de un hueco sin entreno (la de uno de la biblioteca es la suya). */
  disciplina?: string;
  /** La zona de un hueco sin entreno. */
  zona?: string | null;
  /** Lo corregido a cada nivel (`ajustes-por-nivel.ts`); null = quitarlos todos. */
  ajustesPorNivel?: AjustesPorNivel | null;
  /** A quién se le deja la técnica del grupo tal cual (`tecnica-por-atleta.ts`); null = a todos la suya. */
  tecnicaComoElGrupo?: readonly string[] | null;
}

const DISCIPLINAS_DEL_HUECO = new Set(["natacion", "ciclismo", "carrera", "gimnasio"]);

/** Cambia un hueco y sube su revisión (así «Aplicar» sabe que cambió). */
export async function cambiarHueco(supabase: SupabaseLike, slotId: string, c: CambiosDeHueco): Promise<Resultado> {
  const { data: actual, error: lErr } = await supabase
    .from("group_plan_slots")
    .select("id, periodization_id, revision, borrado_en, workout_id")
    .eq("id", slotId)
    .maybeSingle();
  if (lErr || !actual) return fallo(lErr, "leer el hueco");
  const a = actual as { periodization_id: string; revision: number; borrado_en: string | null; workout_id?: number | null };
  if (c.workoutId != null && c.sinEntreno) return { ok: false, error: "O un entreno de la biblioteca o texto libre." };
  const quedaSinEntreno = c.sinEntreno === true || (c.workoutId == null && a.workout_id == null);
  if (a.borrado_en) return { ok: false, error: "Ese hueco está quitado." };
  const patch: Record<string, unknown> = { revision: a.revision + 1, updated_at: new Date().toISOString() };
  if (c.dia != null) {
    if (!Number.isInteger(c.dia) || c.dia < 1 || c.dia > 7) return { ok: false, error: "Día no válido." };
    patch.day_of_week = c.dia;
  }
  if (c.microcycleId != null) {
    if (!(await semanaDelPlan(supabase, a.periodization_id, c.microcycleId))) return { ok: false, error: "Esa semana no es de este plan." };
    patch.microcycle_id = c.microcycleId;
  }
  if (c.workoutId != null) {
    const co = await coordenadaParaHueco(supabase, c.workoutId);
    if (!co.ok) return co;
    Object.assign(patch, co.data, { workout_id: c.workoutId, titulo: null });
    // Otro entreno, otro tipo: el que se puede afirmar del nuevo (o nada: se deducirá).
    if (c.tipoSesion === undefined && !sinTipoSesion(supabase)) {
      patch.tipo_sesion = tipoSeguroAlPoner({ disciplina: co.data.discipline, zona: co.data.zone });
    }
  }
  if (c.sinEntreno) {
    const titulo = (c.titulo ?? "").trim();
    if (!titulo) return { ok: false, error: "Escribe qué es el entreno." };
    Object.assign(patch, { workout_id: null, family_id: null, peldano: null, nivel_ref: null, fijado: false, titulo: titulo.slice(0, 200) });
    if (c.tipoSesion === undefined && !sinTipoSesion(supabase)) patch.tipo_sesion = null;
  } else if (c.titulo !== undefined) {
    // El título solo es el contenido de un hueco sin entreno: en uno de la biblioteca manda el entreno.
    if (!quedaSinEntreno) return { ok: false, error: "El título se escribe en un entreno libre." };
    const titulo = (c.titulo ?? "").trim();
    if (!titulo) return { ok: false, error: "Escribe qué es el entreno." };
    patch.titulo = titulo.slice(0, 200);
  }
  if (c.disciplina !== undefined || c.zona !== undefined) {
    if (!quedaSinEntreno) return { ok: false, error: "El deporte y la zona de un entreno de la biblioteca son los suyos." };
    if (c.disciplina !== undefined) {
      if (!DISCIPLINAS_DEL_HUECO.has(c.disciplina)) return { ok: false, error: "Deporte no válido." };
      patch.discipline = c.disciplina;
    }
    if (c.zona !== undefined) patch.zone = c.zona || null;
  }
  if (c.hora !== undefined) {
    if (c.hora != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.hora)) return { ok: false, error: "Hora no válida." };
    patch.scheduled_time = c.hora;
  }
  if (c.distanciaPedidaM !== undefined) {
    const d = distanciaPedida(c.distanciaPedidaM);
    if (d === false) return { ok: false, error: "Distancia no válida." };
    patch.distancia_pedida_m = d;
  }
  if (c.tipoSesion !== undefined && !sinTipoSesion(supabase)) patch.tipo_sesion = c.tipoSesion;
  if (c.ajustesPorNivel !== undefined) {
    if (sinAjustesPorNivel(supabase)) return { ok: false, error: MENSAJE_FALTAN_AJUSTES_POR_NIVEL };
    patch.ajustes_por_nivel = leerAjustesPorNivel(c.ajustesPorNivel);
  }
  if (c.tecnicaComoElGrupo !== undefined) {
    if (sinTecnicaComoElGrupo(supabase)) return { ok: false, error: MENSAJE_FALTA_TECNICA_COMO_EL_GRUPO };
    patch.tecnica_como_el_grupo = leerTecnicaComoElGrupo(c.tecnicaComoElGrupo);
  }
  if (c.marcoEditado !== undefined) {
    if (c.marcoEditado != null && !marcoEditadoSchema.safeParse(c.marcoEditado).success) return { ok: false, error: "Marco no válido." };
    if (!sinMarcoEditado(supabase)) patch.marco_editado = c.marcoEditado;
  }
  if (c.fijado != null && !c.sinEntreno) patch.fijado = c.fijado;
  if (c.notas !== undefined) patch.notas = c.notas?.trim() || null;
  if (c.carreraId !== undefined) patch.carrera_id = c.carreraId;
  if (c.duracionPedidaS !== undefined) {
    const d = duracionPedida(c.duracionPedidaS);
    if (d === false) return { ok: false, error: "Duración no válida." };
    patch.duracion_pedida_s = d;
  }
  // Sin la columna, la duración no se guarda; si era lo ÚNICO que cambiaba,
  // no se toca nada (subir la revisión sin cambio reemplazaría a todos al
  // «Aplicar»).
  const soloDuracion = Object.keys(c).every((k) => k === "duracionPedidaS" || c[k as keyof CambiosDeHueco] === undefined);
  const actualizar = (f: Record<string, unknown>) =>
    supabase.from("group_plan_slots").update(f).eq("id", slotId) as PromiseLike<{ error: { code?: string; message?: string } | null }>;
  const sinLaDuracion = () => {
    const f = { ...patch };
    delete f.duracion_pedida_s;
    return f;
  };
  const llevaDuracion = "duracion_pedida_s" in patch;
  if (llevaDuracion && sinDuracionPedida(supabase) && soloDuracion) return { ok: true, data: null };
  let res = await actualizar(llevaDuracion && sinDuracionPedida(supabase) ? sinLaDuracion() : patch);
  if ("tipo_sesion" in patch && faltaElTipoSesion(res.error)) {
    anotarSinTipoSesion(supabase);
    delete patch.tipo_sesion;
    res = await actualizar(llevaDuracion && sinDuracionPedida(supabase) ? sinLaDuracion() : patch);
  }
  if ("ajustes_por_nivel" in patch && faltanLosAjustesPorNivel(res.error)) {
    anotarSinAjustesPorNivel(supabase);
    return { ok: false, error: MENSAJE_FALTAN_AJUSTES_POR_NIVEL };
  }
  if ("tecnica_como_el_grupo" in patch && faltaLaTecnicaComoElGrupo(res.error)) {
    anotarSinTecnicaComoElGrupo(supabase);
    return { ok: false, error: MENSAJE_FALTA_TECNICA_COMO_EL_GRUPO };
  }
  if (llevaDuracion && faltaLaDuracionPedida(res.error)) {
    anotarSinDuracionPedida(supabase);
    if (soloDuracion) return { ok: true, data: null };
    res = await actualizar(sinLaDuracion());
  }
  if ("marco_editado" in patch && faltaElMarcoEditado(res.error)) {
    anotarSinMarcoEditado(supabase);
    delete patch.marco_editado;
    res = await actualizar(llevaDuracion && sinDuracionPedida(supabase) ? sinLaDuracion() : patch);
  }
  if (res.error) return fallo(res.error, "cambiar el hueco");
  return { ok: true, data: null };
}

/**
 * Quita (o devuelve) un hueco: borrado en blando. NO toca la revisión: el
 * borrado (`borrado_en`) ya es la señal para «Aplicar» (quita a los atletas lo
 * que el grupo quitó), y quitar y devolver no le cambia nada a nadie. Con la
 * revisión subida dos veces, el siguiente «Aplicar» reemplazaba a todos lo que
 * ya tenían igual y abría conflictos fantasma donde lo cambiaste a mano.
 * `updated_at` sí cambia: es lo que cuenta «pendiente de aplicar».
 */
export async function quitarHueco(supabase: SupabaseLike, slotId: string, devolver = false): Promise<Resultado> {
  const { data: actual, error: lErr } = await supabase
    .from("group_plan_slots")
    .select("id")
    .eq("id", slotId)
    .maybeSingle();
  if (lErr || !actual) return fallo(lErr, "leer el hueco");
  const ahora = new Date().toISOString();
  const { error } = await supabase
    .from("group_plan_slots")
    .update({ borrado_en: devolver ? null : ahora, updated_at: ahora })
    .eq("id", slotId);
  if (error) return fallo(error, devolver ? "devolver el hueco" : "quitar el hueco");
  return { ok: true, data: null };
}

/* -------------------------------------------------------------------------- */
/* Vista previa de «Aplicar»                                                   */
/* -------------------------------------------------------------------------- */

/** Una acción de la vista previa, con nombres en vez de ids. */
export interface AccionVista {
  tipo: AccionDeAplicar["tipo"];
  huecoId: string;
  fechaDelGrupo: string;
  fecha: string | null;
  /** Lo que entra (o lo que tiene ahora en conflicto). */
  titulo: string | null;
  /** Lo que tenía (reemplazar). */
  antes: string | null;
  aviso: string | null;
  movido: boolean;
  porque: string | null;
  /** En un conflicto: lo que el grupo le daría ahora (para ver los dos lado a lado). */
  delGrupo?: string | null;
  /** En un conflicto: lo que cambia entre los dos (duración, distancia, hora); vacío = solo el entreno. */
  diferencias?: DiferenciaDeDosis[];
  /** Una sesión «por lesión»: lo del grupo y lo adaptado, y lo que decidió. */
  porLesion?: VistaPorLesion;
  /** Su técnica en el nado del grupo («PMD → PUÑOS (agarre / codo caído)»); ausente = la del grupo. */
  tecnica?: string;
}

/** Lo que pinta la fila «por lesión: …» de la vista previa. */
export interface AtletaVista {
  athleteId: string;
  nombre: string;
  destino: string;
  resumen: PlanDeAtleta["resumen"];
  escribe: boolean;
  acciones: AccionVista[];
}

export interface VistaPrevia {
  plan: { id: string; nombre: string };
  resumen: ResumenDeAplicacion;
  atletas: AtletaVista[];
}

function textoDeDestino(d: DestinoDelAtleta): string {
  if (d.tipo === "vinculado") return `En su plan «${d.nombre}»`;
  if (d.tipo === "enlazar") return `Se enlaza a su plan «${d.nombre}» (las semanas con entrenos suyos no se pisan)`;
  return "Se le crea un plan con la estructura del grupo";
}

function planificar(
  datos: DatosParaAplicar,
  decisiones: ReadonlyMap<string, DecisionDeConflicto>,
  hoy: string,
  todos?: string[],
  porLesion?: ReadonlyMap<string, DecisionPorLesion>,
) {
  return planificarAplicacion({
    huecos: datos.huecos,
    semanasDelGrupo: datos.semanasDelGrupo,
    atletas: datos.atletas,
    index: datos.index,
    niveles: datos.traducciones,
    hoy,
    decisiones,
    todosLosHuecos: todos,
    discCodigoPorId: datos.traducciones.discCodigoPorId,
    fases: datos.fases,
    nombresDeFamilias: datos.nombresDeFamilias,
    decisionesPorLesion: porLesion,
    tecnicaDelGrupoEn: datos.tecnicaDelGrupoEn,
    textosDeNatacion: datos.textosDeNatacion,
  });
}

async function aVista(supabase: SupabaseLike, datos: DatosParaAplicar, planes: PlanDeAtleta[]): Promise<AtletaVista[]> {
  const ids: number[] = [];
  const filaPorId = new Map<string, FilaDelAtleta>();
  for (const a of datos.atletas) for (const f of a.filas) filaPorId.set(f.id, f);
  // En un conflicto, lo que el grupo le daría ahora (a su nivel): «ver los dos».
  const huecoPorId = new Map(datos.huecos.map((h) => [h.id, h] as const));
  const atletaDe = new Map(datos.atletas.map((a) => [a.athleteId, a] as const));
  const delGrupoAhora = new Map<
    string,
    { workoutId: number | null; titulo: string | null; duracionS: number | null; distanciaM: number | null; hora: string | null }
  >();
  for (const p of planes) {
    const at = atletaDe.get(p.athleteId)!;
    for (const a of p.acciones) {
      if (a.tipo !== "conflicto" && a.tipo !== "mantener") continue;
      const h = huecoPorId.get(a.huecoId);
      if (!h) continue;
      // Como lo escribiría «Aplicar» (con la cabecera de su deporte si es texto).
      const r = entrenoConCabecera(
        resolverHueco({
          hueco: h,
          index: datos.index,
          niveles: datos.traducciones,
          nivelDelAtleta: at.niveles[h.disciplina] ?? null,
          nivelPorDefecto: at.nivelPorDefecto,
        }),
        h.disciplina,
      );
      // Lo planificado como lo escribiría «Aplicar»: lo de su nivel, si no lo pedido en el hueco.
      delGrupoAhora.set(`${p.athleteId}:${a.huecoId}`, {
        workoutId: r.workoutId,
        titulo: r.titulo,
        duracionS: r.duracionS ?? h.duracionPedidaS ?? null,
        distanciaM: r.distanciaM ?? h.distanciaPedidaM ?? null,
        hora: h.hora ?? null,
      });
      if (r.workoutId != null) ids.push(r.workoutId);
    }
  }
  for (const p of planes) {
    for (const a of p.acciones) {
      if (a.tipo === "por_lesion") {
        if (a.delGrupo.entreno.workoutId != null) ids.push(a.delGrupo.entreno.workoutId);
        if (a.antes?.workoutId != null) ids.push(a.antes.workoutId);
        if ("por" in a.ajuste && a.ajuste.por.workoutId != null) ids.push(a.ajuste.por.workoutId);
        for (const alt of a.ajuste.alternativas) if (alt.accion === "sustituir" && alt.por.workoutId != null) ids.push(alt.por.workoutId);
      }
      if (a.tipo === "crear" || a.tipo === "reemplazar") {
        if (a.entreno.workoutId != null) ids.push(a.entreno.workoutId);
        if (a.tipo === "reemplazar" && a.antes.workoutId != null) ids.push(a.antes.workoutId);
      }
      // «Tu cambio se respeta» también se nombra: sin su título salía «Entreno 2483».
      if ((a.tipo === "conflicto" || a.tipo === "mantener" || a.tipo === "respetado") && a.override.assignmentId) {
        const w = filaPorId.get(a.override.assignmentId)?.workoutId;
        if (w != null) ids.push(w);
      }
    }
  }
  const fichas = await fichasDeEntrenos(supabase, ids);
  const nombre = (w: number | null, t: string | null) => t ?? (w != null ? (fichas.get(w)?.titulo ?? `Entreno ${w}`) : null);
  // La dosis que manda: la planificada, si no la del bloque del entreno (como la tarjeta).
  const ficha = (w: number | null) => (w != null ? fichas.get(w) : undefined);
  const atletaPorId = new Map(datos.atletas.map((a) => [a.athleteId, a] as const));
  return planes.map((p) => ({
    athleteId: p.athleteId,
    nombre: p.nombre,
    destino: textoDeDestino(atletaPorId.get(p.athleteId)!.destino),
    resumen: p.resumen,
    escribe: p.escribe,
    acciones: p.acciones
      .filter((a) => a.tipo !== "sin_cambio")
      .map((a): AccionVista => {
        const base = { tipo: a.tipo, huecoId: a.huecoId, fechaDelGrupo: a.fechaDelGrupo };
        if (a.tipo === "crear") {
          return {
            ...base,
            fecha: a.fecha,
            titulo: nombre(a.entreno.workoutId, a.entreno.titulo),
            antes: null,
            aviso: a.aviso,
            movido: a.movidoA != null,
            porque: null,
            ...(a.tecnica ? { tecnica: textoDeLosCambios(a.tecnica) } : {}),
          };
        }
        if (a.tipo === "reemplazar") {
          return {
            ...base,
            fecha: a.fecha,
            titulo: nombre(a.entreno.workoutId, a.entreno.titulo),
            antes: nombre(a.antes.workoutId, a.antes.titulo),
            aviso: a.aviso,
            movido: a.movidoA != null,
            porque: a.adoptado ? "Adoptas lo del grupo" : null,
            ...(a.tecnica ? { tecnica: textoDeLosCambios(a.tecnica) } : {}),
          };
        }
        if (a.tipo === "quitar") {
          return { ...base, fecha: a.fecha, titulo: null, antes: null, aviso: null, movido: false, porque: a.motivo === "hueco_borrado" ? "El grupo quitó este hueco" : a.motivo === "no_va" ? "Ya no va a la carrera de ese hueco" : "Estaba repetida" };
        }
        if (a.tipo === "conflicto" || a.tipo === "mantener" || a.tipo === "respetado") {
          const f = a.override.assignmentId ? filaPorId.get(a.override.assignmentId) : null;
          const g = delGrupoAhora.get(`${p.athleteId}:${a.huecoId}`);
          const diferencias =
            f && g
              ? diferenciasDeDosis(
                  {
                    duracionS: f.duracionS ?? ficha(f.workoutId)?.duracionS ?? null,
                    distanciaM: f.distanciaM ?? ficha(f.workoutId)?.metros ?? null,
                    hora: f.hora,
                  },
                  {
                    duracionS: g.duracionS ?? ficha(g.workoutId)?.duracionS ?? null,
                    distanciaM: g.distanciaM ?? ficha(g.workoutId)?.metros ?? null,
                    // Un hueco sin hora no le quita la suya: no se compara.
                    hora: g.hora ?? undefined,
                  },
                )
              : undefined;
          return {
            delGrupo: g ? nombre(g.workoutId, g.titulo) : null,
            diferencias,
            ...base,
            fecha: null,
            titulo: f ? nombre(f.workoutId, f.titulo) : null,
            antes: null,
            aviso: null,
            movido: false,
            porque: a.override.tipo === "quitado" ? "Lo quitaste para este atleta" : a.override.tipo === "movido" ? "Lo moviste para este atleta" : "Lo cambiaste para este atleta",
          };
        }
        if (a.tipo === "por_lesion") {
          return {
            ...base,
            fecha: a.fecha,
            titulo: nombre(a.delGrupo.entreno.workoutId, a.delGrupo.entreno.titulo),
            antes: a.antes ? nombre(a.antes.workoutId, a.antes.titulo) : null,
            aviso: a.aviso,
            movido: a.movidoA != null,
            porque: a.ajuste.porque,
            delGrupo: nombre(a.delGrupo.entreno.workoutId, a.delGrupo.entreno.titulo),
            porLesion: vistaPorLesion(a.ajuste, a.decision, a.elegida, a.escritura, nombre),
          };
        }
        if (a.tipo === "sin_dia") return { ...base, fecha: null, titulo: null, antes: null, aviso: null, movido: false, porque: a.porque };
        if (a.tipo === "no_va") {
          return { ...base, fecha: null, titulo: null, antes: null, aviso: null, movido: false, porque: "Es solo para los que van a esa carrera" };
        }
        if (a.tipo === "semana_suya") {
          return { ...base, fecha: null, titulo: null, antes: null, aviso: null, movido: false, porque: `Esa semana ya tiene ${a.entrenosSuyos} entreno${a.entrenosSuyos === 1 ? "" : "s"} suyo${a.entrenosSuyos === 1 ? "" : "s"}: no se pisa` };
        }
        return { ...base, fecha: null, titulo: null, antes: null, aviso: null, movido: false, porque: null };
      }),
  }));
}

function mapaDeDecisiones(decisiones: Record<string, DecisionDeConflicto> | undefined): Map<string, DecisionDeConflicto> {
  const m = new Map<string, DecisionDeConflicto>();
  for (const [k, v] of Object.entries(decisiones ?? {})) if (v === "adoptar" || v === "mantener") m.set(k, v);
  return m;
}

/** Lo que decide en la vista previa: los conflictos (D6) y las sesiones por lesión. */
export interface OpcionesDeAplicar {
  decisiones?: Record<string, DecisionDeConflicto>;
  porLesion?: Record<string, DecisionPorLesion>;
  soloAtletas?: readonly string[];
  hoy?: string;
}

export async function previsualizarAplicacion(
  supabase: SupabaseLike,
  planId: string,
  opts: OpcionesDeAplicar = {},
): Promise<Resultado<VistaPrevia>> {
  const c = await cargarParaAplicar(supabase, planId, { soloAtletas: opts.soloAtletas });
  if (!c.ok) return { ok: false, error: c.pendiente ? MENSAJE_PLAN_PENDIENTE : c.error };
  const planes = planificar(c.data, mapaDeDecisiones(opts.decisiones), opts.hoy ?? todayIso(), undefined, mapaDeDecisionesPorLesion(opts.porLesion));
  return {
    ok: true,
    data: { plan: { id: c.data.plan.id, nombre: c.data.plan.nombre }, resumen: resumirAplicacion(planes), atletas: await aVista(supabase, c.data, planes) },
  };
}

/* -------------------------------------------------------------------------- */
/* Aplicar                                                                     */
/* -------------------------------------------------------------------------- */

interface LoteDeAtleta {
  athlete_id: string;
  periodization_id: string;
  lote_id: string | null;
  plan_creado: boolean;
  plan_enlazado: boolean;
}

interface OverrideCrudo extends Record<string, unknown> {
  athlete_id: string;
  slot_id: string;
}

/** Un override que «Aplicar» creó donde no había (al deshacer, se quita). */
interface OverrideCreado {
  athlete_id: string;
  slot_id: string;
}

export interface ResultadoAplicar {
  applicationId: string | null;
  version: number;
  resumen: ResumenDeAplicacion;
  errores: Array<{ nombre: string; error: string }>;
}

/**
 * Escribe lo que toca a UN atleta. Devuelve su lote y los overrides que cambió
 * (para deshacer). Exportada para su test contra Postgres (`duracion-en-huecos.test.ts`);
 * en la app la llaman `aplicarPlanDelGrupo` y «Volver a lo del grupo».
 */
export async function escribirAtleta(
  supabase: SupabaseLike,
  datos: DatosParaAplicar,
  atleta: AtletaCargado,
  plan: PlanDeAtleta,
  applicationId: string | null,
  etiqueta: string,
): Promise<Resultado<{ lote: LoteDeAtleta; overridesAntes: OverrideCrudo[]; overridesCreados: OverrideCreado[] }>> {
  // 1 · Su plan.
  let athletePlanId: string;
  let semanaIdPorLunes = { ...atleta.semanaIdPorLunes };
  let planCreado = false;
  let planEnlazado = false;
  if (atleta.destino.tipo === "crear") {
    const leida = await estructuraGuardadaDelPlan(supabase, datos.plan.id, datos.plan.start_date, datos.plan.end_date);
    const { bloques, micros, estructura: estGrupo } = leida;
    const est = estructuraParaElAtleta(estGrupo, atleta.destino.cicloPropio);
    const { data: p, error: pErr } = await supabase
      .from("periodizations")
      .insert({ athlete_id: atleta.athleteId, group_plan_id: datos.plan.id, name: datos.plan.nombre, start_date: est.start_date, end_date: est.end_date })
      .select("id")
      .single();
    if (pErr || !p) return fallo(pErr, `crear el plan de ${atleta.nombre}`);
    athletePlanId = (p as { id: string }).id;
    const r = await insertarEstructura(supabase, athletePlanId, est.bloques, est.semanas);
    if (!r.ok) {
      await supabase.from("periodizations").delete().eq("id", athletePlanId);
      return r;
    }
    // La copia lleva también la profundidad de la descarga de cada bloque
    // (mismos bloques, mismo orden). Fail-soft: sin la columna, no se copia.
    const factores = await leerFactoresDeDescarga(supabase, bloques.map((b) => b.id));
    const copia = bloques.flatMap((b, i) => {
      const f = factores.porBloque.get(b.id);
      const destino = r.data.mesoIdPorOrden[i];
      return f != null && destino ? [{ mesocycleId: destino, factor: f }] : [];
    });
    if (copia.length > 0) {
      const g = await guardarFactoresDeDescarga(supabase, copia);
      if (!g.ok) console.error(`[aplicar] copiar la descarga a ${atleta.nombre}`, g.error);
    }
    // Y las horas puestas a mano en alguna semana (mismo lunes). Fail-soft igual.
    const h = await copiarHorasAMano(supabase, micros, r.data.semanaIdPorLunes);
    if (!h.ok) console.error(`[aplicar] copiar las horas a mano a ${atleta.nombre}`, h.error);
    semanaIdPorLunes = r.data.semanaIdPorLunes;
    planCreado = true;
  } else {
    athletePlanId = atleta.destino.planId;
    // «Últimos cambios» del atleta: la temporada entera antes de que el grupo la toque (fail-soft).
    await apuntarAntesDe(supabase, { planId: athletePlanId, tipo: "grupo", donde: atleta.nombre });
    if (atleta.destino.tipo === "enlazar") {
      const { error } = await supabase.from("periodizations").update({ group_plan_id: datos.plan.id }).eq("id", athletePlanId);
      if (error) return fallo(error, `enlazar el plan de ${atleta.nombre}`);
      planEnlazado = true;
    }
  }

  // 1b · Las semanas que su plan aún no tiene (temporada continua, 23-oct-2026):
  //      se crean solas, vacías y sin bloque, con el único camino para eso.
  const faltan = [
    ...new Set(plan.acciones.flatMap((a) => ("weekStart" in a && !semanaIdPorLunes[a.weekStart] ? [a.weekStart] : []))),
  ];
  if (faltan.length > 0) {
    const r = await asegurarSemanas(supabase, { tipo: "atleta", id: atleta.athleteId }, faltan);
    if (!r.ok) return { ok: false, error: `${atleta.nombre}: ${r.error}` };
    for (const s of r.data.semanas) semanaIdPorLunes[s.lunes] = s.microcycleId;
  }

  // 2 · Lo de antes de lo que se toca (para deshacer exacto).
  const tocadas = plan.acciones.flatMap((a) =>
    a.tipo === "reemplazar" || a.tipo === "quitar"
      ? [a.assignmentId]
      : a.tipo === "por_lesion" && a.escritura && a.assignmentId
        ? [a.assignmentId]
        : [],
  );
  const borradas: SesionGuardada[] = [];
  for (let i = 0; i < tocadas.length; i += 200) {
    const { data, error } = await supabase.from("workout_assignments").select("*").in("id", tocadas.slice(i, i + 200));
    if (error) return fallo(error, `leer el calendario de ${atleta.nombre}`);
    for (const f of (data ?? []) as Array<Record<string, unknown>>) borradas.push({ fila: f, items: [] });
  }

  // 3 · Crear.
  const nuevas = plan.acciones
    .filter((a): a is Extract<AccionDeAplicar, { tipo: "crear" }> => a.tipo === "crear")
    .flatMap((a) => {
      const microcycleId = semanaIdPorLunes[a.weekStart];
      return microcycleId ? [filaDeCrear(a, microcycleId, applicationId, !sinMarcoEditado(supabase))] : [];
    });
  const creadas: string[] = [];
  for (let i = 0; i < nuevas.length; i += 200) {
    const lote = nuevas.slice(i, i + 200);
    let { data, error } = await supabase.from("workout_assignments").insert(lote).select("id");
    if (error && faltaElMarcoEditado(error)) {
      anotarSinMarcoEditado(supabase);
      ({ data, error } = await supabase.from("workout_assignments").insert(lote.map(sinElMarco)).select("id"));
    }
    if (error) return fallo(error, `poner los entrenos de ${atleta.nombre}`);
    for (const r of (data ?? []) as Array<{ id: string }>) creadas.push(r.id);
  }

  // 4 · Reemplazar en su sitio (mismo id: sus mensajes y su feedback siguen enganchados).
  for (const a of plan.acciones) {
    if (a.tipo !== "reemplazar") continue;
    const microcycle_id = semanaIdPorLunes[a.weekStart];
    if (!microcycle_id) continue;
    const cambio = cambioDeReemplazar(a, microcycle_id, applicationId, !sinMarcoEditado(supabase));
    const reemplazar = (f: Record<string, unknown>) =>
      supabase.from("workout_assignments").update(f).eq("id", a.assignmentId).eq("status", "planned") as PromiseLike<{
        error: { code?: string; message?: string } | null;
      }>;
    let { error } = await reemplazar(cambio);
    if (error && faltaElMarcoEditado(error)) {
      anotarSinMarcoEditado(supabase);
      ({ error } = await reemplazar(sinElMarco(cambio)));
    }
    if (error) return fallo(error, `cambiar un entreno de ${atleta.nombre}`);
    creadas.push(a.assignmentId);
  }

  // 5 · Quitar.
  const quitar = plan.acciones.flatMap((a) => (a.tipo === "quitar" ? [a.assignmentId] : []));
  if (quitar.length > 0) {
    const { error } = await supabase.from("workout_assignments").delete().in("id", quitar).eq("status", "planned");
    if (error) return fallo(error, `quitar entrenos de ${atleta.nombre}`);
  }

  // 6 · Conflictos decididos.
  const adoptados = plan.acciones.flatMap((a) => (a.tipo === "reemplazar" && a.adoptado ? [a.huecoId] : []));
  const mantenidos = plan.acciones.filter((a): a is Extract<AccionDeAplicar, { tipo: "mantener" }> => a.tipo === "mantener");
  const decididos = [...adoptados, ...mantenidos.map((m) => m.huecoId)];
  let overridesAntes: OverrideCrudo[] = [];
  if (decididos.length > 0) {
    const { data } = await supabase
      .from("group_slot_overrides")
      .select("*")
      .eq("athlete_id", atleta.athleteId)
      .in("slot_id", decididos);
    overridesAntes = (data ?? []) as OverrideCrudo[];
    if (adoptados.length > 0) {
      const { error } = await supabase.from("group_slot_overrides").delete().eq("athlete_id", atleta.athleteId).in("slot_id", adoptados);
      if (error) return fallo(error, `adoptar lo del grupo en ${atleta.nombre}`);
    }
    for (const m of mantenidos) {
      const { error } = await supabase
        .from("group_slot_overrides")
        .update({ revision_vista: m.revisionDelGrupo, actualizado_en: new Date().toISOString() })
        .eq("athlete_id", atleta.athleteId)
        .eq("slot_id", m.huecoId);
      if (error) return fallo(error, `mantener lo de ${atleta.nombre}`);
    }
  }

  // 6b · Por lesión: lo que decidió se escribe y queda como SU cambio (el
  // grupo no lo vuelve a pisar), con su registro en `injury_adjustments`.
  const overridesCreados: OverrideCreado[] = [];
  const pl = await escribirPorLesion(supabase, atleta, plan, semanaIdPorLunes, applicationId);
  if (!pl.ok) return pl;
  creadas.push(...pl.data.creadas);
  overridesAntes.push(...pl.data.overridesAntes);
  overridesCreados.push(...pl.data.overridesCreados);

  // 7 · Su lote de deshacer (el «Deshacer» de su plan de siempre también lo ve).
  const loteId = await guardarLote(supabase, {
    periodizationId: athletePlanId,
    tipo: "grupo",
    resumen: etiqueta,
    contenido: { creadas, borradas, rejilla_creada: [], rejilla_antes: [], sellos_antes: [] },
  });

  return {
    ok: true,
    data: {
      lote: { athlete_id: atleta.athleteId, periodization_id: athletePlanId, lote_id: loteId, plan_creado: planCreado, plan_enlazado: planEnlazado },
      overridesAntes,
      overridesCreados,
    },
  };
}

/**
 * La fila NUEVA de una acción «crear» de «Aplicar». PURA. `conMarco` = la
 * base tiene `marco_editado`.
 */
export function filaDeCrear(
  a: Extract<AccionDeAplicar, { tipo: "crear" }>,
  microcycleId: string,
  applicationId: string | null,
  conMarco: boolean,
): Record<string, unknown> {
  return {
    microcycle_id: microcycleId,
    scheduled_date: a.fecha,
    workout_id: a.entreno.workoutId,
    custom_description: a.entreno.workoutId == null ? a.entreno.titulo : null,
    status: "planned",
    // Es trabajo del entrenador (su plan del grupo): el motor no escribe
    // encima de esta semana (semanas-del-entrenador.ts).
    is_manual_override: true,
    group_slot_id: a.huecoId,
    group_slot_revision: a.revision,
    group_application_id: applicationId,
    grupo_aviso: a.aviso,
    // La hora del hueco (`group_plan_slots.scheduled_time`). Solo si la hay.
    ...(a.hora != null ? { scheduled_time: a.hora } : {}),
    // La duración pedida del hueco, con la semántica del camino del atleta
    // (el resto en Z1-Z2 lo añade `relleno.ts` al copiar). Solo si la hay.
    ...(a.duracionS != null ? { planned_duration_s: a.duracionS } : {}),
    // La distancia pedida del hueco (p. ej. la planificada en TP). Solo si la hay.
    ...(a.distanciaM != null ? { planned_distance_m: a.distanciaM } : {}),
    // El marco editado del hueco, alrededor de la principal de SU nivel. Solo si lo hay.
    ...(a.marcoEditado != null && conMarco ? { marco_editado: a.marcoEditado } : {}),
    // «Opcional» viaja del grupo al atleta (fase 6); sin la columna, no se escribe.
    ...camposDeOpcional(a),
  };
}

/**
 * Lo que se escribe EN SU SITIO (mismo id) en una acción «reemplazar» de
 * «Aplicar». PURA. La hora solo si el hueco la dice: un hueco sin hora no le
 * quita la suya.
 */
export function cambioDeReemplazar(
  a: Extract<AccionDeAplicar, { tipo: "reemplazar" }>,
  microcycleId: string,
  applicationId: string | null,
  conMarco: boolean,
): Record<string, unknown> {
  return {
    microcycle_id: microcycleId,
    scheduled_date: a.fecha,
    workout_id: a.entreno.workoutId,
    custom_description: a.entreno.workoutId == null ? a.entreno.titulo : null,
    session_id: null,
    planned_tss: null,
    planned_duration_s: a.duracionS ?? null,
    planned_distance_m: a.distanciaM ?? null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    is_manual_override: true,
    group_slot_revision: a.revision,
    group_application_id: applicationId,
    grupo_aviso: a.aviso,
    ...(a.hora != null ? { scheduled_time: a.hora } : {}),
    // El marco del hueco (o ninguno: el calculado), si la base tiene la columna.
    ...(conMarco ? { marco_editado: a.marcoEditado ?? null } : {}),
    ...camposDeOpcional(a),
  };
}

/**
 * Escribe las sesiones «por lesión» que él decidió (con plan de gestión, la
 * propuesta aceptada; lo que está por decidir NO se escribe): la fila del
 * atleta (crear, reemplazar en su sitio o quitar), su override `cambiado` /
 * `quitado` con lo que tenía el grupo (así el próximo «Aplicar» lo respeta y,
 * si el grupo cambia el hueco, sale el conflicto de siempre) y el registro en
 * `injury_adjustments` (para devolverlo al alta). El registro es fail-soft: lo
 * que manda es el override.
 */
async function escribirPorLesion(
  supabase: SupabaseLike,
  atleta: AtletaCargado,
  plan: PlanDeAtleta,
  semanaIdPorLunes: Record<string, string>,
  applicationId: string | null,
): Promise<Resultado<{ creadas: string[]; overridesAntes: OverrideCrudo[]; overridesCreados: OverrideCreado[] }>> {
  const creadas: string[] = [];
  const overridesAntes: OverrideCrudo[] = [];
  const overridesCreados: OverrideCreado[] = [];
  const acciones = plan.acciones.filter(
    (a): a is Extract<AccionDeAplicar, { tipo: "por_lesion" }> => a.tipo === "por_lesion" && a.escritura != null,
  );
  for (const a of acciones) {
    const esc = a.escritura!;
    let assignmentId = a.assignmentId;
    let despues: FotoDeEntreno | null = null;
    if (esc.tipo === "quitar") {
      if (assignmentId) {
        const { error } = await supabase.from("workout_assignments").delete().eq("id", assignmentId).eq("status", "planned");
        if (error) return fallo(error, `quitar un entreno de ${atleta.nombre}`);
      }
      assignmentId = null;
    } else {
      const microcycle_id = semanaIdPorLunes[a.weekStart];
      if (!microcycle_id) continue;
      const fila: Record<string, unknown> = {
        microcycle_id,
        scheduled_date: a.fecha,
        workout_id: esc.workoutId,
        custom_description: esc.workoutId == null ? esc.titulo : null,
        planned_duration_s: esc.duracionS,
        planned_distance_m: esc.distanciaM,
        is_manual_override: true,
        group_slot_revision: a.revision,
        group_application_id: applicationId,
        grupo_aviso: a.aviso,
        // La hora del hueco, si la dice (si no, no se toca la suya).
        ...(a.hora != null ? { scheduled_time: a.hora } : {}),
        ...(sinMarcoEditado(supabase) ? {} : { marco_editado: esc.marcoEditado }),
      };
      if (assignmentId) {
        const cambio = { ...fila, session_id: null, planned_tss: null, override_warmup_session_id: null, override_cooldown_session_id: null };
        const reemplazar = (f: Record<string, unknown>) =>
          supabase.from("workout_assignments").update(f).eq("id", assignmentId!).eq("status", "planned") as PromiseLike<{
            error: { code?: string; message?: string } | null;
          }>;
        let { error } = await reemplazar(cambio);
        if (error && faltaElMarcoEditado(error)) {
          anotarSinMarcoEditado(supabase);
          ({ error } = await reemplazar(sinElMarco(cambio)));
        }
        if (error) return fallo(error, `adaptar un entreno de ${atleta.nombre}`);
      } else {
        const nueva = { ...fila, status: "planned", group_slot_id: a.huecoId };
        const insertar = (f: Record<string, unknown>) =>
          supabase.from("workout_assignments").insert(f).select("id").single() as PromiseLike<{
            data: unknown;
            error: { code?: string; message?: string } | null;
          }>;
        let { data, error } = await insertar(nueva);
        if (error && faltaElMarcoEditado(error)) {
          anotarSinMarcoEditado(supabase);
          ({ data, error } = await insertar(sinElMarco(nueva)));
        }
        if (error || !data) return fallo(error, `poner un entreno adaptado de ${atleta.nombre}`);
        assignmentId = (data as { id: string }).id;
      }
      creadas.push(assignmentId!);
      despues = { fecha: a.fecha, titulo: esc.titulo, workoutId: esc.workoutId };
    }

    // Su cambio frente al grupo: lo que tenía el grupo → lo que tiene ahora.
    const antesDelGrupo: FotoDeEntreno = {
      fecha: a.fecha,
      titulo: a.delGrupo.entreno.workoutId == null ? a.delGrupo.entreno.titulo : null,
      workoutId: a.delGrupo.entreno.workoutId,
      disciplina: a.delGrupo.disciplina,
      zona: a.delGrupo.zona,
    };
    const { data: previo } = await supabase
      .from("group_slot_overrides")
      .select("*")
      .eq("athlete_id", atleta.athleteId)
      .eq("slot_id", a.huecoId)
      .maybeSingle();
    if (previo) overridesAntes.push(previo as OverrideCrudo);
    else overridesCreados.push({ athlete_id: atleta.athleteId, slot_id: a.huecoId });
    const { data: ov, error: oErr } = await supabase
      .from("group_slot_overrides")
      .upsert(
        {
          athlete_id: atleta.athleteId,
          slot_id: a.huecoId,
          tipo: esc.tipo === "quitar" ? "quitado" : "cambiado",
          assignment_id: assignmentId,
          revision_vista: a.revision,
          antes: antesDelGrupo,
          despues,
          actualizado_en: new Date().toISOString(),
        },
        { onConflict: "athlete_id,slot_id" },
      )
      .select("id")
      .single();
    if (oErr) return fallo(oErr, `guardar como cambio de ${atleta.nombre}`);

    const { error: rErr } = await supabase.from("injury_adjustments").insert({
      injury_id: a.ajuste.lesion.injuryId,
      athlete_id: atleta.athleteId,
      stage_id: a.ajuste.lesion.stageId,
      assignment_id: assignmentId,
      slot_id: a.huecoId,
      override_id: (ov as { id: string } | null)?.id ?? null,
      application_id: applicationId,
      accion: esc.accion,
      antes: antesDelGrupo,
      despues,
      porque: a.ajuste.porque.slice(0, 500),
    });
    if (rErr) console.error(`[plan del grupo] registrar el ajuste por lesión de ${atleta.nombre}:`, rErr.message);
  }
  return { ok: true, data: { creadas, overridesAntes, overridesCreados } };
}

/**
 * «Aplicar»: recalcula la vista previa (nunca se fía de la del navegador) y
 * escribe atleta a atleta. Un atleta que falla no para a los demás: su error
 * va al resultado. Todo queda en UNA versión con sus lotes, deshacible de una
 * vez (`deshacerAplicacion`).
 */
export async function aplicarPlanDelGrupo(
  supabase: SupabaseLike,
  planId: string,
  opts: OpcionesDeAplicar = {},
): Promise<Resultado<ResultadoAplicar>> {
  const c = await cargarParaAplicar(supabase, planId, { soloAtletas: opts.soloAtletas });
  if (!c.ok) return { ok: false, error: c.pendiente ? MENSAJE_PLAN_PENDIENTE : c.error };
  const datos = c.data;
  const planes = planificar(datos, mapaDeDecisiones(opts.decisiones), opts.hoy ?? todayIso(), undefined, mapaDeDecisionesPorLesion(opts.porLesion));
  return escribirLaAplicacion(supabase, planId, datos, planes, { automatica: false });
}

/**
 * Abre la versión de una aplicación (`group_plan_applications`) con el número
 * siguiente. Dos escrituras a la vez pueden pedir el mismo número (UNIQUE
 * periodization_id + version): se reintenta con el siguiente. La automática
 * lleva `automatica = true` (migración 20261220150000; la manual no la nombra,
 * así funciona igual sin ella). Exportada para su test contra Postgres.
 */
export async function abrirAplicacion(
  supabase: SupabaseLike,
  planId: string,
  frase: string,
  automatica: boolean,
): Promise<Resultado<{ applicationId: string; version: number }>> {
  for (let intento = 0; intento < 3; intento++) {
    const { data: ultimas, error: vErr } = await supabase
      .from("group_plan_applications")
      .select("version")
      .eq("periodization_id", planId)
      .order("version", { ascending: false })
      .limit(1);
    if (vErr) return fallo(vErr, "leer la versión");
    const version = (((ultimas ?? []) as Array<{ version: number }>)[0]?.version ?? 0) + 1;
    const { data: ap, error: aErr } = await supabase
      .from("group_plan_applications")
      .insert({ periodization_id: planId, version, resumen: { frase }, lotes: [], ...(automatica ? { automatica: true } : {}) })
      .select("id")
      .single();
    if (aErr && (aErr as { code?: string }).code === "23505") continue;
    if (aErr || !ap) return fallo(aErr, "guardar la versión");
    return { ok: true, data: { applicationId: (ap as { id: string }).id, version } };
  }
  return { ok: false, error: "Otra aplicación del grupo se estaba guardando a la vez. Vuelve a intentarlo." };
}

/**
 * Ejecuta EXACTAMENTE lo planificado, atleta a atleta, en UNA versión con sus
 * lotes de deshacer. Lo comparten «Aplicar» (a mano) y la aplicación
 * automática de cada cambio del grupo (`aplicarCambiosDelGrupo`, fase 4); la
 * automática guarda además, por atleta, lo que le cambió (`cambios`, para el
 * aviso de su Temporada: `lib/temporada/aviso-del-grupo.ts`).
 */
async function escribirLaAplicacion(
  supabase: SupabaseLike,
  planId: string,
  datos: DatosParaAplicar,
  planes: PlanDeAtleta[],
  opts: { automatica: boolean },
): Promise<Resultado<ResultadoAplicar>> {
  const resumen = resumirAplicacion(planes);
  const abierta = await abrirAplicacion(supabase, planId, resumen.frase, opts.automatica);
  if (!abierta.ok) return abierta;
  const { applicationId, version } = abierta.data;
  const cambiosPorAtleta = opts.automatica ? await cambiosParaElAviso(supabase, datos, planes) : null;

  const lotes: LoteDeAtleta[] = [];
  const overridesAntes: OverrideCrudo[] = [];
  const overridesCreados: OverrideCreado[] = [];
  const errores: Array<{ nombre: string; error: string }> = [];
  const atletaPorId = new Map(datos.atletas.map((a) => [a.athleteId, a] as const));
  for (const p of planes) {
    if (!p.escribe) continue;
    try {
      const etiqueta = opts.automatica ? `Cambio del grupo · versión ${version}` : `Plan del grupo · versión ${version}`;
      const r = await escribirAtleta(supabase, datos, atletaPorId.get(p.athleteId)!, p, applicationId, etiqueta);
      if (r.ok) {
        lotes.push(r.data.lote);
        overridesAntes.push(...r.data.overridesAntes);
        overridesCreados.push(...r.data.overridesCreados);
      } else errores.push({ nombre: p.nombre, error: r.error });
    } catch (err) {
      errores.push({ nombre: p.nombre, error: err instanceof Error ? err.message : "Error inesperado." });
    }
  }

  const { error: uErr } = await supabase
    .from("group_plan_applications")
    .update({
      lotes,
      resumen: {
        frase: resumen.frase,
        overrides_antes: overridesAntes,
        overrides_creados: overridesCreados,
        por_atleta: planes.map((p) => {
          const fila = { athlete_id: p.athleteId, nombre: p.nombre, ...p.resumen };
          // Al que le falló no le cambió nada: su aviso no debe decir que sí.
          if (!cambiosPorAtleta) return fila;
          const fallido = errores.some((e) => e.nombre === p.nombre);
          return { ...fila, cambios: fallido || !p.escribe ? [] : (cambiosPorAtleta.get(p.athleteId) ?? []) };
        }),
        errores,
      },
    })
    .eq("id", applicationId);
  if (uErr) console.error("[plan del grupo] guardar los lotes de la versión", uErr.message);

  return { ok: true, data: { applicationId, version, resumen, errores } };
}

/** Lo que cada atleta va a ver en su aviso, con los títulos de los entrenos (no ids). */
async function cambiosParaElAviso(
  supabase: SupabaseLike,
  datos: DatosParaAplicar,
  planes: readonly PlanDeAtleta[],
): Promise<Map<string, CambioDelGrupo[]>> {
  const filaPorId = new Map<string, FilaDelAtleta>();
  for (const a of datos.atletas) for (const f of a.filas) filaPorId.set(f.id, f);
  const ids: number[] = [];
  for (const p of planes) {
    for (const a of p.acciones) {
      if (a.tipo === "crear" || a.tipo === "reemplazar") {
        if (a.entreno.workoutId != null) ids.push(a.entreno.workoutId);
      } else if (a.tipo === "por_lesion") {
        if (a.delGrupo.entreno.workoutId != null) ids.push(a.delGrupo.entreno.workoutId);
      } else if (a.tipo === "quitar") {
        const w = filaPorId.get(a.assignmentId)?.workoutId;
        if (w != null) ids.push(w);
      }
    }
  }
  let fichas = new Map<number, { titulo?: string | null }>();
  try {
    fichas = ids.length > 0 ? await fichasDeEntrenos(supabase, ids) : fichas;
  } catch (err) {
    console.error("[plan del grupo] títulos para el aviso", err);
  }
  // Un texto sin su cabecera de deporte («Carrera» + salto): el aviso ya dice qué sesión es.
  const texto = (t: string) => (partirLibre(t).cuerpo.trim() || t.trim()).slice(0, 200);
  const titulo = (w: number | null, t: string | null) => (t ? texto(t) : w != null ? (fichas.get(w)?.titulo ?? `Entreno ${w}`) : null);
  const filaQuitada = (id: string) => {
    const f = filaPorId.get(id);
    return f ? { workoutId: f.workoutId, titulo: f.titulo } : null;
  };
  return new Map(planes.map((p) => [p.athleteId, cambiosDelAtleta(p.acciones, titulo, filaQuitada)] as const));
}

/* -------------------------------------------------------------------------- */
/* Los cambios del grupo llegan solos (fase 4, decisión 6)                     */
/* -------------------------------------------------------------------------- */

/** Lo que hizo la aplicación automática de un cambio del grupo. */
export interface AplicadoSolo {
  applicationId: string | null;
  /** Atletas a los que se les escribió algo. */
  atletas: number;
  /** Sesiones que entran, cambian o salen en total. */
  sesiones: number;
  errores: Array<{ nombre: string; error: string }>;
}

const NADA_APLICADO: AplicadoSolo = { applicationId: null, atletas: 0, sesiones: 0, errores: [] };

/**
 * ¿Está la migración 20261220150000 (`group_plan_applications.automatica`)?
 * Sin ella, lo automático se apaga en silencio y todo queda como hoy (el
 * «Aplicar» a mano sigue). `null` = no se pudo saber por otro motivo.
 */
async function hayAplicacionAutomatica(supabase: SupabaseLike): Promise<boolean | null> {
  const { error } = await supabase.from("group_plan_applications").select("id").eq("automatica", true).limit(1);
  if (!error) return true;
  if (isMissingColumnError(error) || isMissingRelationError(error) || esGruposSinActivar(error)) return false;
  console.error("[plan del grupo] comprobar la aplicación automática", error.message);
  return null;
}

/** Los atletas que YA reciben este plan del grupo (su plan está vinculado a él). */
export async function atletasQueRecibenElPlan(supabase: SupabaseLike, planId: string): Promise<string[] | null> {
  const { data, error } = await supabase.from("periodizations").select("athlete_id").eq("group_plan_id", planId);
  if (error) {
    if (!isMissingColumnError(error) && !esGruposSinActivar(error)) console.error("[plan del grupo] leer quién recibe el plan", error.message);
    return null;
  }
  return [...new Set(((data ?? []) as Array<{ athlete_id: string | null }>).flatMap((r) => (r.athlete_id ? [r.athlete_id] : [])))];
}

/** El plan del grupo de una sesión del grupo (también si está quitada). null = no se pudo leer. */
export async function planDeLaSesionDelGrupo(supabase: SupabaseLike, slotId: string): Promise<string | null> {
  const { data, error } = await supabase.from("group_plan_slots").select("periodization_id").eq("id", slotId).maybeSingle();
  if (error || !data) return null;
  return (data as { periodization_id: string }).periodization_id ?? null;
}

/**
 * LOS CAMBIOS DEL GRUPO LLEGAN SOLOS (decisión 6): tras cada escritura en el
 * plan del grupo (poner, cambiar, mover o quitar una sesión, duplicar una
 * semana, poner la semana tipo) se aplica a sus atletas con EL MISMO
 * planificador y la misma escritura que «Aplicar»:
 *   · solo a los que ya lo reciben (plan vinculado): el primer alta de un
 *     atleta sigue siendo el «Aplicar» a mano, con su vista previa;
 *   · de hoy en adelante: lo pasado y lo hecho no se tocan;
 *   · lo cambiado a mano (`group_slot_overrides`, «Mantener el suyo») se
 *     respeta, y un choque NUNCA se resuelve solo (decisión 8): sin
 *     decisiones, el planificador lo deja como está y lo marca;
 *   · queda como una versión con `automatica = true` y sus lotes de deshacer,
 *     con lo que le cambió a cada atleta para su aviso.
 * Si nada cambia en nadie, no se guarda versión (y no hay aviso). Sin la
 * migración, no hace nada.
 */
export async function aplicarCambiosDelGrupo(
  supabase: SupabaseLike,
  planId: string,
  opts: { hoy?: string } = {},
): Promise<Resultado<AplicadoSolo>> {
  const hay = await hayAplicacionAutomatica(supabase);
  if (hay === false) return { ok: true, data: NADA_APLICADO };
  if (hay === null) return { ok: false, error: "No he podido comprobar si los cambios del grupo se aplican solos." };
  const reciben = await atletasQueRecibenElPlan(supabase, planId);
  if (reciben == null) return { ok: false, error: "No he podido leer qué atletas reciben el plan del grupo." };
  if (reciben.length === 0) return { ok: true, data: NADA_APLICADO };

  const c = await cargarParaAplicar(supabase, planId, { soloAtletas: reciben });
  if (!c.ok) return c.pendiente ? { ok: true, data: NADA_APLICADO } : { ok: false, error: c.error };
  const datos: DatosParaAplicar = { ...c.data, atletas: c.data.atletas.filter((a) => a.destino.tipo === "vinculado") };
  const planes = planificar(datos, new Map(), opts.hoy ?? todayIso());
  if (!planes.some((p) => p.escribe)) return { ok: true, data: NADA_APLICADO };

  const r = await escribirLaAplicacion(supabase, planId, datos, planes, { automatica: true });
  if (!r.ok) return r;
  const fallaron = new Set(r.data.errores.map((e) => e.nombre));
  const escritos = planes.filter((p) => p.escribe && !fallaron.has(p.nombre));
  const sesiones = escritos.reduce((n, p) => n + p.resumen.entran + p.resumen.cambian + p.resumen.quitan + p.resumen.porLesion, 0);
  return { ok: true, data: { applicationId: r.data.applicationId, atletas: escritos.length, sesiones, errores: r.data.errores } };
}

/**
 * Lo mismo, para llamarlo DESPUÉS de que la escritura del grupo ya se guardó:
 * nunca falla la escritura del entrenador. Un fallo se registra y se dice
 * (`aviso`), y el «Aplicar» a mano sigue ahí para recuperarlo.
 */
export async function aplicarCambiosDelGrupoTrasEscribir(
  supabase: SupabaseLike,
  planId: string | null | undefined,
): Promise<{ aplicado: AplicadoSolo | null; aviso: string | null }> {
  if (!planId) return { aplicado: null, aviso: null };
  try {
    const r = await aplicarCambiosDelGrupo(supabase, planId);
    if (!r.ok) {
      console.error("[plan del grupo] aplicar solo", r.error);
      return { aplicado: null, aviso: "Guardado en el grupo, pero no ha llegado a sus atletas: usa «Aplicar»." };
    }
    if (r.data.errores.length > 0) {
      console.error("[plan del grupo] aplicar solo: atletas con error", r.data.errores);
      const nombres = r.data.errores.map((e) => e.nombre).join(", ");
      return { aplicado: r.data, aviso: `No ha llegado a ${nombres}: usa «Aplicar».` };
    }
    return { aplicado: r.data, aviso: null };
  } catch (err) {
    console.error("[plan del grupo] aplicar solo", err);
    return { aplicado: null, aviso: "Guardado en el grupo, pero no ha llegado a sus atletas: usa «Aplicar»." };
  }
}

/* -------------------------------------------------------------------------- */
/* Deshacer la aplicación entera (D5)                                          */
/* -------------------------------------------------------------------------- */

export async function deshacerAplicacion(
  supabase: SupabaseLike,
  applicationId: string,
): Promise<Resultado<{ atletas: number; errores: string[] }>> {
  const { data, error } = await supabase
    .from("group_plan_applications")
    .select("id, periodization_id, version, lotes, resumen, deshecho_en")
    .eq("id", applicationId)
    .maybeSingle();
  if (error || !data) return fallo(error, "leer la aplicación");
  const ap = data as {
    periodization_id: string;
    version: number;
    lotes: LoteDeAtleta[] | null;
    resumen: { overrides_antes?: OverrideCrudo[]; overrides_creados?: OverrideCreado[] } | null;
    deshecho_en: string | null;
  };
  if (ap.deshecho_en) return { ok: false, error: "Esa aplicación ya estaba deshecha." };
  const { data: vivas } = await supabase
    .from("group_plan_applications")
    .select("id, version")
    .eq("periodization_id", ap.periodization_id)
    .is("deshecho_en", null)
    .order("version", { ascending: false })
    .limit(1);
  const ultima = ((vivas ?? []) as Array<{ id: string }>)[0];
  if (ultima && ultima.id !== applicationId) return { ok: false, error: "Solo se puede deshacer la última aplicación del grupo." };

  const errores: string[] = [];
  let atletas = 0;
  for (const l of ap.lotes ?? []) {
    if (l.lote_id) {
      const r = await deshacerLote(supabase, l.lote_id);
      if (!r.ok) {
        errores.push(r.error);
        continue;
      }
    }
    atletas += 1;
    if (l.plan_creado) {
      // El plan que se le creó: si se ha quedado vacío, se va con la aplicación.
      const { data: mesos } = await supabase.from("mesocycles").select("id").eq("periodization_id", l.periodization_id);
      const mesoIds = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
      const { data: micros } = mesoIds.length > 0 ? await supabase.from("microcycles").select("id").in("mesocycle_id", mesoIds) : { data: [] };
      const microIds = ((micros ?? []) as Array<{ id: string }>).map((m) => m.id);
      const { count } = microIds.length > 0
        ? await supabase.from("workout_assignments").select("id", { count: "exact", head: true }).in("microcycle_id", microIds)
        : { count: 0 };
      if ((count ?? 0) === 0) await supabase.from("periodizations").delete().eq("id", l.periodization_id);
    } else if (l.plan_enlazado) {
      await supabase.from("periodizations").update({ group_plan_id: null }).eq("id", l.periodization_id);
    }
  }
  // Los cambios «por lesión» que esta aplicación creó donde no había: fuera.
  for (const o of ap.resumen?.overrides_creados ?? []) {
    const { error: cErr } = await supabase.from("group_slot_overrides").delete().eq("athlete_id", o.athlete_id).eq("slot_id", o.slot_id);
    if (cErr) errores.push("No he podido quitar un cambio por lesión de esta aplicación.");
  }
  const antes = ap.resumen?.overrides_antes ?? [];
  if (antes.length > 0) {
    const { error: oErr } = await supabase.from("group_slot_overrides").upsert(antes, { onConflict: "athlete_id,slot_id" });
    if (oErr) errores.push("No he podido devolver tus cambios a mano tal como estaban.");
  }
  // Su registro de ajustes por lesión queda como deshecho (fail-soft: sin la migración, no hay nada).
  const { error: aErr } = await supabase
    .from("injury_adjustments")
    .update({ revertido_en: new Date().toISOString() })
    .eq("application_id", applicationId)
    .is("revertido_en", null);
  if (aErr && !isMissingRelationError(aErr)) console.error("[plan del grupo] marcar deshechos los ajustes por lesión:", aErr.message);
  await supabase.from("group_plan_applications").update({ deshecho_en: new Date().toISOString() }).eq("id", applicationId);
  return { ok: true, data: { atletas, errores } };
}

/* -------------------------------------------------------------------------- */
/* Lo individual: registrar, volver, mantener                                  */
/* -------------------------------------------------------------------------- */

/** Lo que hace falta saber de una fila del grupo ANTES de tocarla. */
export interface FilaDelGrupoAntes {
  assignmentId: string;
  athleteId: string;
  slotId: string;
  revision: number;
  foto: FotoDeEntreno;
}

/**
 * Antes de editar/mover/quitar una fila: ¿es del grupo? Devuelve su foto
 * (lo que tenía el grupo para este atleta). FAIL-SOFT: sin la migración, sin
 * vínculo o ante cualquier error, `null` y el camino sigue como siempre.
 */
export async function antesDeTocarFila(supabase: SupabaseLike, assignmentId: string): Promise<FilaDelGrupoAntes | null> {
  try {
    // Primero, solo la columna del vínculo: sin la migración da 42703 y aquí
    // se acaba (en silencio: es el estado esperado antes de aplicarla).
    const { data, error } = await supabase
      .from("workout_assignments")
      .select(
        "id, scheduled_date, scheduled_time, workout_id, custom_description, override_warmup_session_id, override_cooldown_session_id, planned_duration_s, planned_distance_m, group_slot_id",
      )
      .eq("id", assignmentId)
      .maybeSingle();
    if (error) {
      if (!isMissingColumnError(error) && !isMissingRelationError(error)) {
        console.warn("[plan del grupo] leer la fila antes de tocarla:", error.message);
      }
      return null;
    }
    const r = data as {
      id: string;
      scheduled_date: string;
      scheduled_time?: string | null;
      workout_id: number | null;
      custom_description: string | null;
      override_warmup_session_id: string | null;
      override_cooldown_session_id: string | null;
      planned_duration_s?: number | null;
      planned_distance_m?: number | string | null;
      group_slot_id: string | null;
    } | null;
    if (!r?.group_slot_id) return null;
    const [hRes, aRes, wRes] = await Promise.all([
      supabase.from("group_plan_slots").select("revision, discipline, zone").eq("id", r.group_slot_id).maybeSingle(),
      supabase
        .from("workout_assignments")
        .select("microcycles ( mesocycles ( periodizations ( athlete_id ) ) )")
        .eq("id", assignmentId)
        .maybeSingle(),
      r.workout_id != null
        ? supabase.from("workouts").select("description").eq("id", r.workout_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    const uno = <T,>(v: unknown): T | null => (Array.isArray(v) ? (v[0] as T) : (v as T)) ?? null;
    const mc = uno<{ mesocycles?: unknown }>((aRes.data as { microcycles?: unknown } | null)?.microcycles);
    const me = uno<{ periodizations?: unknown }>(mc?.mesocycles);
    const pe = uno<{ athlete_id?: string | null }>(me?.periodizations);
    const hueco = hRes.data as { revision: number; discipline: string; zone: string | null } | null;
    if (!pe?.athlete_id || !hueco) return null;
    return {
      assignmentId: r.id,
      athleteId: pe.athlete_id,
      slotId: r.group_slot_id,
      revision: hueco.revision,
      foto: {
        fecha: r.scheduled_date,
        titulo: r.custom_description ?? (wRes.data as { description?: string | null } | null)?.description ?? null,
        workoutId: r.workout_id,
        disciplina: hueco.discipline,
        zona: hueco.zone,
        calentamiento: r.override_warmup_session_id ?? null,
        vueltaACalma: r.override_cooldown_session_id ?? null,
        duracionS: r.planned_duration_s ?? null,
        distanciaM: numeroONulo(r.planned_distance_m),
        hora: r.scheduled_time ?? null,
      },
    };
  } catch {
    return null;
  }
}

/** Foto de la fila AHORA (después del cambio). */
async function fotoActual(supabase: SupabaseLike, assignmentId: string): Promise<FotoDeEntreno | null> {
  const { data } = await supabase
    .from("workout_assignments")
    .select(
      "scheduled_date, scheduled_time, workout_id, custom_description, override_warmup_session_id, override_cooldown_session_id, planned_duration_s, planned_distance_m, workouts ( description )",
    )
    .eq("id", assignmentId)
    .maybeSingle();
  const r = data as {
    scheduled_date: string;
    scheduled_time?: string | null;
    workout_id: number | null;
    custom_description: string | null;
    override_warmup_session_id: string | null;
    override_cooldown_session_id: string | null;
    planned_duration_s?: number | null;
    planned_distance_m?: number | string | null;
    workouts?: unknown;
  } | null;
  if (!r) return null;
  const w = (Array.isArray(r.workouts) ? r.workouts[0] : r.workouts) as { description?: string | null } | null;
  return {
    fecha: r.scheduled_date,
    titulo: r.custom_description ?? w?.description ?? null,
    workoutId: r.workout_id,
    calentamiento: r.override_warmup_session_id ?? null,
    vueltaACalma: r.override_cooldown_session_id ?? null,
    duracionS: r.planned_duration_s ?? null,
    distanciaM: numeroONulo(r.planned_distance_m),
    hora: r.scheduled_time ?? null,
  };
}

/** `numeric` de PostgREST (puede llegar como texto) → número, o null. */
function numeroONulo(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Después de editar/mover/quitar una fila del grupo: REGISTRA el cambio
 * individual (D3), fundido con el que ya hubiera para ese atleta y hueco. Si
 * algo falla, lo dice en el log y no tumba el gesto del entrenador (que ya se
 * hizo): el riesgo es que el próximo «Aplicar» lo trate como sin tocar, y por
 * eso se loguea como error.
 *
 * `marca`: la marca «Opcional» de antes y de ahora, cuando el gesto es
 * marcarla a mano (`sesion-opcional-escritura.ts`, M6). Las fotos no la leen
 * (la columna puede no existir): la pone quien la sabe.
 */
export async function registrarCambioIndividual(
  supabase: SupabaseLike,
  antesDeTocar: FilaDelGrupoAntes | null,
  gesto: GestoSobreLaFila,
  marca?: { antes: boolean; ahora: boolean },
): Promise<void> {
  if (!antesDeTocar) return;
  const antes = marca ? { ...antesDeTocar, foto: { ...antesDeTocar.foto, opcional: marca.antes } } : antesDeTocar;
  try {
    const foto = gesto === "quitar" ? null : await fotoActual(supabase, antes.assignmentId);
    const despues = foto && marca ? { ...foto, opcional: marca.ahora } : foto;
    // Mover al MISMO día no es un cambio; guardar sin cambiar nada, tampoco.
    if (gesto === "mover" && despues && despues.fecha === antes.foto.fecha) return;
    if (gesto === "editar" && despues && !hayDiferencia({ tipo: "cambiado", antes: antes.foto, despues })) return;
    const { data: prev } = await supabase
      .from("group_slot_overrides")
      .select("tipo, antes, despues, assignment_id, revision_vista")
      .eq("athlete_id", antes.athleteId)
      .eq("slot_id", antes.slotId)
      .maybeSingle();
    const previo = prev
      ? ({
          tipo: (prev as { tipo: CambioRegistrado["tipo"] }).tipo,
          antes: (prev as { antes: FotoDeEntreno }).antes,
          despues: (prev as { despues: FotoDeEntreno | null }).despues,
          assignmentId: (prev as { assignment_id: string | null }).assignment_id,
          revisionVista: (prev as { revision_vista: number }).revision_vista,
        } satisfies CambioRegistrado)
      : null;
    const c = fundirCambio(previo, {
      tipo: tipoDeCambio(gesto),
      antes: antes.foto,
      despues,
      assignmentId: gesto === "quitar" ? null : antes.assignmentId,
      revisionVista: antes.revision,
    });
    const { error } = await supabase.from("group_slot_overrides").upsert(
      {
        athlete_id: antes.athleteId,
        slot_id: antes.slotId,
        tipo: c.tipo,
        assignment_id: c.assignmentId,
        revision_vista: c.revisionVista,
        antes: c.antes,
        despues: c.despues,
        actualizado_en: new Date().toISOString(),
      },
      { onConflict: "athlete_id,slot_id" },
    );
    if (error) console.error("[plan del grupo] registrar el cambio individual:", error.message);
  } catch (err) {
    console.error("[plan del grupo] registrar el cambio individual:", err);
  }
}

/**
 * El «Deshacer» de «Quitar» devolvió una fila del grupo: la lápida sobra. Si
 * antes de quitarla ya estaba cambiada, vuelve a «cambiado»; si no, el
 * override se va (la fila vuelve a ser del grupo). Fail-soft.
 */
export async function alDevolverFilaDelGrupo(supabase: SupabaseLike, fila: Record<string, unknown>): Promise<void> {
  const slotId = typeof fila.group_slot_id === "string" ? fila.group_slot_id : null;
  const id = typeof fila.id === "string" ? fila.id : null;
  if (!slotId || !id) return;
  try {
    const antes = await antesDeTocarFila(supabase, id);
    if (!antes) return;
    const { data } = await supabase
      .from("group_slot_overrides")
      .select("tipo, antes")
      .eq("athlete_id", antes.athleteId)
      .eq("slot_id", slotId)
      .maybeSingle();
    const o = data as { tipo: string; antes: FotoDeEntreno } | null;
    if (!o || o.tipo !== "quitado") return;
    const igual = o.antes.workoutId === antes.foto.workoutId && o.antes.fecha === antes.foto.fecha;
    if (igual) {
      await supabase.from("group_slot_overrides").delete().eq("athlete_id", antes.athleteId).eq("slot_id", slotId);
    } else {
      await supabase
        .from("group_slot_overrides")
        .update({
          tipo: o.antes.workoutId === antes.foto.workoutId ? "movido" : "cambiado",
          assignment_id: id,
          despues: antes.foto,
          actualizado_en: new Date().toISOString(),
        })
        .eq("athlete_id", antes.athleteId)
        .eq("slot_id", slotId);
    }
  } catch (err) {
    console.error("[plan del grupo] devolver la fila:", err);
  }
}

/** Devuelve sesiones con su id (el «Deshacer» de quitar) y arregla su lápida. */
export async function devolverSesionesDelGrupo(supabase: SupabaseLike, guardadas: readonly SesionGuardada[]) {
  const r = await restaurarSesiones(supabase, guardadas);
  if (r.ok) for (const g of guardadas) await alDevolverFilaDelGrupo(supabase, g.fila);
  return r;
}

/** «Visto»: el porqué de una fila movida de día ya está revisado. */
export async function marcarRevisado(supabase: SupabaseLike, assignmentId: string): Promise<Resultado> {
  const { error } = await supabase.from("workout_assignments").update({ grupo_aviso: null }).eq("id", assignmentId);
  if (error) return fallo(error, "marcar revisado");
  return { ok: true, data: null };
}

/** «Mantener el mío»: el conflicto se cierra; la fila sigue siendo tuya. */
export async function mantenerElMio(supabase: SupabaseLike, athleteId: string, slotId: string): Promise<Resultado> {
  const { data: h, error: hErr } = await supabase.from("group_plan_slots").select("revision").eq("id", slotId).maybeSingle();
  if (hErr || !h) return fallo(hErr, "leer el hueco");
  const { error } = await supabase
    .from("group_slot_overrides")
    .update({ revision_vista: (h as { revision: number }).revision, actualizado_en: new Date().toISOString() })
    .eq("athlete_id", athleteId)
    .eq("slot_id", slotId);
  if (error) return fallo(error, "mantener el tuyo");
  return { ok: true, data: null };
}

/**
 * «Volver a lo del grupo» en UN hueco de UN atleta: borra tu cambio y le
 * aplica la versión vigente del hueco (a su nivel, en su día), con su lote de
 * deshacer. Si el hueco cae en una semana ya vivida o hecha, no se toca y se
 * dice.
 */
export async function volverALoDelGrupo(
  supabase: SupabaseLike,
  athleteId: string,
  slotId: string,
  hoy: string = todayIso(),
): Promise<Resultado<{ hecho: string }>> {
  const { data: h, error: hErr } = await supabase
    .from("group_plan_slots")
    .select("periodization_id")
    .eq("id", slotId)
    .maybeSingle();
  if (hErr || !h) return fallo(hErr, "leer el hueco");
  const planId = (h as { periodization_id: string }).periodization_id;
  const c = await cargarParaAplicar(supabase, planId, { soloAtletas: [athleteId] });
  if (!c.ok) return { ok: false, error: c.pendiente ? MENSAJE_PLAN_PENDIENTE : c.error };
  const atleta = c.data.atletas[0];
  if (!atleta) return { ok: false, error: "Este atleta ya no está en el grupo." };

  const { data: ov } = await supabase
    .from("group_slot_overrides")
    .select("*")
    .eq("athlete_id", athleteId)
    .eq("slot_id", slotId)
    .maybeSingle();

  const datos: DatosParaAplicar = {
    ...c.data,
    huecos: c.data.huecos.filter((x) => x.id === slotId),
    atletas: [{ ...atleta, overrides: atleta.overrides.filter((o) => o.slotId !== slotId) }],
  };
  // Con una lesión que cambiaría esa sesión, «volver a lo del grupo» es justo
  // eso: lo del grupo, guardado como su decisión (así el próximo «Aplicar» no
  // lo vuelve a adaptar sin preguntar).
  const [plan] = planificar(
    datos,
    new Map(),
    hoy,
    c.data.huecos.map((x) => x.id),
    new Map([[claveDeConflicto(athleteId, slotId), { tipo: "sin_adaptar" } as const]]),
  );
  if (!plan) return { ok: false, error: "No he podido calcularlo." };
  const accion = plan.acciones[0];
  if (accion && (accion.tipo === "pasado" || accion.tipo === "fuera_de_su_plan" || accion.tipo === "sin_dia" || accion.tipo === "semana_suya")) {
    return { ok: false, error: "Ese hueco ya pasó o no tiene día en su plan: no se puede volver a lo del grupo." };
  }
  if (ov) {
    const { error } = await supabase.from("group_slot_overrides").delete().eq("athlete_id", athleteId).eq("slot_id", slotId);
    if (error) return fallo(error, "borrar tu cambio");
  }
  if (plan.escribe) {
    const r = await escribirAtleta(supabase, datos, datos.atletas[0]!, plan, null, "Volver a lo del grupo");
    if (!r.ok) {
      if (ov) await supabase.from("group_slot_overrides").upsert(ov, { onConflict: "athlete_id,slot_id" });
      return r;
    }
  }
  return { ok: true, data: { hecho: plan.escribe ? "Vuelve a tener lo del grupo." : "Ya tenía lo del grupo." } };
}

/* -------------------------------------------------------------------------- */
/* Salir del grupo (D9)                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Al salir del grupo, lo futuro que le llegó del grupo se queda como SUYO:
 * su plan deja de recibir el del grupo y sus filas futuras pierden el vínculo
 * (siguen siendo trabajo del entrenador: el motor no las pisa). Lo pasado
 * guarda su vínculo como historia. Sus cambios a mano frente a ese grupo ya
 * no significan nada y se van. Fail-soft: sin la migración no hay nada que
 * desvincular.
 */
export async function desvincularDelPlanDelGrupo(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
  grupoId: string,
  hoy: string = todayIso(),
): Promise<{ entrenos: number }> {
  if (athleteIds.length === 0) return { entrenos: 0 };
  try {
    const { data: planesDelGrupo, error } = await supabase.from("periodizations").select("id").eq("group_id", grupoId);
    if (error || !planesDelGrupo || (planesDelGrupo as unknown[]).length === 0) return { entrenos: 0 };
    const gpIds = (planesDelGrupo as Array<{ id: string }>).map((p) => p.id);
    const { data: suyos } = await supabase
      .from("periodizations")
      .select("id")
      .in("athlete_id", [...athleteIds])
      .in("group_plan_id", gpIds);
    const planIds = ((suyos ?? []) as Array<{ id: string }>).map((p) => p.id);
    let entrenos = 0;
    if (planIds.length > 0) {
      const { data: mesos } = await supabase.from("mesocycles").select("id").in("periodization_id", planIds);
      const mesoIds = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
      const { data: micros } = mesoIds.length > 0 ? await supabase.from("microcycles").select("id").in("mesocycle_id", mesoIds) : { data: [] };
      const microIds = ((micros ?? []) as Array<{ id: string }>).map((m) => m.id);
      for (let i = 0; i < microIds.length; i += 50) {
        const { data: cambiadas } = await supabase
          .from("workout_assignments")
          .update({ group_slot_id: null, grupo_aviso: null, is_manual_override: true })
          .in("microcycle_id", microIds.slice(i, i + 50))
          .not("group_slot_id", "is", null)
          .eq("status", "planned")
          .gte("scheduled_date", hoy)
          .select("id");
        entrenos += ((cambiadas ?? []) as unknown[]).length;
      }
      await supabase.from("periodizations").update({ group_plan_id: null }).in("id", planIds);
    }
    const { data: slots } = await supabase.from("group_plan_slots").select("id").in("periodization_id", gpIds);
    const slotIds = ((slots ?? []) as Array<{ id: string }>).map((s) => s.id);
    if (slotIds.length > 0) {
      await supabase.from("group_slot_overrides").delete().in("athlete_id", [...athleteIds]).in("slot_id", slotIds);
    }
    return { entrenos };
  } catch (err) {
    console.error("[plan del grupo] desvincular al salir del grupo:", err);
    return { entrenos: 0 };
  }
}

/** ¿Tiene plan este grupo? (para ofrecer la vista previa del alta). Fail-soft. */
export async function planDelGrupoVigente(supabase: SupabaseLike, grupoId: string, hoy: string = todayIso()): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("periodizations")
      .select("id")
      .eq("group_id", grupoId)
      .gte("end_date", hoy)
      .order("start_date", { ascending: false })
      .limit(1);
    if (error) return null;
    return ((data ?? []) as Array<{ id: string }>)[0]?.id ?? null;
  } catch {
    return null;
  }
}

export { claveDeConflicto };
