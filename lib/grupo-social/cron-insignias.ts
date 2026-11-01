/**
 * LA PASADA DIARIA de insignias (el cron `app/api/cron/grupo/route.ts`, 06:00
 * UTC, después de la traída de intervals.icu de las 05:00 para que lo de ayer
 * ya cuente):
 *
 *   1. `grupo_estadisticas_para_insignias(secreto)` → la serie de cada miembro
 *      activo de algún grupo (semanas, meses, récords y lo ya ganado);
 *   2. `evaluarInsignias` (`insignias.ts`, puro) → las nuevas de cada uno;
 *   3. `grupo_otorgar_insignias(secreto, …)` → las inserta y devuelve SOLO las
 *      que de verdad entraron (las repetidas se ignoran: dos pasadas el mismo
 *      día no avisan dos veces);
 *   4. aviso push a cada atleta con insignias nuevas, con su nombre visible
 *      del catálogo (`lib/push/insignia-push.ts`).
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
  type RecordJson,
  type SemanaJson,
} from "@/lib/grupo-social/contrato";
import {
  esClaveInsignia,
  evaluarInsignias,
  tituloDeInsignia,
  type EntradaInsignias,
  type InsigniaNueva,
} from "@/lib/grupo-social/insignias";
import { hoyEnMadrid } from "@/lib/grupo-social/semana";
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
      lesion: s.lesion === true,
      grupoPlanificadas: num(s.grupo_planificadas),
      grupoHechas: num(s.grupo_hechas),
      metaPct: s.meta_pct == null ? null : num(s.meta_pct),
    }));
  const meses = lista(fila.meses)
    .map((x) => x as Partial<MesJson>)
    .filter((m) => typeof m.mes === "string" && /^\d{4}-\d{2}$/.test(m.mes))
    .map((m) => ({ mes: m.mes as string, segundos: num(m.segundos), planificadas: num(m.planificadas), hechas: num(m.hechas) }));
  const records = lista(fila.records)
    .map((x) => x as Partial<RecordJson>)
    .filter(
      (r) =>
        (r.deporte === "natacion" || r.deporte === "carrera" || r.deporte === "ciclismo") &&
        typeof r.dia === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(r.dia),
    )
    .map((r) => ({ deporte: r.deporte as RecordJson["deporte"], dia: r.dia as string, metros: num(r.metros) }));
  const ganadas = lista(fila.ganadas)
    .map((x) => x as { clave?: unknown; periodo?: unknown })
    .filter((g) => esClaveInsignia(g.clave) && typeof g.periodo === "string")
    .map((g) => ({ clave: g.clave as InsigniaNueva["clave"], periodo: g.periodo as string }));
  return { semanas, meses, records, ganadas };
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
}

export async function pasadaDeInsignias(deps: DependenciasDeLaPasada): Promise<ResultadoDeLaPasada> {
  const hoy = deps.hoy ?? hoyEnMadrid();

  const { data, error } = await deps.supabase.rpc(RPC_GRUPO.estadisticasParaInsignias, { p_secreto: deps.secreto });
  if (error) {
    console.error("[cron.grupo] estadísticas", error.message);
    return { ok: false, motivo: "estadisticas", mensaje: "No se pudieron leer las estadísticas." };
  }
  const filas = (Array.isArray(data) ? data : []) as Array<{
    athlete_id?: unknown;
    semanas?: unknown;
    meses?: unknown;
    records?: unknown;
    ganadas?: unknown;
  }>;

  const propuestas: Array<{ athlete_id: string; clave: string; periodo: string; detalle: InsigniaNueva["detalle"] }> = [];
  for (const fila of filas) {
    if (typeof fila.athlete_id !== "string") continue;
    for (const n of evaluarInsignias(entradaDesdeEstadisticas(fila), { hoy })) {
      propuestas.push({ athlete_id: fila.athlete_id, clave: n.clave, periodo: n.periodo, detalle: n.detalle });
    }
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
  return { ok: true, atletas: filas.length, propuestas: propuestas.length, otorgadas: otorgadas.length, avisos };
}
