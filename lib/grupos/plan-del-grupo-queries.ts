/**
 * plan-del-grupo-queries.ts — LECTURAS del plan de temporada del grupo:
 *   · `leerPlanDelGrupo` — lo que pinta la semana abierta bajo el mapa del
 *     grupo: el plan, sus semanas, sus huecos (con la escalera y el entreno de
 *     referencia), lo que
 *     recibe cada atleta («ver como Luis»), lo cambiado a mano en cada atleta
 *     y la última aplicación (para «Deshacer»).
 *   · `cargarParaAplicar` — todo lo que necesita `aplicar-plan.ts` para la
 *     vista previa y la escritura (los mismos datos para las dos).
 *   · `leerVinculoDelPlanDelAtleta` — lo que pinta el plan de UN atleta: qué
 *     filas vienen del grupo, cuáles cambiaste tú (con lo que tenía el grupo),
 *     las lápidas, los conflictos y lo que hay que revisar.
 *
 * Tres estados, nunca dos (el mismo contrato que `grupos-queries.ts`):
 * `pendiente` (la migración 20261013200100 no está aplicada: la pantalla lo
 * dice), `error` (no se pudo leer: se dice, no se enseña «sin plan») y los
 * datos. Cliente estructural (`SupabaseLike`): corre en Next y en tests.
 *
 * Lo llaman `app/(app)/athletes/grupos/[id]/page.tsx`,
 * `app/(app)/periodization/[id]/page.tsx` y `plan-del-grupo-escritura.ts`.
 */

import { representativeLevelN } from "@/lib/periodization/clone-level-adaptation";
import { cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import { colgadasDeLosHuecos } from "./colgadas-del-hueco";
import { diasDelAtleta } from "@/lib/periodization/horas-del-bloque";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import { isStrengthDoseTitle } from "@/lib/periodization/strength-volume";
import { shiftIso } from "@/lib/periodization/utils";
import type { FaseDeLaSemana } from "@/lib/athletes/lesiones/por-lesion";
import { fasesDelPlan, nombresDeLasEscaleras } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import type { AtletaParaAplicar, FilaDelAtleta, OverrideDelAtleta, SemanaDelGrupo } from "./aplicar-plan";
import { leerLesionesConEtapas } from "@/lib/athletes/injuries-queries";
import { zonasDelAtletaCon } from "@/lib/athletes/zones-queries";
import { ritmosDeSusZonas, type RitmosDelAtleta } from "@/lib/workouts/trasladar-sesion";
import { parseEquipmentProfile, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { materialQueRige } from "./material-del-grupo";
import { leerMaterialDelGrupo } from "./material-del-grupo-queries";
import { estadoFrenteAlGrupo, fraseDeCambio, hayDiferencia, type FotoDeEntreno, type TipoDeCambio } from "./cambios-del-atleta";
import { esDescarga, tiposDeLasSemanasGuardadas, tiposDeSemana } from "./estructura-del-plan";
import { coordenadaDeEntreno, resolverHueco, textoDeEscalera, type FilaDelIndice, type HuecoDelGrupo, type NivelesDelCatalogo } from "./hueco";
import { leerTecnicasDelGrupo } from "./tecnica-por-atleta-queries";
import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { esGruposSinActivar, fetchPertenencia, type SupabaseLike } from "./pertenencia";
import { leerCarrerasEfectivasDeVarios, leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { leerMarcoEditado } from "@/lib/workouts/marco-editado";
import { esTipoDeSesion } from "@/lib/athletes/lesiones/tipo-de-sesion";
import { leerAjustesPorNivel } from "./ajustes-por-nivel";
import { COLUMNA_MARCO_EDITADO, faltaElMarcoEditado } from "@/lib/workouts/marco-editado-queries";
import { anotarSinOpcional, COLUMNA_OPCIONAL, faltaLaColumnaOpcional, leerOpcional, sinOpcional } from "@/lib/periodization/sesion-opcional";

export type { SupabaseLike };

/* -------------------------------------------------------------------------- */
/* Filas crudas → modelo                                                       */
/* -------------------------------------------------------------------------- */

export const COLUMNAS_HUECO =
  "id, periodization_id, microcycle_id, day_of_week, orden, scheduled_time, discipline, zone, family_id, peldano, workout_id, nivel_ref, titulo, fijado, notas, revision, borrado_en, updated_at, carrera_id, distancia_pedida_m";

/**
 * La duración pedida del hueco (`duracion_pedida_s`, migración
 * 20261016200000). Sin ella, la columna no existe: el PRIMER 42703 (o
 * PGRST204) de un cliente se anota y ese cliente ya no la pide ni la escribe
 * —todo sigue como antes de la migración—. Por cliente (uno por petición en
 * Next) y no por proceso: aplicada la migración, la siguiente petición la ve.
 */
const COLUMNA_DURACION = "duracion_pedida_s";
const clientesSinDuracionPedida = new WeakSet<object>();

/** ¿Este error es «no existe `duracion_pedida_s`»? */
export function faltaLaDuracionPedida(error: { code?: string; message?: string } | null | undefined): boolean {
  return isMissingColumnError(error as never) && (error?.message ?? "").includes(COLUMNA_DURACION);
}

/** ¿Ya sabemos que en esta base falta la columna? */
export function sinDuracionPedida(supabase: SupabaseLike): boolean {
  return clientesSinDuracionPedida.has(supabase);
}

/** Anota que en esta base falta la columna (no se vuelve a pedir con este cliente). */
export function anotarSinDuracionPedida(supabase: SupabaseLike): void {
  clientesSinDuracionPedida.add(supabase);
}

/**
 * El marco editado del hueco (`marco_editado`, migración 20261017200000), con
 * el mismo trato que la duración: el PRIMER 42703 de un cliente se anota y ese
 * cliente ya no la pide ni la escribe.
 */
const clientesSinMarcoEditado = new WeakSet<object>();

/** ¿Ya sabemos que en esta base falta `marco_editado`? */
export function sinMarcoEditado(supabase: SupabaseLike): boolean {
  return clientesSinMarcoEditado.has(supabase);
}

/** Anota que en esta base falta `marco_editado`. */
export function anotarSinMarcoEditado(supabase: SupabaseLike): void {
  clientesSinMarcoEditado.add(supabase);
}

/**
 * El tipo de sesión del hueco (`tipo_sesion`, migración 20261022120000;
 * decisión 7 de la gestión de lesiones), con el mismo trato que la duración:
 * el PRIMER 42703 de un cliente se anota y ese cliente ya no la pide ni la
 * escribe (el hueco se pone como antes y «Aplicar» deduce el tipo).
 */
export const COLUMNA_TIPO_SESION = "tipo_sesion";
const clientesSinTipoSesion = new WeakSet<object>();

/** ¿Este error es «no existe `tipo_sesion`»? */
export function faltaElTipoSesion(error: { code?: string; message?: string } | null | undefined): boolean {
  return isMissingColumnError(error as never) && (error?.message ?? "").includes(COLUMNA_TIPO_SESION);
}

/** ¿Ya sabemos que en esta base falta `tipo_sesion`? */
export function sinTipoSesion(supabase: SupabaseLike): boolean {
  return clientesSinTipoSesion.has(supabase);
}

/** Anota que en esta base falta `tipo_sesion`. */
export function anotarSinTipoSesion(supabase: SupabaseLike): void {
  clientesSinTipoSesion.add(supabase);
}

/**
 * Los ajustes por nivel del hueco (`ajustes_por_nivel`, migración
 * 20261025200000; `ajustes-por-nivel.ts`), con el mismo trato que la duración:
 * el PRIMER 42703 de un cliente se anota y ese cliente ya no la pide (los
 * huecos se leen sin ajustes) y, al guardar uno, se dice que falta.
 */
export const COLUMNA_AJUSTES_POR_NIVEL = "ajustes_por_nivel";
const clientesSinAjustesPorNivel = new WeakSet<object>();

/** ¿Este error es «no existe `ajustes_por_nivel`»? */
export function faltanLosAjustesPorNivel(error: { code?: string; message?: string } | null | undefined): boolean {
  return isMissingColumnError(error as never) && (error?.message ?? "").includes(COLUMNA_AJUSTES_POR_NIVEL);
}

/** ¿Ya sabemos que en esta base falta `ajustes_por_nivel`? */
export function sinAjustesPorNivel(supabase: SupabaseLike): boolean {
  return clientesSinAjustesPorNivel.has(supabase);
}

/** Anota que en esta base falta `ajustes_por_nivel`. */
export function anotarSinAjustesPorNivel(supabase: SupabaseLike): void {
  clientesSinAjustesPorNivel.add(supabase);
}

/**
 * A quién le deja el hueco la técnica del grupo (`tecnica_como_el_grupo`,
 * migración 20261026220000; `tecnica-por-atleta.ts`), con el mismo trato que
 * los ajustes por nivel: sin la columna se lee vacío y, al guardar, se dice.
 */
export const COLUMNA_TECNICA_COMO_EL_GRUPO = "tecnica_como_el_grupo";
const clientesSinTecnicaComoElGrupo = new WeakSet<object>();

/** ¿Este error es «no existe `tecnica_como_el_grupo`»? */
export function faltaLaTecnicaComoElGrupo(error: { code?: string; message?: string } | null | undefined): boolean {
  return isMissingColumnError(error as never) && (error?.message ?? "").includes(COLUMNA_TECNICA_COMO_EL_GRUPO);
}

/** ¿Ya sabemos que en esta base falta `tecnica_como_el_grupo`? */
export function sinTecnicaComoElGrupo(supabase: SupabaseLike): boolean {
  return clientesSinTecnicaComoElGrupo.has(supabase);
}

/** Anota que en esta base falta `tecnica_como_el_grupo`. */
export function anotarSinTecnicaComoElGrupo(supabase: SupabaseLike): void {
  clientesSinTecnicaComoElGrupo.add(supabase);
}

/** Lo guardado como ids de atleta (sin repetir); null si no hay ninguno. PURA. */
export function leerTecnicaComoElGrupo(x: unknown): string[] | null {
  if (!Array.isArray(x)) return null;
  const ids = [...new Set(x.filter((v): v is string => typeof v === "string" && v.trim().length > 0))];
  return ids.length > 0 ? ids : null;
}

/**
 * Lee huecos (con `carrera_id`: «solo para los que van a X»; null = de todo
 * el grupo; y con `duracion_pedida_s` y `marco_editado` si sus migraciones
 * están). `construir` recibe la consulta ya con su `.select(...)` y le pone
 * los filtros.
 */
export async function leerHuecosDelGrupo(
  supabase: SupabaseLike,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  construir: (q: any) => any,
): Promise<{ data: unknown[] | null; error: { code?: string; message?: string } | null }> {
  for (let intento = 0; intento < 6; intento++) {
    const opcionales = [
      ...(sinDuracionPedida(supabase) ? [] : [COLUMNA_DURACION]),
      ...(sinMarcoEditado(supabase) ? [] : [COLUMNA_MARCO_EDITADO]),
      ...(sinTipoSesion(supabase) ? [] : [COLUMNA_TIPO_SESION]),
      ...(sinAjustesPorNivel(supabase) ? [] : [COLUMNA_AJUSTES_POR_NIVEL]),
      ...(sinTecnicaComoElGrupo(supabase) ? [] : [COLUMNA_TECNICA_COMO_EL_GRUPO]),
      ...(sinOpcional(supabase) ? [] : [COLUMNA_OPCIONAL]),
    ];
    const columnas = [COLUMNAS_HUECO, ...opcionales].join(", ");
    const r = (await construir(supabase.from("group_plan_slots").select(columnas))) ?? { data: null, error: null };
    if (opcionales.includes(COLUMNA_DURACION) && faltaLaDuracionPedida(r.error)) {
      anotarSinDuracionPedida(supabase);
      continue;
    }
    if (opcionales.includes(COLUMNA_MARCO_EDITADO) && faltaElMarcoEditado(r.error)) {
      anotarSinMarcoEditado(supabase);
      continue;
    }
    if (opcionales.includes(COLUMNA_TIPO_SESION) && faltaElTipoSesion(r.error)) {
      anotarSinTipoSesion(supabase);
      continue;
    }
    if (opcionales.includes(COLUMNA_AJUSTES_POR_NIVEL) && faltanLosAjustesPorNivel(r.error)) {
      anotarSinAjustesPorNivel(supabase);
      continue;
    }
    if (opcionales.includes(COLUMNA_TECNICA_COMO_EL_GRUPO) && faltaLaTecnicaComoElGrupo(r.error)) {
      anotarSinTecnicaComoElGrupo(supabase);
      continue;
    }
    if (opcionales.includes(COLUMNA_OPCIONAL) && faltaLaColumnaOpcional(r.error)) {
      anotarSinOpcional(supabase);
      continue;
    }
    return r;
  }
  return (await construir(supabase.from("group_plan_slots").select(COLUMNAS_HUECO))) ?? { data: null, error: null };
}

interface FilaHueco {
  id: string;
  microcycle_id: string;
  day_of_week: number;
  orden: number | null;
  scheduled_time: string | null;
  discipline: string;
  zone: string | null;
  family_id: string | null;
  peldano: number | null;
  workout_id: number | null;
  nivel_ref: number | null;
  titulo: string | null;
  fijado: boolean | null;
  notas: string | null;
  revision: number | null;
  borrado_en: string | null;
  updated_at?: string | null;
  carrera_id?: string | null;
  duracion_pedida_s?: number | null;
  distancia_pedida_m?: number | string | null;
  marco_editado?: unknown;
  tipo_sesion?: string | null;
  ajustes_por_nivel?: unknown;
  tecnica_como_el_grupo?: unknown;
  opcional?: boolean | null;
}

export function aHueco(r: FilaHueco, weekStartPorSemana: ReadonlyMap<string, string>): HuecoDelGrupo | null {
  const weekStart = weekStartPorSemana.get(r.microcycle_id);
  if (!weekStart) return null;
  return {
    id: r.id,
    microcycleId: r.microcycle_id,
    weekStart,
    dia: r.day_of_week,
    orden: r.orden ?? 0,
    hora: r.scheduled_time ?? null,
    disciplina: r.discipline,
    zona: r.zone ?? null,
    familyId: r.family_id ?? null,
    peldano: r.peldano ?? null,
    workoutId: r.workout_id ?? null,
    nivelRef: r.nivel_ref ?? null,
    titulo: r.titulo ?? null,
    fijado: r.fijado === true,
    notas: r.notas ?? null,
    revision: r.revision ?? 1,
    borrado: r.borrado_en != null,
    carreraId: r.carrera_id ?? null,
    duracionPedidaS: r.duracion_pedida_s ?? null,
    distanciaPedidaM: r.distancia_pedida_m != null && Number(r.distancia_pedida_m) > 0 ? Number(r.distancia_pedida_m) : null,
    marcoEditado: leerMarcoEditado(r.marco_editado),
    tipoSesion: esTipoDeSesion(r.tipo_sesion) ? r.tipo_sesion : null,
    ajustesPorNivel: leerAjustesPorNivel(r.ajustes_por_nivel),
    tecnicaComoElGrupo: leerTecnicaComoElGrupo(r.tecnica_como_el_grupo),
    // `undefined` = la base no tiene la columna (decisión 15): no opcional, y «Aplicar» no la escribe.
    ...(COLUMNA_OPCIONAL in r ? { opcional: leerOpcional(r) } : {}),
  };
}

/** Traducciones del catálogo: disciplinas y niveles. */
export interface Traducciones extends NivelesDelCatalogo {
  discCodigoPorId: ReadonlyMap<number, string>;
  discIdPorCodigo: ReadonlyMap<string, number>;
}

export async function cargarTraducciones(supabase: SupabaseLike): Promise<Traducciones> {
  const [d, l] = await Promise.all([
    supabase.from("disciplines").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
  ]);
  const discCodigoPorId = new Map<number, string>();
  const discIdPorCodigo = new Map<string, number>();
  for (const r of (d.data ?? []) as Array<{ id: number; code: string }>) {
    discCodigoPorId.set(r.id, r.code);
    discIdPorCodigo.set(r.code, r.id);
  }
  const levelIdByN = new Map<number, number>();
  const nByLevelId = new Map<number, number>();
  for (const r of (l.data ?? []) as Array<{ id: number; n: number }>) {
    levelIdByN.set(r.n, r.id);
    nByLevelId.set(r.id, r.n);
  }
  return { discCodigoPorId, discIdPorCodigo, levelIdByN, nByLevelId };
}

/** Lo que la semana pinta de un entreno del catálogo: su notación y su medida (la del bloque). */
export interface FichaDeEntreno {
  titulo: string | null;
  /** `workout_blocks.target_duration_seconds`. */
  duracionS: number | null;
  /** `workout_blocks.target_volume_meters`. */
  metros: number | null;
  /** `workout_blocks.estimated_tss` (numeric: puede llegar como texto). */
  tss: number | null;
}

/**
 * Ficha de entrenos (`workouts.description` + la medida de su bloque), por
 * tramos. La leen la semana del grupo y el detalle del peldaño del diálogo del
 * hueco (`cargarCeldaDelHueco`, lib/periodization/selector-del-hueco-datos.ts).
 */
export async function fichasDeEntrenos(
  supabase: SupabaseLike,
  ids: readonly number[],
): Promise<Map<number, FichaDeEntreno>> {
  const out = new Map<number, FichaDeEntreno>();
  const unicos = [...new Set(ids.filter((x) => Number.isFinite(x)))];
  for (let i = 0; i < unicos.length; i += 200) {
    const { data } = await supabase
      .from("workouts")
      .select("id, description, workout_blocks ( target_duration_seconds, target_volume_meters, estimated_tss )")
      .in("id", unicos.slice(i, i + 200));
    for (const w of (data ?? []) as Array<{ id: number; description: string | null; workout_blocks?: unknown }>) {
      const b = (Array.isArray(w.workout_blocks) ? w.workout_blocks[0] : w.workout_blocks) as
        | { target_duration_seconds?: number | null; target_volume_meters?: number | null; estimated_tss?: number | string | null }
        | null
        | undefined;
      const tss = b?.estimated_tss == null ? null : Number(b.estimated_tss);
      out.set(w.id, {
        titulo: w.description || null,
        duracionS: b?.target_duration_seconds ?? null,
        metros: b?.target_volume_meters ?? null,
        tss: tss != null && Number.isFinite(tss) ? tss : null,
      });
    }
  }
  return out;
}

/** Títulos de entrenos (`workouts.description`), por tramos: la notación de `fichasDeEntrenos`. */
export async function titulosDeEntrenos(
  supabase: SupabaseLike,
  ids: readonly number[],
): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  for (const [id, f] of await fichasDeEntrenos(supabase, ids)) if (f.titulo) out.set(id, f.titulo);
  return out;
}

/** Nombres de las escaleras (`workout_families.name`). */
async function nombresDeFamilias(supabase: SupabaseLike, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return out;
  const { data } = await supabase.from("workout_families").select("id, name").in("id", unicos);
  for (const f of (data ?? []) as Array<{ id: string; name: string | null }>) if (f.name) out.set(f.id, f.name);
  return out;
}

/** Niveles por disciplina de varios atletas: athleteId → { codigo: N }. */
export async function nivelesDeAtletas(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
  t: Traducciones,
): Promise<Map<string, Partial<Record<string, number>>>> {
  const out = new Map<string, Partial<Record<string, number>>>();
  if (athleteIds.length === 0) return out;
  const { data } = await supabase
    .from("athlete_discipline_levels")
    .select("athlete_id, discipline_id, level_id")
    .in("athlete_id", [...athleteIds]);
  for (const r of (data ?? []) as Array<{ athlete_id: string; discipline_id: number; level_id: number | null }>) {
    const dc = t.discCodigoPorId.get(r.discipline_id);
    const n = r.level_id != null ? t.nByLevelId.get(r.level_id) : undefined;
    if (!dc || n == null) continue;
    const m = out.get(r.athlete_id) ?? {};
    m[dc] = n;
    out.set(r.athlete_id, m);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* El plan del grupo (la ficha)                                                */
/* -------------------------------------------------------------------------- */

export interface SemanaDelGrupoVista extends SemanaDelGrupo {
  numero: number;
  mesocycleId: string;
  tipo: string | null;
  fase: string | null;
}

export interface HuecoVista extends HuecoDelGrupo {
  /** Título del entreno de referencia (o el texto libre). */
  tituloVisible: string;
  /** «Series de umbral» (la escalera). */
  escalera: string | null;
  /** «peldaño 3/8 · N5». */
  textoEscalera: string | null;
  /** Duración del entreno de referencia (la de su bloque); null = no se mide en tiempo. */
  duracionS: number | null;
  /** Metros del entreno de referencia; null = no se mide en metros. */
  metros: number | null;
}

/** Lo que recibe un atleta en un hueco («ver como Luis»). */
export interface RecibeElAtleta {
  workoutId: number | null;
  titulo: string;
  texto: string | null;
  nota: string | null;
  /** Medida del entreno que recibe (la de su bloque). */
  duracionS?: number | null;
  metros?: number | null;
  /**
   * Si en SU plan ese entreno cayó en otro día (al aplicar se movió porque no
   * entrena el día del grupo): la fecha real y el porqué. null = mismo día o
   * todavía no aplicado. La rejilla pinta el hueco en el día del grupo, así
   * que sin esto «ver como Luis» diría un día que no es el suyo.
   */
  enSuPlan: { fecha: string; aviso: string | null } | null;
  /** Hueco «solo para los que van a X» y este atleta no va: no le llega. */
  noLeLlega?: boolean;
}

/** Un entreno ya aplicado a un atleta desde un hueco del grupo. */
export interface AsignacionDelHueco {
  athleteId: string;
  slotId: string;
  fecha: string;
  aviso: string | null;
}

/**
 * Anota en `recibe` los huecos cuyo entreno está en otro día en el plan del
 * atleta. Puro: muta solo `recibe` y nunca crea atletas ni huecos que no
 * estuvieran ya.
 */
export function anotarDiaEnSuPlan(
  recibe: Record<string, Record<string, RecibeElAtleta>>,
  asignaciones: ReadonlyArray<AsignacionDelHueco>,
  fechaDelHueco: ReadonlyMap<string, string>,
): void {
  for (const a of asignaciones) {
    const r = recibe[a.athleteId]?.[a.slotId];
    const delGrupo = fechaDelHueco.get(a.slotId);
    if (!r || !delGrupo || a.fecha === delGrupo) continue;
    r.enSuPlan = { fecha: a.fecha, aviso: a.aviso };
  }
}

/** Un cambio individual de un atleta, listo para pintar en la ficha del grupo. */
export interface CambioVisible {
  athleteId: string;
  nombre: string;
  slotId: string;
  tipo: TipoDeCambio;
  conflicto: boolean;
  frase: string;
  /** Fecha del hueco en el grupo (para ordenar). */
  fecha: string;
  /** Lo que tiene él en ese hueco tras su cambio (la cuenta de su semana con «ver como»). */
  carga: CargaDelCambio;
}

/** Para la cuenta de la semana de un atleta: lo que le queda en un hueco que le cambiaste. */
export type CargaDelCambio =
  /** Lo quitaste: no tiene nada. */
  | { tipo: "ninguna" }
  /** Lo moviste de día: el mismo entreno que recibe. */
  | { tipo: "la_que_recibe" }
  /** Lo cambiaste por otro (medida de su bloque; null = no se mide así). */
  | { tipo: "otra"; disciplina: string; duracionS: number | null; metros: number | null };

/** La carga que le queda tras un cambio individual. PURA. */
export function cargaDelCambio(
  tipo: TipoDeCambio,
  despues: FotoDeEntreno | null,
  disciplinaDelHueco: string,
  fichas: ReadonlyMap<number, Pick<FichaDeEntreno, "duracionS" | "metros">>,
): CargaDelCambio {
  if (tipo === "quitado" || !despues) return { tipo: "ninguna" };
  if (tipo === "movido") return { tipo: "la_que_recibe" };
  const f = despues.workoutId != null ? fichas.get(despues.workoutId) : undefined;
  return {
    tipo: "otra",
    disciplina: despues.disciplina ?? disciplinaDelHueco,
    duracionS: f?.duracionS ?? null,
    metros: f?.metros ?? null,
  };
}

export interface MiembroDelPlan {
  athleteId: string;
  nombre: string;
  /** Su plan vinculado a este plan del grupo, si ya lo tiene. */
  planId: string | null;
}

export interface AplicacionResumida {
  id: string;
  version: number;
  creadoEn: string;
  deshecha: boolean;
  frase: string | null;
}

export type PlanDelGrupoLeido =
  | { estado: "pendiente" }
  | { estado: "error"; mensaje: string }
  | { estado: "sin_plan" }
  | {
      estado: "activo";
      plan: { id: string; nombre: string; start_date: string; end_date: string };
      semanas: SemanaDelGrupoVista[];
      huecos: HuecoVista[];
      miembros: MiembroDelPlan[];
      /** athleteId → slotId → lo que recibe. */
      recibe: Record<string, Record<string, RecibeElAtleta>>;
      cambios: CambioVisible[];
      ultimaAplicacion: AplicacionResumida | null;
      /** Huecos cambiados desde la última aplicación (lo que «Aplicar» llevaría). */
      pendientesDeAplicar: number;
      /**
       * Las carreras a las que va ALGUIEN del grupo dentro del plan, con quién
       * va (lib/carreras/): las opciones de «solo para los que van a X».
       */
      carrerasDelPlan: CarreraDelPlanDelGrupo[];
    };

/** Una carrera a la que van miembros del grupo, con su subgrupo. */
export interface CarreraDelPlanDelGrupo {
  id: string;
  nombre: string;
  fecha: string;
  /** Ids de los miembros que van. */
  van: string[];
}

const NOMBRE_TIPO: Record<string, string> = {
  CARGA: "Carga",
  IMPACTO: "Impacto",
  REC: "Descarga",
  RECU: "Descarga",
  AJUSTE: "Ajuste",
  ENTRADA: "Entrada",
};

function nombreDeAtleta(a: { first_name?: string | null; last_name?: string | null } | null | undefined): string {
  return `${a?.first_name ?? ""} ${a?.last_name ?? ""}`.trim() || "Atleta";
}

/**
 * Lee el plan del grupo `planId` (el que abre el mapa) o, sin él, el más
 * reciente (por inicio), y todo lo que pinta la semana abierta del mapa.
 */
export async function leerPlanDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  opts: { planId?: string | null } = {},
): Promise<PlanDelGrupoLeido> {
  try {
    let q = supabase.from("periodizations").select("id, name, start_date, end_date").eq("group_id", grupoId);
    if (opts.planId) q = q.eq("id", opts.planId);
    const pRes = await q.order("start_date", { ascending: false }).limit(1);
    if (esGruposSinActivar(pRes.error)) return { estado: "pendiente" };
    if (pRes.error) return { estado: "error", mensaje: pRes.error.message ?? "Error de lectura" };
    const plan = ((pRes.data ?? []) as Array<{ id: string; name: string; start_date: string; end_date: string }>)[0];
    if (!plan) return { estado: "sin_plan" };

    const estructura = await leerEstructura(supabase, plan.id);
    if (!estructura.ok) return { estado: "error", mensaje: estructura.error };
    const { semanas, weekStartPorSemana } = estructura;

    const [hRes, mRes, aRes, indexDelCatalogo, t] = await Promise.all([
      leerHuecosDelGrupo(supabase, (q) => q.eq("periodization_id", plan.id)),
      supabase
        .from("athlete_group_members")
        .select("athlete_id, athletes ( first_name, last_name )")
        .eq("group_id", grupoId),
      supabase
        .from("group_plan_applications")
        .select("id, version, creado_en, deshecho_en, resumen")
        .eq("periodization_id", plan.id)
        .order("version", { ascending: false })
        .limit(1),
      cargarIndiceDelCatalogo(supabase),
      cargarTraducciones(supabase),
    ]);
    if (esGruposSinActivar(hRes.error)) return { estado: "pendiente" };
    if (hRes.error) return { estado: "error", mensaje: hRes.error.message ?? "Error de lectura" };

    const huecos = ((hRes.data ?? []) as FilaHueco[])
      .map((r) => aHueco(r, weekStartPorSemana))
      .filter((h): h is HuecoDelGrupo => h != null);
    const vivos = huecos.filter((h) => !h.borrado);
    // Las alternativas colgadas que eligieron sus huecos («Alternativas» del modal).
    const index = [...indexDelCatalogo, ...(await colgadasDeLosHuecos(supabase, vivos.flatMap((h) => (h.workoutId != null ? [h.workoutId] : []))))];

    const miembrosCrudos = ((mRes.data ?? []) as Array<{ athlete_id: string; athletes?: unknown }>).map((m) => {
      const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as { first_name?: string; last_name?: string } | null;
      return { athleteId: m.athlete_id, nombre: nombreDeAtleta(a) };
    });
    const ids = miembrosCrudos.map((m) => m.athleteId);

    const [planesRes, niveles, ovRes] = await Promise.all([
      ids.length > 0
        ? supabase.from("periodizations").select("id, athlete_id").eq("group_plan_id", plan.id).in("athlete_id", ids)
        : Promise.resolve({ data: [], error: null }),
      nivelesDeAtletas(supabase, ids, t),
      huecos.length > 0
        ? supabase
            .from("group_slot_overrides")
            .select("athlete_id, slot_id, tipo, revision_vista, antes, despues")
            .in("slot_id", huecos.map((h) => h.id))
        : Promise.resolve({ data: [], error: null }),
    ]);
    const planDe = new Map(
      ((planesRes.data ?? []) as Array<{ id: string; athlete_id: string }>).map((p) => [p.athlete_id, p.id] as const),
    );
    const miembros: MiembroDelPlan[] = miembrosCrudos
      .map((m) => ({ ...m, planId: planDe.get(m.athleteId) ?? null }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

    // Las carreras de sus miembros dentro del plan (el subgrupo de cada una),
    // con la MISMA regla que el motor (lib/carreras/).
    const carrerasPorId = new Map<string, CarreraDelPlanDelGrupo>();
    if (ids.length > 0) {
      const ef = await leerCarrerasEfectivasDeVarios<{ name: string; event_date: string; carrera_id: string }>(
        supabase,
        ids,
        "name, event_date",
        { desde: plan.start_date },
      );
      for (const [athleteId, eventos] of ef.porAtleta) {
        for (const e of eventos) {
          if (e.event_date > plan.end_date) continue;
          const c = carrerasPorId.get(e.carrera_id) ?? { id: e.carrera_id, nombre: e.name, fecha: e.event_date, van: [] };
          if (!c.van.includes(athleteId)) c.van.push(athleteId);
          carrerasPorId.set(e.carrera_id, c);
        }
      }
    }
    const carrerasDelPlan = [...carrerasPorId.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, "es"));

    // Títulos: referencia + lo que recibe cada atleta.
    const recibeCrudo = new Map<string, Map<string, ReturnType<typeof resolverHueco>>>();
    const idsDeEntreno: number[] = vivos.flatMap((h) => (h.workoutId != null ? [h.workoutId] : []));
    for (const m of miembros) {
      const nv = niveles.get(m.athleteId) ?? {};
      const porDefecto = representativeLevelN(nv);
      const mapa = new Map<string, ReturnType<typeof resolverHueco>>();
      for (const h of vivos) {
        const r = resolverHueco({ hueco: h, index, niveles: t, nivelDelAtleta: nv[h.disciplina] ?? null, nivelPorDefecto: porDefecto });
        mapa.set(h.id, r);
        if (r.workoutId != null) idsDeEntreno.push(r.workoutId);
      }
      recibeCrudo.set(m.athleteId, mapa);
    }
    // Y lo que tiene cada atleta en los huecos que le cambiaste (su medida).
    for (const o of (ovRes.error ? [] : (ovRes.data ?? [])) as Array<{ despues: FotoDeEntreno | null }>) {
      if (o.despues?.workoutId != null) idsDeEntreno.push(o.despues.workoutId);
    }
    const [fichas, familias] = await Promise.all([
      fichasDeEntrenos(supabase, idsDeEntreno),
      nombresDeFamilias(supabase, vivos.flatMap((h) => (h.familyId ? [h.familyId] : []))),
    ]);
    const tituloDe = (id: number) => fichas.get(id)?.titulo ?? `Entreno ${id}`;

    const huecosVista: HuecoVista[] = vivos.map((h) => {
      const c = h.workoutId != null ? coordenadaDeEntreno(index, h.workoutId, t) : null;
      const ficha = h.workoutId != null ? fichas.get(h.workoutId) : undefined;
      return {
        ...h,
        tituloVisible: h.titulo ?? (h.workoutId != null ? tituloDe(h.workoutId) : "Entreno"),
        escalera: h.familyId ? (familias.get(h.familyId) ?? null) : null,
        textoEscalera: h.fijado
          ? "fijado: el mismo para todos"
          : textoDeEscalera(h.peldano ?? c?.peldano ?? null, c?.totalPeldanos ?? 0, h.nivelRef ?? c?.nivel ?? null),
        duracionS: ficha?.duracionS ?? null,
        metros: ficha?.metros ?? null,
      };
    });

    const recibe: Record<string, Record<string, RecibeElAtleta>> = {};
    for (const [athleteId, mapa] of recibeCrudo) {
      const porHueco: Record<string, RecibeElAtleta> = {};
      for (const [slotId, r] of mapa) {
        const ficha = r.workoutId != null ? fichas.get(r.workoutId) : undefined;
        porHueco[slotId] = {
          workoutId: r.workoutId,
          titulo: r.titulo ?? (r.workoutId != null ? tituloDe(r.workoutId) : "Entreno"),
          texto: r.motivo === "fijado" ? "fijado" : r.motivo === "ajuste_nivel" ? `ajuste N${r.nivel}` : textoDeEscalera(r.peldano, r.totalPeldanos, r.nivel),
          nota: r.nota,
          duracionS: r.duracionS ?? ficha?.duracionS ?? null,
          metros: r.distanciaM ?? ficha?.metros ?? null,
          enSuPlan: null,
        };
        const h = vivos.find((x) => x.id === slotId);
        if (h?.carreraId && !(carrerasPorId.get(h.carreraId)?.van ?? []).includes(athleteId)) {
          porHueco[slotId].noLeLlega = true;
          porHueco[slotId].nota = "No va a esa carrera: este hueco no le llega.";
        }
      }
      recibe[athleteId] = porHueco;
    }
    // Dónde quedó de verdad cada entreno en el plan de cada atleta (si se
    // movió de día al aplicar). Un fallo de lectura aquí no tumba la ficha:
    // la vista sigue igual que antes, sin la anotación.
    const atletaDelPlan = new Map([...planDe].map(([athleteId, planId]) => [planId, athleteId] as const));
    if (atletaDelPlan.size > 0 && vivos.length > 0) {
      const asigRes = await supabase
        .from("workout_assignments")
        .select("group_slot_id, scheduled_date, grupo_aviso, microcycles ( mesocycles ( periodization_id ) )")
        .in("group_slot_id", vivos.map((h) => h.id));
      if (asigRes.error) {
        console.error("[leerPlanDelGrupo] asignaciones del grupo", asigRes.error);
      } else {
        const asignaciones: AsignacionDelHueco[] = [];
        for (const fila of (asigRes.data ?? []) as Array<{
          group_slot_id: string | null;
          scheduled_date: string;
          grupo_aviso: string | null;
          microcycles?: unknown;
        }>) {
          const micro = (Array.isArray(fila.microcycles) ? fila.microcycles[0] : fila.microcycles) as
            | { mesocycles?: unknown }
            | null
            | undefined;
          const meso = (Array.isArray(micro?.mesocycles) ? micro?.mesocycles[0] : micro?.mesocycles) as
            | { periodization_id?: string }
            | null
            | undefined;
          const athleteId = meso?.periodization_id ? atletaDelPlan.get(meso.periodization_id) : undefined;
          if (!athleteId || !fila.group_slot_id) continue;
          asignaciones.push({ athleteId, slotId: fila.group_slot_id, fecha: fila.scheduled_date, aviso: fila.grupo_aviso });
        }
        anotarDiaEnSuPlan(recibe, asignaciones, new Map(vivos.map((h) => [h.id, shiftIso(h.weekStart, h.dia - 1)] as const)));
      }
    }

    const nombrePorId = new Map(miembros.map((m) => [m.athleteId, m.nombre] as const));
    const huecoPorId = new Map(huecos.map((h) => [h.id, h] as const));
    const cambios: CambioVisible[] = [];
    for (const o of (ovRes.error ? [] : (ovRes.data ?? [])) as Array<{
      athlete_id: string;
      slot_id: string;
      tipo: TipoDeCambio;
      revision_vista: number;
      antes: FotoDeEntreno;
      despues: FotoDeEntreno | null;
    }>) {
      const h = huecoPorId.get(o.slot_id);
      const nombre = nombrePorId.get(o.athlete_id);
      if (!h || !nombre) continue; // ya no está en el grupo: lo suyo es suyo (D9)
      // Guardado sin cambiar nada (registros de antes de `hayDiferencia`): no es un cambio.
      if (!hayDiferencia({ tipo: o.tipo, antes: o.antes, despues: o.despues })) continue;
      cambios.push({
        athleteId: o.athlete_id,
        nombre,
        slotId: o.slot_id,
        tipo: o.tipo,
        // Un hueco quitado no tiene conflicto que decidir: lo cambiado es suyo (aplicar-plan.ts, paso 6).
        conflicto: estadoFrenteAlGrupo({ revisionVista: o.revision_vista }, h.borrado ? null : h.revision) === "conflicto",
        frase: fraseDeCambio(nombre, { tipo: o.tipo, antes: o.antes, despues: o.despues }),
        fecha: shiftIso(h.weekStart, h.dia - 1),
        carga: cargaDelCambio(o.tipo, o.despues, h.disciplina, fichas),
      });
    }
    cambios.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, "es"));

    const ap = ((aRes.error ? [] : aRes.data) ?? []) as Array<{
      id: string;
      version: number;
      creado_en: string;
      deshecho_en: string | null;
      resumen: { frase?: string } | null;
    }>;
    const ultima = ap[0]
      ? {
          id: ap[0].id,
          version: ap[0].version,
          creadoEn: ap[0].creado_en,
          deshecha: ap[0].deshecho_en != null,
          frase: ap[0].resumen?.frase ?? null,
        }
      : null;

    return {
      estado: "activo",
      plan: { id: plan.id, nombre: plan.name, start_date: plan.start_date, end_date: plan.end_date },
      semanas,
      huecos: huecosVista,
      miembros,
      recibe,
      cambios,
      ultimaAplicacion: ultima,
      pendientesDeAplicar: huecosPendientes(
        ((hRes.data ?? []) as FilaHueco[]).map((r) => ({ borrado: r.borrado_en != null, actualizado: r.updated_at ?? null })),
        ultima && !ultima.deshecha ? ultima.creadoEn : null,
      ),
      carrerasDelPlan,
    };
  } catch (err) {
    console.error("[leerPlanDelGrupo]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}

/**
 * Huecos cambiados (o borrados) después de la última aplicación viva: lo que
 * «Aplicar» llevaría. Sin aplicación, todos los vivos. Aproximado a propósito
 * (la vista previa es la que manda): sirve para avisar «hay cambios sin aplicar».
 */
export function huecosPendientes(
  huecos: ReadonlyArray<{ borrado: boolean; actualizado: string | null }>,
  ultimaAplicacion: string | null,
): number {
  if (!ultimaAplicacion) return huecos.filter((h) => !h.borrado).length;
  return huecos.filter((h) => h.actualizado != null && h.actualizado > ultimaAplicacion).length;
}

/** Bloques y semanas de un plan (del grupo o de un atleta) con su tipo. */
export async function leerEstructura(
  supabase: SupabaseLike,
  planId: string,
  ciclo: number | null = null,
): Promise<
  | {
      ok: true;
      semanas: SemanaDelGrupoVista[];
      weekStartPorSemana: Map<string, string>;
    }
  | { ok: false; error: string }
> {
  const { data: mesos, error: mErr } = await supabase
    .from("mesocycles")
    .select("id, phase_id, order_index, training_phases ( code, name )")
    .eq("periodization_id", planId);
  if (mErr) return { ok: false, error: mErr.message ?? "No se pudieron leer los bloques." };
  const bloques = ((mesos ?? []) as Array<{
    id: string;
    phase_id: number;
    order_index: number;
    training_phases?: { code?: string; name?: string } | Array<{ code?: string; name?: string }> | null;
  }>).sort((a, b) => a.order_index - b.order_index);
  if (bloques.length === 0) return { ok: true, semanas: [], weekStartPorSemana: new Map() };
  const { data: micros, error: sErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, microcycle_type")
    .in("mesocycle_id", bloques.map((b) => b.id));
  if (sErr) return { ok: false, error: sErr.message ?? "No se pudieron leer las semanas." };
  const filas = ((micros ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string; microcycle_type: string | null }>)
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
  const tipos = tiposDeLasSemanasGuardadas(bloques, filas, ciclo);
  const semanas: SemanaDelGrupoVista[] = filas.map((f, i) => {
    const tp = bloques.find((b) => b.id === f.mesocycle_id)?.training_phases;
    const fase = (Array.isArray(tp) ? tp[0] : tp)?.name ?? null;
    const tipo = tipos[i] ?? null;
    return {
      id: f.id,
      weekStart: f.week_start,
      descarga: esDescarga(tipo),
      numero: i + 1,
      mesocycleId: f.mesocycle_id,
      tipo: tipo ? (NOMBRE_TIPO[tipo] ?? tipo) : null,
      fase,
    };
  });
  return { ok: true, semanas, weekStartPorSemana: new Map(filas.map((f) => [f.id, f.week_start] as const)) };
}

/* -------------------------------------------------------------------------- */
/* Lo que necesita «Aplicar»                                                   */
/* -------------------------------------------------------------------------- */

/** Dónde recibe el atleta el plan del grupo. */
export type DestinoDelAtleta =
  | { tipo: "vinculado"; planId: string; nombre: string }
  | { tipo: "enlazar"; planId: string; nombre: string }
  | { tipo: "crear"; cicloPropio: number | null };

export interface AtletaCargado extends AtletaParaAplicar {
  destino: DestinoDelAtleta;
  /** weekStart → microcycle id en su plan (vacío si se crea). */
  semanaIdPorLunes: Record<string, string>;
}

export interface DatosParaAplicar {
  /** La fase de cada semana del grupo (bloque, casilla por deporte, limitador). Vacío = no se pudo leer: la matriz lee «base». */
  fases?: Map<string, FaseDeLaSemana>;
  /** Nombres de las familias de las escaleras de vuelta de sus lesiones. */
  nombresDeFamilias?: Map<string, string>;
  grupo: { id: string; nombre: string };
  plan: { id: string; nombre: string; start_date: string; end_date: string };
  semanasDelGrupo: SemanaDelGrupo[];
  huecos: HuecoDelGrupo[];
  atletas: AtletaCargado[];
  index: CatalogBlockRow[];
  traducciones: Traducciones;
  /** Revisión de cada hueco (para «mantener»). */
  revisionDe: Record<string, number>;
  /** La técnica del grupo un día (`tecnica-por-atleta.ts`); ausente = ninguna. */
  tecnicaDelGrupoEn?: (fecha: string) => TecnicaNatacion | null;
  /** El texto de los entrenos de natación que pueden tocar (lo que se adapta a cada uno). */
  textosDeNatacion?: Map<number, string>;
}

/** Disciplina y zona de una fila del atleta, con las mismas fuentes que el motor. */
export function situarFila(
  a: {
    workout_id: number | null;
    session_id: string | null;
    custom_description: string | null;
    workout_sessions?: unknown;
  },
  bloquePorWorkout: ReadonlyMap<number, CatalogBlockRow>,
  t: Traducciones,
): { disciplina: string | null; zona: string | null } {
  if (a.workout_id == null && a.session_id == null && isStrengthDoseTitle(a.custom_description)) {
    return { disciplina: "gimnasio", zona: null };
  }
  const b = a.workout_id != null ? bloquePorWorkout.get(a.workout_id) : undefined;
  if (b) return { disciplina: t.discCodigoPorId.get(b.disciplineId) ?? null, zona: b.zoneCode || null };
  const ses = (Array.isArray(a.workout_sessions) ? a.workout_sessions[0] : a.workout_sessions) as
    | { disciplines?: { code?: string } | Array<{ code?: string }> | null }
    | null
    | undefined;
  const d = Array.isArray(ses?.disciplines) ? ses?.disciplines[0] : ses?.disciplines;
  return { disciplina: d?.code ?? null, zona: null };
}

const SELECT_FILA =
  "id, microcycle_id, scheduled_date, workout_id, session_id, custom_description, status, is_manual_override, generated_status, planned_tss, scheduled_time, override_warmup_session_id, override_cooldown_session_id, planned_duration_s, planned_distance_m, group_slot_id, group_slot_revision, workout_sessions!workout_assignments_session_id_fkey ( disciplines ( code ) )";

/** Las filas de un plan de atleta (todas las semanas), paginadas. */
async function filasDelPlan(
  supabase: SupabaseLike,
  microIds: readonly string[],
): Promise<Array<Record<string, unknown>> | null> {
  const out: Array<Record<string, unknown>> = [];
  for (let i = 0; i < microIds.length; i += 20) {
    for (let page = 0; page < 20; page++) {
      const leer = (columnas: string) =>
        supabase
          .from("workout_assignments")
          .select(columnas)
          .in("microcycle_id", microIds.slice(i, i + 20))
          .order("id")
          .range(page * 1000, page * 1000 + 999);
      // Con `marco_editado` si la migración 20261017200000 está; si no, sin él
      // (la fila no lo trae y «Aplicar» no lo compara). Igual con `opcional`
      // (20261220140000): sin ella, la fila no la trae.
      let { data, error } = { data: null as unknown[] | null, error: null as { code?: string; message?: string } | null };
      for (let intento = 0; intento < 3; intento++) {
        const columnas = [
          SELECT_FILA,
          ...(sinMarcoEditado(supabase) ? [] : [COLUMNA_MARCO_EDITADO]),
          ...(sinOpcional(supabase) ? [] : [COLUMNA_OPCIONAL]),
        ].join(", ");
        ({ data, error } = await leer(columnas));
        if (error && !sinMarcoEditado(supabase) && faltaElMarcoEditado(error)) {
          anotarSinMarcoEditado(supabase);
          continue;
        }
        if (error && !sinOpcional(supabase) && faltaLaColumnaOpcional(error)) {
          anotarSinOpcional(supabase);
          continue;
        }
        break;
      }
      if (error) {
        console.error("[plan del grupo] leer filas del atleta", error.message);
        return null;
      }
      const filas = (data ?? []) as Array<Record<string, unknown>>;
      out.push(...filas);
      if (filas.length < 1000) break;
    }
  }
  return out;
}

/**
 * Todo lo que hace falta para planificar «Aplicar» (y su vista previa). Los
 * atletas son los miembros ACTUALES del grupo. Error legible si algo no se
 * puede leer: nunca se planifica a ciegas.
 */
export async function cargarParaAplicar(
  supabase: SupabaseLike,
  planId: string,
  opts: { soloAtletas?: readonly string[] } = {},
): Promise<{ ok: true; data: DatosParaAplicar } | { ok: false; error: string; pendiente?: boolean }> {
  const pRes = await supabase
    .from("periodizations")
    .select("id, name, start_date, end_date, group_id, athlete_groups ( id, name, recovery_cycle_weeks )")
    .eq("id", planId)
    .maybeSingle();
  if (esGruposSinActivar(pRes.error)) return { ok: false, error: "El plan del grupo está pendiente de activar.", pendiente: true };
  if (pRes.error || !pRes.data) return { ok: false, error: "No encuentro el plan del grupo." };
  const p = pRes.data as {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    group_id: string | null;
    athlete_groups?: { id: string; name: string; recovery_cycle_weeks: number | null } | Array<{ id: string; name: string; recovery_cycle_weeks: number | null }> | null;
  };
  const g = Array.isArray(p.athlete_groups) ? p.athlete_groups[0] : p.athlete_groups;
  if (!p.group_id || !g) return { ok: false, error: "Ese plan no es de un grupo." };

  const est = await leerEstructura(supabase, planId, g.recovery_cycle_weeks ?? null);
  if (!est.ok) return { ok: false, error: est.error };

  const [hRes, mRes, indexDelCatalogo, t, materialDelGrupo] = await Promise.all([
    leerHuecosDelGrupo(supabase, (q) => q.eq("periodization_id", planId)),
    supabase
      .from("athlete_group_members")
      .select("athlete_id, ciclo_propio, athletes ( first_name, last_name, available_days, recovery_cycle_weeks, equipment_profile )")
      .eq("group_id", p.group_id),
    cargarIndiceDelCatalogo(supabase),
    cargarTraducciones(supabase),
    // Lo que cada atleta no puso lo marca el grupo (`materialQueRige`, fail-soft).
    leerMaterialDelGrupo(supabase, p.group_id),
  ]);
  if (hRes.error) return { ok: false, error: "No he podido leer los huecos del grupo." };
  if (mRes.error) return { ok: false, error: "No he podido leer quién está en el grupo." };
  if (indexDelCatalogo.length === 0) return { ok: false, error: "No he podido leer tu biblioteca." };

  const huecos = ((hRes.data ?? []) as FilaHueco[])
    .map((r) => aHueco(r, est.weekStartPorSemana))
    .filter((h): h is HuecoDelGrupo => h != null);
  // Las alternativas colgadas que eligieron sus huecos: «Aplicar» da a cada uno la de SU nivel.
  const index = [...indexDelCatalogo, ...(await colgadasDeLosHuecos(supabase, huecos.flatMap((h) => (h.workoutId != null ? [h.workoutId] : []))))];
  const slotIds = huecos.map((h) => h.id);
  const bloquePorWorkout = new Map(index.map((r) => [r.workoutId, r] as const));

  let miembros = (mRes.data ?? []) as Array<{
    athlete_id: string;
    ciclo_propio: boolean | null;
    athletes?: unknown;
  }>;
  if (opts.soloAtletas) {
    const solo = new Set(opts.soloAtletas);
    miembros = miembros.filter((m) => solo.has(m.athlete_id));
  }
  const niveles = await nivelesDeAtletas(supabase, miembros.map((m) => m.athlete_id), t);

  // Sus lesiones (con etapas), en UNA lectura para todos. Sin la migración de
  // la gestión de lesiones, como hasta hoy: «Aplicar» no las mira. Un fallo de
  // verdad para la vista previa: nunca se escribe carrera a un lesionado a ciegas.
  const lesionesPorAtleta = new Map<string, AthleteInjuryRow[]>();
  const ids = miembros.map((m) => m.athlete_id);
  if (ids.length > 0) {
    const l = await leerLesionesConEtapas(supabase, (q) => q.in("athlete_id", ids).in("status", ["activa", "recuperandose"]));
    if (l.error && !l.noDesplegada) return { ok: false, error: "No he podido leer las lesiones de los atletas." };
    for (const r of l.rows) lesionesPorAtleta.set(r.athlete_id, [...(lesionesPorAtleta.get(r.athlete_id) ?? []), r]);
  }
  const [fases, nombresDeFamilias, tecnicas, textosDeNatacion, ritmosPorAtleta] = await Promise.all([
    lesionesPorAtleta.size > 0 ? fasesDelPlan(supabase, planId, est.semanas) : Promise.resolve(new Map<string, FaseDeLaSemana>()),
    nombresDeLasEscaleras(supabase, [...lesionesPorAtleta.values()].flat()),
    // Su técnica y la del grupo (con la de cada mesociclo): sus ejercicios en los nados del grupo (`tecnica-por-atleta.ts`).
    leerTecnicasDelGrupo(supabase, { grupoId: g.id, athleteIds: ids, planId }),
    textosDeLosNados(supabase, huecos, index, t),
    // Sus ritmos (de sus zonas), solo los lesionados: su hueco de texto trasladado pasa los metros a tiempo a SU ritmo.
    Promise.all(
      [...lesionesPorAtleta.keys()].map(async (id) => [id, ritmosDeSusZonas(await zonasDelAtletaCon(supabase, id))] as const),
    ).then((xs) => new Map<string, RitmosDelAtleta>(xs)),
  ]);

  const atletas: AtletaCargado[] = [];
  for (const m of miembros) {
    const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as {
      first_name?: string;
      last_name?: string;
      available_days?: number[] | null;
      recovery_cycle_weeks?: number | null;
      equipment_profile?: unknown;
    } | null;
    const nombre = nombreDeAtleta(a);
    const nv = niveles.get(m.athlete_id) ?? {};
    const pertenencia = await fetchPertenencia(supabase, m.athlete_id);
    const dias = diasDelAtleta(a?.available_days ?? null, pertenencia).dias;
    const cicloPropio = m.ciclo_propio === true ? (a?.recovery_cycle_weeks ?? null) : null;

    // Su destino: el plan ya vinculado; si no, el suyo que se solapa con el
    // del grupo (se enlaza); si no, uno nuevo con la estructura del grupo.
    const { data: planes, error: plErr } = await supabase
      .from("periodizations")
      .select("id, name, start_date, end_date, group_plan_id")
      .eq("athlete_id", m.athlete_id);
    if (plErr) return { ok: false, error: `No he podido leer los planes de ${nombre}.` };
    const lista = (planes ?? []) as Array<{ id: string; name: string; start_date: string; end_date: string; group_plan_id: string | null }>;
    const vinculado = lista.find((x) => x.group_plan_id === planId);
    const solapado = lista
      .filter((x) => x.group_plan_id == null && x.start_date <= p.end_date && x.end_date >= p.start_date)
      .sort((x, y) => y.end_date.localeCompare(x.end_date))[0];
    const destino: DestinoDelAtleta = vinculado
      ? { tipo: "vinculado", planId: vinculado.id, nombre: vinculado.name }
      : solapado
        ? { tipo: "enlazar", planId: solapado.id, nombre: solapado.name }
        : { tipo: "crear", cicloPropio };

    let semanas: AtletaParaAplicar["semanas"] = [];
    const semanaIdPorLunes: Record<string, string> = {};
    let filas: FilaDelAtleta[] = [];
    if (destino.tipo === "crear") {
      // Las semanas serán las del grupo; su descarga, la de SU ciclo si
      // tiene excepción de ciclo (D7), si no la del grupo.
      const suCiclo = cicloPropio != null ? await derivarDescargasConCiclo(supabase, planId, cicloPropio) : null;
      semanas = est.semanas.map((s) => ({ id: null, weekStart: s.weekStart, descarga: suCiclo?.get(s.weekStart) ?? s.descarga }));
    } else {
      const suya = await leerEstructura(supabase, destino.planId, cicloPropio ?? g.recovery_cycle_weeks ?? null);
      if (!suya.ok) return { ok: false, error: `No he podido leer el plan de ${nombre}.` };
      const conPorCrear: Array<AtletaParaAplicar["semanas"][number]> = suya.semanas.map((s) => ({ id: s.id, weekStart: s.weekStart, descarga: s.descarga }));
      for (const s of suya.semanas) semanaIdPorLunes[s.weekStart] = s.id;
      // LA TEMPORADA CONTINUA (23-oct-2026): las semanas del grupo que su plan
      // aún no tiene —y que ningún otro plan suyo cubre— entran como semanas
      // POR CREAR (id null): «Aplicar» las crea solas al escribir
      // (`asegurarSemanas`, en `escribirAtleta`), vacías y sin bloque.
      const suyas = new Set(suya.semanas.map((s) => s.weekStart));
      const otrosSuyos = lista.filter((x) => x.id !== destino.planId);
      for (const s of est.semanas) {
        if (suyas.has(s.weekStart) || otrosSuyos.some((x) => x.start_date <= s.weekStart && s.weekStart <= x.end_date)) continue;
        conPorCrear.push({ id: null, weekStart: s.weekStart, descarga: s.descarga });
      }
      semanas = conPorCrear.sort((x, y) => x.weekStart.localeCompare(y.weekStart));
      const crudas = await filasDelPlan(supabase, suya.semanas.map((s) => s.id));
      if (crudas == null) return { ok: false, error: `No he podido leer el calendario de ${nombre}.` };
      filas = crudas.map((r) => {
        const sit = situarFila(r as never, bloquePorWorkout, t);
        return {
          id: String(r.id),
          fecha: String(r.scheduled_date),
          microcycleId: String(r.microcycle_id),
          disciplina: sit.disciplina,
          zona: sit.zona,
          workoutId: (r.workout_id as number | null) ?? null,
          titulo: (r.custom_description as string | null) ?? null,
          status: (r.status as FilaDelAtleta["status"]) ?? "planned",
          groupSlotId: (r.group_slot_id as string | null) ?? null,
          groupSlotRevision: (r.group_slot_revision as number | null) ?? null,
          duracionS: (r.planned_duration_s as number | null) ?? null,
          distanciaM: r.planned_distance_m != null ? Number(r.planned_distance_m) : null,
          hora: (r.scheduled_time as string | null) ?? null,
          // `undefined` = la base no tiene la columna: no se compara.
          ...(COLUMNA_MARCO_EDITADO in r ? { marcoEditado: leerMarcoEditado(r.marco_editado) } : {}),
          ...(COLUMNA_OPCIONAL in r ? { opcional: leerOpcional(r) } : {}),
        };
      });
    }

    const [ovRes, objetivos] = await Promise.all([
      slotIds.length > 0
        ? supabase
            .from("group_slot_overrides")
            .select("slot_id, tipo, assignment_id, revision_vista")
            .eq("athlete_id", m.athlete_id)
            .in("slot_id", slotIds)
        : Promise.resolve({ data: [], error: null }),
      leerObjetivosEfectivos<{ event_date: string; priority: string; carrera_id: string }>(
        supabase,
        m.athlete_id,
        "event_date, priority",
        { pertenencia },
      ),
    ]);
    if (ovRes.error) return { ok: false, error: `No he podido leer los cambios de ${nombre}.` };
    const overrides: OverrideDelAtleta[] = ((ovRes.data ?? []) as Array<{
      slot_id: string;
      tipo: OverrideDelAtleta["tipo"];
      assignment_id: string | null;
      revision_vista: number;
    }>).map((o) => ({ slotId: o.slot_id, tipo: o.tipo, assignmentId: o.assignment_id, revisionVista: o.revision_vista }));
    const carreras = (objetivos.data ?? [])
      .filter((c) => c.priority === "A" || c.priority === "B")
      .map((c) => c.event_date)
      .filter((d): d is string => typeof d === "string");
    // Las carreras a las que va (para los huecos «solo para los que van a X»).
    const carrerasIds = (objetivos.data ?? []).map((c) => c.carrera_id);

    atletas.push({
      athleteId: m.athlete_id,
      nombre,
      semanas,
      niveles: nv,
      nivelPorDefecto: representativeLevelN(nv),
      diasDisponibles: dias,
      filas,
      overrides,
      carreras,
      carrerasIds,
      destino,
      semanaIdPorLunes,
      tecnica: tecnicas.porAtleta.get(m.athlete_id) ?? null,
      ...(lesionesPorAtleta.has(m.athlete_id)
        ? {
            gestion: {
              lesiones: lesionesPorAtleta.get(m.athlete_id)!,
              diasDePiscina:
                materialQueRige(
                  parseEquipmentProfile(a?.equipment_profile),
                  materialDelGrupo.estado === "ok" ? materialDelGrupo.material : null,
                ).perfil.pool_days ?? null,
              ritmos: ritmosPorAtleta.get(m.athlete_id),
            },
          }
        : {}),
    });
  }

  return {
    ok: true,
    data: {
      grupo: { id: g.id, nombre: g.name },
      plan: { id: p.id, nombre: p.name, start_date: p.start_date, end_date: p.end_date },
      semanasDelGrupo: est.semanas.map((s) => ({ id: s.id, weekStart: s.weekStart, descarga: s.descarga })),
      huecos,
      atletas,
      index,
      traducciones: t,
      revisionDe: Object.fromEntries(huecos.map((h) => [h.id, h.revision])),
      fases,
      nombresDeFamilias,
      tecnicaDelGrupoEn: (fecha: string) => tecnicas.delGrupoEn(fecha),
      textosDeNatacion,
    },
  };
}

/**
 * El texto (su notación) de los entrenos de natación que pueden tocarle a
 * alguien en estos huecos: el del hueco, los de su escalera en todos los
 * niveles y sus colgadas. Lo que `tecnica-por-atleta.ts` adapta al «Aplicar».
 * Fail-soft: sin textos, el nado del grupo llega tal cual.
 */
async function textosDeLosNados(
  supabase: SupabaseLike,
  huecos: readonly HuecoDelGrupo[],
  index: readonly FilaDelIndice[],
  t: Traducciones,
): Promise<Map<number, string>> {
  const deNado = huecos.filter((h) => h.disciplina === "natacion" && !h.borrado && h.workoutId != null);
  if (deNado.length === 0) return new Map();
  const ids = new Set(deNado.map((h) => h.workoutId!));
  const familias = new Set(index.filter((r) => ids.has(r.workoutId) && r.familyId).map((r) => r.familyId!));
  const colgadas = new Set(index.filter((r) => ids.has(r.workoutId) && r.colgadaDe != null).map((r) => r.colgadaDe!));
  const natacion = t.discIdPorCodigo.get("natacion");
  for (const r of index) {
    if (natacion != null && r.disciplineId !== natacion) continue;
    if ((r.familyId && familias.has(r.familyId)) || (r.colgadaDe != null && (colgadas.has(r.colgadaDe) || ids.has(r.colgadaDe)))) ids.add(r.workoutId);
  }
  try {
    const fichas = await fichasDeEntrenos(supabase, [...ids]);
    return new Map([...fichas].flatMap(([id, f]) => (f.titulo ? [[id, f.titulo] as const] : [])));
  } catch {
    return new Map();
  }
}

/** Descargas por lunes del plan del grupo recalculadas con OTRO ciclo (D7). */
async function derivarDescargasConCiclo(
  supabase: SupabaseLike,
  planId: string,
  ciclo: number,
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const { data: mesos } = await supabase
    .from("mesocycles")
    .select("id, phase_id, order_index")
    .eq("periodization_id", planId);
  const bloques = ((mesos ?? []) as Array<{ id: string; phase_id: number; order_index: number }>).sort(
    (a, b) => a.order_index - b.order_index,
  );
  if (bloques.length === 0) return out;
  const { data: micros } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start")
    .in("mesocycle_id", bloques.map((b) => b.id));
  const filas = ((micros ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string }>).sort((a, b) =>
    a.week_start.localeCompare(b.week_start),
  );
  const idx = new Map(bloques.map((b, i) => [b.id, i] as const));
  const tipos = tiposDeSemana(
    bloques,
    filas.map((f) => ({ bloque: idx.get(f.mesocycle_id) ?? 0, week_start: f.week_start })),
    ciclo,
  );
  filas.forEach((f, i) => out.set(f.week_start, esDescarga(tipos[i])));
  return out;
}

/* -------------------------------------------------------------------------- */
/* El plan de UN atleta: qué viene del grupo                                   */
/* -------------------------------------------------------------------------- */

/** La marca de una fila del atleta frente al grupo. */
export interface MarcaDelGrupo {
  estado: "del_grupo" | "cambiado" | "conflicto";
  slotId: string;
  /** «Luis · mar · Carrera Z5 → Carrera Z2» (null si sigue siendo del grupo). */
  frase: string | null;
  /** El porqué de algo que revisar (día movido, sin equivalente). */
  aviso: string | null;
}

export type VinculoDelPlan =
  | { estado: "sin_grupo" }
  | { estado: "pendiente" }
  | {
      estado: "activo";
      grupo: { id: string; nombre: string; color: string };
      groupPlanId: string;
      /** assignmentId → su marca. */
      marcas: Record<string, MarcaDelGrupo>;
      /** Todos los cambios tuyos en este atleta (incluidas las lápidas, que no tienen fila). */
      cambios: Array<{ slotId: string; tipo: TipoDeCambio; conflicto: boolean; frase: string; fecha: string; assignmentId: string | null }>;
      /** Filas del grupo con algo que revisar (movidas de día, sin equivalente…), con su porqué. */
      revisar: Array<{ assignmentId: string; fecha: string; aviso: string }>;
      athleteId: string;
    };

/**
 * Lo del grupo en el plan de un atleta. FAIL-SOFT: sin la migración, o si el
 * plan no recibe el de un grupo, `sin_grupo`/`pendiente` y la vista de semanas
 * se pinta como siempre.
 */
export async function leerVinculoDelPlanDelAtleta(supabase: SupabaseLike, planId: string): Promise<VinculoDelPlan> {
  try {
    const pRes = await supabase
      .from("periodizations")
      .select("id, athlete_id, group_plan_id, athletes ( first_name, last_name )")
      .eq("id", planId)
      .maybeSingle();
    if (esGruposSinActivar(pRes.error)) return { estado: "pendiente" };
    if (pRes.error || !pRes.data) return { estado: "sin_grupo" };
    const p = pRes.data as { athlete_id: string; group_plan_id: string | null; athletes?: unknown };
    if (!p.group_plan_id) return { estado: "sin_grupo" };
    const a = (Array.isArray(p.athletes) ? p.athletes[0] : p.athletes) as { first_name?: string; last_name?: string } | null;
    const nombre = a?.first_name?.trim() || nombreDeAtleta(a);

    const gRes = await supabase
      .from("periodizations")
      .select("id, group_id, athlete_groups ( id, name, color )")
      .eq("id", p.group_plan_id)
      .maybeSingle();
    const gp = gRes.data as { athlete_groups?: unknown } | null;
    const g = (Array.isArray(gp?.athlete_groups) ? gp?.athlete_groups[0] : gp?.athlete_groups) as
      | { id: string; name: string; color: string }
      | null
      | undefined;
    if (gRes.error || !g) return { estado: "sin_grupo" };

    const est = await leerEstructura(supabase, p.group_plan_id);
    if (!est.ok) return { estado: "sin_grupo" };
    const [hRes, ovRes] = await Promise.all([
      leerHuecosDelGrupo(supabase, (q) => q.eq("periodization_id", p.group_plan_id)),
      supabase
        .from("group_slot_overrides")
        .select("slot_id, tipo, assignment_id, revision_vista, antes, despues")
        .eq("athlete_id", p.athlete_id),
    ]);
    if (hRes.error) return { estado: "sin_grupo" };
    const huecos = new Map(
      ((hRes.data ?? []) as FilaHueco[])
        .map((r) => aHueco(r, est.weekStartPorSemana))
        .filter((h): h is HuecoDelGrupo => h != null)
        .map((h) => [h.id, h] as const),
    );

    const mRes = await supabase.from("mesocycles").select("id").eq("periodization_id", planId);
    const mesoIds = ((mRes.data ?? []) as Array<{ id: string }>).map((m) => m.id);
    const sRes = mesoIds.length > 0 ? await supabase.from("microcycles").select("id").in("mesocycle_id", mesoIds) : { data: [] };
    const microIds = ((sRes.data ?? []) as Array<{ id: string }>).map((s) => s.id);
    const filas: Array<{ id: string; group_slot_id: string | null; grupo_aviso: string | null; scheduled_date: string; status: string }> = [];
    for (let i = 0; i < microIds.length; i += 50) {
      const { data, error } = await supabase
        .from("workout_assignments")
        .select("id, group_slot_id, grupo_aviso, scheduled_date, status")
        .in("microcycle_id", microIds.slice(i, i + 50))
        .not("group_slot_id", "is", null);
      if (error) return esGruposSinActivar(error) ? { estado: "pendiente" } : { estado: "sin_grupo" };
      filas.push(...((data ?? []) as typeof filas));
    }

    const overrides = (ovRes.error ? [] : (ovRes.data ?? [])) as Array<{
      slot_id: string;
      tipo: TipoDeCambio;
      assignment_id: string | null;
      revision_vista: number;
      antes: FotoDeEntreno;
      despues: FotoDeEntreno | null;
    }>;
    // Guardado sin cambiar nada (registros de antes de `hayDiferencia`): no es un cambio.
    const ovPorHueco = new Map(
      overrides
        .filter((o) => huecos.has(o.slot_id) && hayDiferencia({ tipo: o.tipo, antes: o.antes, despues: o.despues }))
        .map((o) => [o.slot_id, o] as const),
    );

    const marcas: Record<string, MarcaDelGrupo> = {};
    for (const f of filas) {
      if (!f.group_slot_id) continue;
      const h = huecos.get(f.group_slot_id);
      if (!h) continue;
      const o = ovPorHueco.get(f.group_slot_id);
      const estado = estadoFrenteAlGrupo(o ? { revisionVista: o.revision_vista } : null, h.borrado ? null : h.revision);
      marcas[f.id] = {
        estado,
        slotId: f.group_slot_id,
        frase: o ? fraseDeCambio(nombre, { tipo: o.tipo, antes: o.antes, despues: o.despues }) : null,
        aviso: f.grupo_aviso ?? null,
      };
    }
    const cambios = [...ovPorHueco.values()]
      .map((o) => {
        const h = huecos.get(o.slot_id)!;
        return {
          slotId: o.slot_id,
          tipo: o.tipo,
          conflicto: estadoFrenteAlGrupo({ revisionVista: o.revision_vista }, h.borrado ? null : h.revision) === "conflicto",
          frase: fraseDeCambio(nombre, { tipo: o.tipo, antes: o.antes, despues: o.despues }),
          fecha: shiftIso(h.weekStart, h.dia - 1),
          assignmentId: o.assignment_id,
        };
      })
      .sort((x, y) => x.fecha.localeCompare(y.fecha));

    const revisar = filas
      .filter((f) => f.grupo_aviso && f.status === "planned" && huecos.has(f.group_slot_id ?? ""))
      .map((f) => ({ assignmentId: f.id, fecha: f.scheduled_date, aviso: f.grupo_aviso! }))
      .sort((x, y) => x.fecha.localeCompare(y.fecha));

    return {
      estado: "activo",
      grupo: { id: g.id, nombre: g.name, color: g.color },
      groupPlanId: p.group_plan_id,
      marcas,
      cambios,
      revisar,
      athleteId: p.athlete_id,
    };
  } catch (err) {
    console.error("[leerVinculoDelPlanDelAtleta]", err);
    return { estado: "sin_grupo" };
  }
}
