/**
 * Tool `search_catalog`: buscar peldaños del catálogo por COORDENADA
 * (disciplina × zona × objetivo × nivel), texto libre y — lo que de verdad
 * distingue a este catálogo — DUREZA objetivo.
 *
 * REUSO, no reimplementación: la búsqueda la hace la RPC `filter_workouts`
 * (`docs/bd/RPC_REFERENCE.md` §3), la misma que usan las tools del copiloto
 * interno (`lib/ai/tools.ts`). Aquí solo se añade la capa que a la RPC le
 * falta: la dureza, que vive en las columnas DERIVADAS de `workouts`
 * (migración 20260802130000) y que se pide en una segunda query por los ids
 * que ya devolvió la RPC.
 *
 * Por qué no embeddings: la review-3 §4.2 lo deja escrito — para "dame un Z4
 * de nivel 7 con esta dureza y este volumen", el SQL determinista por
 * coordenada es MEJOR que la búsqueda semántica. El texto libre (`texto`) va
 * al full-text español que ya trae la RPC.
 */

import type { McpSupabase } from "@/lib/mcp/client";
import {
  clampLimit,
  dbError,
  pageMeta,
  type McpPage,
  type McpToolError,
} from "@/lib/mcp/contract";

export interface CatalogSearchParams {
  disciplina?: string | null;
  zona?: string | null;
  objetivo?: string | null;
  nivel?: number | null;
  /** Dureza ∈ [0,1] (workouts.hardness). Ordena por cercanía y recorta por tolerancia. */
  dureza_objetivo?: number | null;
  /** Tolerancia ± sobre `dureza_objetivo`. Default 0.08 (la del rung-generator). */
  dureza_tolerancia?: number | null;
  texto?: string | null;
  limite?: number | null;
  offset?: number | null;
}

export interface CatalogItem {
  workout_id: number;
  block_id: number;
  /**
   * `variation_index` (1..10) — o NULL si es una alternativa COLGADA
   * (migración 20260804193000): el copiloto "las encuentra a todas", pero no
   * tienen peldaño hasta que el coach las promociona.
   */
  peldano: number | null;
  descripcion: string;
  coordenada: {
    disciplina: string;
    zona: string;
    objetivo: string;
    nivel: number;
  };
  nombre_celda: string | null;
  estado_estructura: string;
  dosis_objetivo: {
    duracion_s: number | null;
    volumen_m: number | null;
  };
  dureza: number | null;
  densidad: number | null;
  continuidad: number | null;
  piezas: number | null;
  tramo_mas_largo: number | null;
  volumen_en_zona: number | null;
  unidad: string | null;
}

/**
 * La tolerancia por defecto es la MISMA constante calibrada del generador de
 * peldaños (`DEFAULT_HARDNESS_TOLERANCE` = 0.08 en lib/ai/rung-generator.ts):
 * ~72% del ancho de un peldaño, holgado para el ruido de medición pero sin
 * devolver el peldaño vecino haciéndolo pasar por el pedido.
 */
export const DEFAULT_HARDNESS_TOLERANCE_SEARCH = 0.08;

/** Sobre-lectura para poder filtrar por dureza y aun así llenar la página. */
const OVERFETCH_FACTOR = 4;
const OVERFETCH_MAX = 200;

export async function searchCatalog(
  supabase: McpSupabase,
  params: CatalogSearchParams,
): Promise<
  { entrenos: CatalogItem[]; pagina: McpPage; total_catalogo: number | null } | McpToolError
> {
  const limite = clampLimit(params.limite);
  const offset = Math.max(0, Math.trunc(params.offset ?? 0));
  const buscaDureza = params.dureza_objetivo != null;

  if (
    params.dureza_objetivo != null &&
    (params.dureza_objetivo < 0 || params.dureza_objetivo > 1)
  ) {
    return {
      error: {
        codigo: "entrada_invalida",
        mensaje: "dureza_objetivo debe estar entre 0 y 1.",
        pista: "0 = muy troceado/blando, 1 = continuo/duro. Usa measure_workout para medir una sesión concreta.",
      },
    };
  }

  // Con dureza pedimos más filas de las que devolveremos: la RPC no sabe
  // filtrar por dureza, así que el recorte ocurre aquí y sin colchón se
  // devolverían páginas medio vacías.
  const rpcLimit = buscaDureza
    ? Math.min(OVERFETCH_MAX, limite * OVERFETCH_FACTOR)
    : limite;

  const { data, error } = await supabase.rpc("filter_workouts", {
    p_disc: params.disciplina ? [params.disciplina] : undefined,
    p_zone: params.zona ? [params.zona] : undefined,
    p_obj: params.objetivo ? [params.objetivo] : undefined,
    p_lvl: params.nivel != null ? [params.nivel] : undefined,
    p_q: params.texto ?? undefined,
    p_limit: rpcLimit,
    p_offset: offset,
  });

  if (error) return dbError(error, "search_catalog");

  const rows = data ?? [];
  if (rows.length === 0) {
    return { entrenos: [], pagina: pageMeta(0, limite, offset), total_catalogo: 0 };
  }

  const totalCatalogo = rows[0]?.total_count ?? null;

  // Segunda query: las columnas de dureza DERIVADAS, que la RPC no devuelve.
  const ids = rows.map((r) => r.id);
  const { data: metrics, error: mErr } = await supabase
    .from("workouts")
    .select(
      "id, hardness, density, continuity, pieces, longest_bout, zone_amount, measure_unit",
    )
    .in("id", ids);
  if (mErr) return dbError(mErr, "search_catalog (dureza)");

  const byId = new Map((metrics ?? []).map((m) => [m.id, m] as const));

  let entrenos: CatalogItem[] = rows.map((r) => {
    const m = byId.get(r.id);
    return {
      workout_id: r.id,
      block_id: r.block_id,
      peldano: r.variation_index,
      descripcion: r.description,
      coordenada: {
        disciplina: r.disc_code,
        zona: r.zone_code,
        objetivo: r.obj_code,
        nivel: r.level_n,
      },
      nombre_celda: r.notes ?? null,
      estado_estructura: r.structure_status,
      dosis_objetivo: {
        duracion_s: r.target_duration_seconds ?? null,
        volumen_m: r.target_volume_meters ?? null,
      },
      dureza: m?.hardness ?? null,
      densidad: m?.density ?? null,
      continuidad: m?.continuity ?? null,
      piezas: m?.pieces ?? null,
      tramo_mas_largo: m?.longest_bout ?? null,
      volumen_en_zona: m?.zone_amount ?? null,
      unidad: m?.measure_unit ?? null,
    };
  });

  if (buscaDureza) {
    const objetivo = params.dureza_objetivo!;
    const tol = params.dureza_tolerancia ?? DEFAULT_HARDNESS_TOLERANCE_SEARCH;
    entrenos = entrenos
      // Sin dureza medida no se puede afirmar que cumple: fuera. Un `null`
      // colado como 0 haría pasar por "blandísimo" a lo que solo es no medible.
      .filter((e) => e.dureza != null && Math.abs(e.dureza - objetivo) <= tol)
      .sort(
        (a, b) => Math.abs(a.dureza! - objetivo) - Math.abs(b.dureza! - objetivo),
      );
  }

  entrenos = entrenos.slice(0, limite);

  return {
    entrenos,
    pagina: pageMeta(entrenos.length, limite, offset),
    total_catalogo: totalCatalogo,
  };
}
