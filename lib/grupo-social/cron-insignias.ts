/**
 * LA PASADA DIARIA de insignias (el cron `app/api/cron/grupo/route.ts`, 06:00
 * UTC, después de la traída de intervals.icu de las 05:00 para que lo de ayer
 * ya cuente):
 *
 *   1. `grupo_atletas_para_insignias(secreto)` → los miembros activos de algún
 *      grupo; y `grupo_estadisticas_para_insignias(secreto, …, p_athlete_ids)`
 *      en lotes de 25 → la serie de cada uno (semanas, meses, récords y lo ya
 *      ganado);
 *   2. `evaluarInsignias` (`insignias.ts`, puro) → las nuevas de cada uno;
 *   3. `grupo_otorgar_insignias(secreto, …)` → las inserta y devuelve SOLO las
 *      que de verdad entraron (las repetidas se ignoran: dos pasadas el mismo
 *      día no avisan dos veces);
 *   4. aviso push a cada atleta con insignias nuevas, con su nombre visible
 *      del catálogo (`lib/push/insignia-push.ts`).
 *
 * Y las METAS DEL MES del grupo (fase 2, `DISENO.md` §2.7-§2.9):
 *   · `grupo_metas_hitos(secreto, mes anterior)` → «Meta del mes» y «Récord
 *     del grupo» (`insigniasDeMetasDelMes`) del mes que acaba de cerrar, para
 *     quien aportó; entran con las demás en el paso 3 (y en su aviso). Cada
 *     día se vuelve a mirar el mes anterior: lo repetido no entra.
 *   · `grupo_metas_hitos(secreto, mes en curso)` → a quien comparte, aviso
 *     «Tu grupo» de la meta alcanzada / récord batido, UNO por atleta, meta y
 *     mes (`grupo_metas_avisos_marcar` devuelve solo los nuevos) y como mucho
 *     uno al día. Sin claves VAPID no se apunta nada (se avisará cuando las haya).
 *   Si la base aún no tiene las funciones de metas, se sigue sin ellas.
 *
 * SIN sesión y SIN clave de servicio: cliente anon (`clienteSinSesion`) y las
 * RPC con el secreto `grupo_cron` (`GRUPO_CRON_DB_SECRET`), patrón de la
 * traída de intervals.icu. El aviso nunca tumba la pasada: las insignias ya
 * están guardadas cuando se envía.
 *
 * Solo de la app del entrenador (no es espejo de Nexo). Lo prueba
 * `cron-insignias.test.ts` con el cliente y el aviso simulados.
 */

import {
  RPC_GRUPO,
  type FilaInsignia,
  type MesJson,
  type SemanaJson,
} from "@/lib/grupo-social/contrato";
import {
  esClaveInsignia,
  evaluarInsignias,
  insigniasDeMetasDelMes,
  type HitoDeMetaDelMes,
  porDeporteDeMes,
  separarRecords,
  tituloDeInsignia,
  type EntradaInsignias,
  type InsigniaNueva,
} from "@/lib/grupo-social/insignias";
import { esClaveMeta } from "@/lib/grupo-social/metas-mes";
import { claveMes, hoyEnMadrid, mesAnterior } from "@/lib/grupo-social/semana";
import type { AvisoDeMeta } from "@/lib/push/metas-push";
import type { SendSummary } from "@/lib/push/send-core";

/** Solo `rpc` (sintaxis de método: el cliente tipado de `clienteSinSesion` encaja). */
export interface CronRpcLike {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { code?: string | null; message?: string | null } | null }>;
}

/** Cuántas insignias por llamada a `grupo_otorgar_insignias` (el jsonb no crece sin tope). */
export const LOTE_DE_OTORGAR = 500;

/** Cuántos atletas por llamada a `grupo_estadisticas_para_insignias` (cada llamada, lejos del statement_timeout). */
export const LOTE_DE_ESTADISTICAS = 25;

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

const lista = (v: unknown): unknown[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
};

/** Una fila de `grupo_estadisticas_para_insignias` (jsonb snake_case) → la entrada de `evaluarInsignias`. PURA. */
export function entradaDesdeEstadisticas(fila: {
  semanas?: unknown;
  meses?: unknown;
  records?: unknown;
  ganadas?: unknown;
}): EntradaInsignias {
  const semanas = lista(fila.semanas)
    .map((x) => x as Partial<SemanaJson>)
    .filter((s) => typeof s.semana === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.semana))
    .map((s) => ({
      semana: s.semana as string,
      planificadas: num(s.planificadas),
      hechas: num(s.hechas),
      nadosHechos: num(s.nados_hechos),
      segundosHechos: num(s.segundos_hechos),
      metaAlcanzada: typeof s.meta_alcanzada === "boolean" ? s.meta_alcanzada : null,
    }));
  const meses = lista(fila.meses)
    .map((x) => x as Partial<MesJson>)
    .filter((m) => typeof m.mes === "string" && /^\d{4}-\d{2}$/.test(m.mes))
    .map((m) => ({
      mes: m.mes as string,
      segundos: num(m.segundos),
      planificadas: num(m.planificadas),
      hechas: num(m.hechas),
      porDeporte: porDeporteDeMes(m.por_deporte),
    }));
  // Distancia, desnivel por salida y logros viajan juntos en `records` (ver `separarRecords`).
  const { records, desniveles, logros } = separarRecords(lista(fila.records));
  const ganadas = lista(fila.ganadas)
    .map((x) => x as { clave?: unknown; periodo?: unknown })
    .filter((g) => esClaveInsignia(g.clave) && typeof g.periodo === "string")
    .map((g) => ({ clave: g.clave as InsigniaNueva["clave"], periodo: g.periodo as string }));
  return { semanas, meses, records, desniveles, logros, ganadas };
}

/** Las insignias otorgadas → el nombre visible de cada una, agrupado por atleta (orden de llegada). PURA. */
export function titulosPorAtleta(otorgadas: readonly Pick<FilaInsignia, "athlete_id" | "clave" | "periodo">[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const o of otorgadas) {
    if (!esClaveInsignia(o.clave)) continue;
    const l = m.get(o.athlete_id) ?? [];
    l.push(tituloDeInsignia(o.clave, o.periodo));
    m.set(o.athlete_id, l);
  }
  return m;
}

export type ResultadoDeLaPasada =
  | {
      ok: true;
      /** Atletas evaluados. */
      atletas: number;
      /** Insignias que `evaluarInsignias` propuso. */
      propuestas: number;
      /** Las que entraron de verdad (nuevas). */
      otorgadas: number;
      /** Resumen de los avisos; `null` si no se envió (sin claves, nada nuevo o fallo de lectura). */
      avisos: SendSummary | null;
      /** Avisos de metas del mes del grupo; `null` si no se envió (sin claves, nada nuevo o fallo). */
      avisosDeMetas: SendSummary | null;
    }
  | { ok: false; motivo: "estadisticas" | "otorgar"; mensaje: string };

export interface DependenciasDeLaPasada {
  supabase: CronRpcLike;
  /** `GRUPO_CRON_DB_SECRET`. */
  secreto: string;
  /** Hoy en Madrid; por defecto, el de verdad. */
  hoy?: string;
  /** El aviso (`avisarDeInsignias` con las claves VAPID); sin él, no se avisa. */
  avisar?: (titulos: ReadonlyMap<string, readonly string[]>) => Promise<SendSummary | null>;
  /** El aviso de metas del mes (`avisarDeMetas` con las claves VAPID); sin él, ni se avisa ni se apunta. */
  avisarMetas?: (avisos: ReadonlyMap<string, readonly AvisoDeMeta[]>, mes: string) => Promise<SendSummary | null>;
}

/** Una fila de `grupo_metas_hitos` ya validada. */
export interface FilaDeHito {
  group_id: string;
  /** «YYYY-MM». */
  mes: string;
  athlete_id: string;
  clave: HitoDeMetaDelMes["meta"];
  alcanzada: boolean;
  record_batido: boolean;
  aporto: boolean;
}

/** Las filas de `grupo_metas_hitos` validadas; lo que no encaja se descarta. PURA. */
export function filasDeHitos(data: unknown): FilaDeHito[] {
  const out: FilaDeHito[] = [];
  for (const x of (Array.isArray(data) ? data : []) as Array<Record<string, unknown> | null>) {
    if (!x || typeof x.group_id !== "string" || typeof x.athlete_id !== "string" || !esClaveMeta(x.clave)) continue;
    const mes = typeof x.mes === "string" ? x.mes.slice(0, 7) : "";
    if (!/^\d{4}-\d{2}$/.test(mes)) continue;
    out.push({
      group_id: x.group_id,
      mes,
      athlete_id: x.athlete_id,
      clave: x.clave,
      alcanzada: x.alcanzada === true,
      record_batido: x.record_batido === true,
      aporto: x.aporto === true,
    });
  }
  return out;
}

export interface AvisoCandidato {
  athlete_id: string;
  motivo: "meta_mes" | "record_grupo";
  /** «group_id:YYYY-MM:clave». */
  item_id: string;
}

/** Los avisos de meta/récord candidatos del mes en curso (a todos los que comparten). PURA. */
export function avisosCandidatos(filas: readonly FilaDeHito[]): AvisoCandidato[] {
  const out: AvisoCandidato[] = [];
  for (const f of filas) {
    const item_id = `${f.group_id}:${f.mes}:${f.clave}`;
    if (f.alcanzada) out.push({ athlete_id: f.athlete_id, motivo: "meta_mes", item_id });
    if (f.record_batido) out.push({ athlete_id: f.athlete_id, motivo: "record_grupo", item_id });
  }
  return out;
}

/** Lo que devolvió `grupo_metas_avisos_marcar` (los NUEVOS) → los avisos de cada atleta. PURA. */
export function avisosPorAtleta(nuevos: unknown): Map<string, AvisoDeMeta[]> {
  const m = new Map<string, AvisoDeMeta[]>();
  for (const x of (Array.isArray(nuevos) ? nuevos : []) as Array<Record<string, unknown> | null>) {
    if (!x || typeof x.athlete_id !== "string" || typeof x.item_id !== "string") continue;
    const clave = x.item_id.split(":")[2];
    if (!esClaveMeta(clave) || (x.motivo !== "meta_mes" && x.motivo !== "record_grupo")) continue;
    const l = m.get(x.athlete_id) ?? [];
    l.push({ tipo: x.motivo === "meta_mes" ? "meta" : "record", meta: clave });
    m.set(x.athlete_id, l);
  }
  return m;
}

async function leerHitos(deps: DependenciasDeLaPasada, mes: string): Promise<FilaDeHito[]> {
  const { data, error } = await deps.supabase.rpc(RPC_GRUPO.metasHitos, { p_secreto: deps.secreto, p_mes: `${mes}-01` });
  if (error) {
    // Sin la migración de la fase 2 (o con un fallo), las metas no tumban la pasada de insignias.
    console.error("[cron.grupo] metas: hitos", error.message);
    return [];
  }
  return filasDeHitos(data);
}

/** Los avisos de metas del mes en curso: apunta (solo los nuevos vuelven) y avisa. Nunca lanza. */
async function avisarMetasDelMes(deps: DependenciasDeLaPasada, mes: string): Promise<SendSummary | null> {
  if (!deps.avisarMetas) return null;
  try {
    const candidatos = avisosCandidatos(await leerHitos(deps, mes));
    if (candidatos.length === 0) return null;
    const r = await deps.supabase.rpc(RPC_GRUPO.metasAvisosMarcar, { p_secreto: deps.secreto, p_avisos: candidatos });
    if (r.error) {
      console.error("[cron.grupo] metas: marcar avisos", r.error.message);
      return null;
    }
    const porAtleta = avisosPorAtleta(r.data);
    return porAtleta.size > 0 ? await deps.avisarMetas(porAtleta, mes) : null;
  } catch (e) {
    console.error("[cron.grupo] metas: avisos", e);
    return null;
  }
}

type FilaDeEstadisticas = {
  athlete_id?: unknown;
  semanas?: unknown;
  meses?: unknown;
  records?: unknown;
  ganadas?: unknown;
};

/**
 * Las estadísticas de todos, en lotes de `LOTE_DE_ESTADISTICAS` atletas: una
 * sola llamada con todos los miembros puede pasar del statement_timeout del
 * rol (la RPC recorre hasta 60 semanas y toda la historia mensual de cada uno).
 */
async function leerEstadisticas(deps: DependenciasDeLaPasada): Promise<FilaDeEstadisticas[] | null> {
  const lista = await deps.supabase.rpc(RPC_GRUPO.atletasParaInsignias, { p_secreto: deps.secreto });
  if (lista.error) {
    console.error("[cron.grupo] atletas", lista.error.message);
    return null;
  }
  const ids = (Array.isArray(lista.data) ? lista.data : [])
    .map((x) => (x as { athlete_id?: unknown }).athlete_id)
    .filter((x): x is string => typeof x === "string");
  const filas: FilaDeEstadisticas[] = [];
  for (let i = 0; i < ids.length; i += LOTE_DE_ESTADISTICAS) {
    const { data, error } = await deps.supabase.rpc(RPC_GRUPO.estadisticasParaInsignias, {
      p_secreto: deps.secreto,
      p_athlete_ids: ids.slice(i, i + LOTE_DE_ESTADISTICAS),
    });
    if (error) {
      console.error("[cron.grupo] estadísticas", error.message);
      return null;
    }
    filas.push(...((Array.isArray(data) ? data : []) as FilaDeEstadisticas[]));
  }
  return filas;
}

export async function pasadaDeInsignias(deps: DependenciasDeLaPasada): Promise<ResultadoDeLaPasada> {
  const hoy = deps.hoy ?? hoyEnMadrid();

  const filas = await leerEstadisticas(deps);
  if (filas === null) {
    return { ok: false, motivo: "estadisticas", mensaje: "No se pudieron leer las estadísticas." };
  }

  const propuestas: Array<{ athlete_id: string; clave: string; periodo: string; detalle: InsigniaNueva["detalle"] }> = [];
  for (const fila of filas) {
    if (typeof fila.athlete_id !== "string") continue;
    for (const n of evaluarInsignias(entradaDesdeEstadisticas(fila), { hoy })) {
      propuestas.push({ athlete_id: fila.athlete_id, clave: n.clave, periodo: n.periodo, detalle: n.detalle });
    }
  }

  // Las metas del grupo del mes que acaba de cerrar.
  const mesActual = claveMes(hoy);
  const hitos: HitoDeMetaDelMes[] = (await leerHitos(deps, mesAnterior(mesActual))).map((f) => ({
    athleteId: f.athlete_id,
    mes: f.mes,
    meta: f.clave,
    alcanzada: f.alcanzada,
    recordBatido: f.record_batido,
    aporto: f.aporto,
  }));
  for (const n of insigniasDeMetasDelMes(hitos, { hoy })) {
    propuestas.push({ athlete_id: n.athleteId, clave: n.clave, periodo: n.periodo, detalle: n.detalle });
  }

  const otorgadas: FilaInsignia[] = [];
  for (let i = 0; i < propuestas.length; i += LOTE_DE_OTORGAR) {
    const lote = propuestas.slice(i, i + LOTE_DE_OTORGAR);
    const r = await deps.supabase.rpc(RPC_GRUPO.otorgarInsignias, { p_secreto: deps.secreto, p_insignias: lote });
    if (r.error) {
      console.error("[cron.grupo] otorgar", r.error.message);
      // Lo de los lotes anteriores YA está guardado: se avisa de eso antes de salir.
      if (otorgadas.length > 0 && deps.avisar) await deps.avisar(titulosPorAtleta(otorgadas));
      return { ok: false, motivo: "otorgar", mensaje: "No se pudieron guardar las insignias." };
    }
    otorgadas.push(...((Array.isArray(r.data) ? r.data : []) as FilaInsignia[]));
  }

  const avisos = otorgadas.length > 0 && deps.avisar ? await deps.avisar(titulosPorAtleta(otorgadas)) : null;
  const avisosDeMetas = await avisarMetasDelMes(deps, mesActual);
  return { ok: true, atletas: filas.length, propuestas: propuestas.length, otorgadas: otorgadas.length, avisos, avisosDeMetas };
}
