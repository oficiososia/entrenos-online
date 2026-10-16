/**
 * segundo-bloque.ts — EL SEGUNDO BLOQUE de una celda en un nivel: cuando los
 * diez de un nivel son suyos y quiere otra escalera de la misma zona y objetivo
 * (su decisión del 16-oct, «Pide un entreno» §8.3), se abre otro bloque con su
 * propio orden de diez, en vez de pisar uno suyo.
 *
 * La base lo permite con la migración
 * `supabase/migrations/20261016180000_segundo_bloque_por_celda.sql` (columna
 * `workout_blocks.bloque_n`, dentro del UNIQUE de la coordenada). Sin ella el
 * código funciona como siempre (un bloque por nivel) y abrir el segundo se
 * NIEGA antes de escribir nada, con `FALTA_MIGRACION_SEGUNDO_BLOQUE`.
 *
 * ── LOS PELDAÑOS DE UN NIVEL SON LA UNIÓN DE SUS BLOQUES (16-oct) ───────────
 * Lo que lista «sus peldaños de un nivel» los ve en UN orden: por `bloque_n` y,
 * dentro, por `variation_index`, numerados #1…#10 (el bloque 1) y #11… (el 2,
 * que sigue la numeración en su orden). Ese número es `posicionEnElNivel`, la
 * única definición: `(bloque_n − 1) × 10 + variation_index` — exacta porque el
 * CHECK de `workouts.variation_index` es 1…10, así que dos bloques nunca
 * comparten número y se vuelve al sitio con `sitioEnElNivel`. Con un solo
 * bloque (todo lo que existe hoy) el número ES el `variation_index`: nada
 * cambia.
 *
 * Las lecturas no traen `bloque_n` en su select: `bloqueNDeLosNiveles` lo pide
 * SOLO para los bloques que comparten nivel con otro. Sin la migración no
 * puede haber dos, y con ella mientras nadie abra un segundo bloque tampoco:
 * cero consultas de más, las lecturas hacen exactamente lo de antes.
 *
 * Las escrituras van a un bloque concreto (`bloqueN` en `escribirPeldanoCore`,
 * el sitio con su `bloque_n` en `sustituirEnSuSitio`); sin `bloqueN`, la
 * coordenada es el PRIMER bloque, el de siempre.
 *
 * LA FAMILIA (`workout_families`, una por celda y dueño) ata los diez niveles
 * del bloque 1. Un bloque que no es el primero NO se liga a ninguna: una
 * segunda familia por celda no cabe (su UNIQUE), y ligarlo a la misma haría
 * que familia × nivel dejara de ser UN bloque, que es lo que leen el motor del
 * plan (`collectFamilyRungs`) y los huecos del grupo (`escaleraDe`).
 * `generarParaDiezNiveles` lleva el bloque 2 a cada nivel por la coordenada y
 * su número (`bloqueN`), no por la familia: no la necesita.
 *
 * Quién lo llama: `generar-diez-niveles.ts` y `lib/library/pedido/guardar.ts`
 * (`bloquesDeLaCelda`, `celdaDelBloque`); y las lecturas por nivel
 * (`derivar/celda-queries.ts`, la hoja del catálogo en `queries.ts`, el índice
 * del plan en `assign-catalog-workouts.ts`, `ai/rung-generator.ts`,
 * `pedido/buscar-queries.ts`, `import-tp-actions.ts`, `catalog-cell-core.ts`,
 * `sustituir-peldano.ts`).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { CeldaDeBase } from "@/lib/library/derivar/celda-queries";
import type { CatalogSheetRow } from "@/lib/library/queries";

type Db = SupabaseClient<Database>;

export const MIGRACION_SEGUNDO_BLOQUE = "supabase/migrations/20261016180000_segundo_bloque_por_celda.sql";

export const FALTA_MIGRACION_SEGUNDO_BLOQUE =
  `Falta aplicar la migración del segundo bloque (${MIGRACION_SEGUNDO_BLOQUE}): sin ella no se puede abrir otro bloque en un nivel lleno.`;

/** El tope de bloques de una celda en un nivel (el CHECK de la migración). */
export const BLOQUES_MAXIMOS = 9;

/** ¿El error es «esa columna no existe»? (42703, o el mensaje de PostgREST). */
export function faltaLaColumna(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204" || /bloque_n/.test(error.message ?? "");
}

export type LecturaDeMigracion = { ok: true; data: boolean } | { ok: false; error: string };

/** ¿Está la migración del segundo bloque? Una consulta de una fila. */
export async function hayMigracionDelSegundoBloque(supabase: Db): Promise<LecturaDeMigracion> {
  const { error } = await supabase.from("workout_blocks").select("bloque_n" as never).limit(1);
  if (!error) return { ok: true, data: true };
  if (faltaLaColumna(error)) return { ok: true, data: false };
  return { ok: false, error: "No se ha podido leer la biblioteca. La consulta falló." };
}

/** Un bloque de la celda con su nivel y su número de bloque. */
export interface BloqueDeLaCelda {
  id: number;
  level_id: number;
  bloque_n: number;
  zone_volume_meters: number | null;
  zone_volume_seconds: number | null;
  level_locked: boolean;
}

export type LecturaDeBloques =
  | { ok: true; data: BloqueDeLaCelda[] | null /* null = sin la migración */ }
  | { ok: false; error: string };

/** Los bloques de una celda con su `bloque_n`; `null` si la migración no está. */
export async function bloquesDeLaCelda(
  supabase: Db,
  ids: { discipline_id: number; zone_id: number; objective_id: number },
): Promise<LecturaDeBloques> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select("id, level_id, bloque_n, zone_volume_meters, zone_volume_seconds, level_locked" as never)
    .eq("discipline_id", ids.discipline_id)
    .eq("zone_id", ids.zone_id)
    .eq("objective_id", ids.objective_id);
  if (error) {
    if (faltaLaColumna(error)) return { ok: true, data: null };
    return { ok: false, error: "No se ha podido leer la celda. La consulta falló." };
  }
  return { ok: true, data: ((data ?? []) as unknown as BloqueDeLaCelda[]).sort((a, b) => a.id - b.id) };
}

/**
 * La celda con UN solo bloque por nivel, el `n`: sus peldaños (con el
 * `variation_index` de SU bloque, 1…10) y la cabecera de cada nivel (volumen
 * de zona, candado) del bloque `n`. Un nivel sin bloque `n` queda vacío
 * (`block_id` null). Puro.
 */
export function celdaDelBloque(celda: CeldaDeBase, bloques: readonly BloqueDeLaCelda[], n: number): CeldaDeBase {
  const delBloque = bloques.filter((b) => b.bloque_n === n);
  const ids = new Set(delBloque.map((b) => b.id));
  const porLevel = new Map(delBloque.map((b) => [b.level_id, b]));
  return {
    ...celda,
    niveles: celda.niveles.map((nv) => {
      const b = porLevel.get(nv.level_id);
      return {
        ...nv,
        block_id: b?.id ?? null,
        zona_m: b?.zone_volume_meters ?? null,
        zona_s: b?.zone_volume_seconds ?? null,
        level_locked: b?.level_locked ?? false,
      };
    }),
    // La lectura de la celda numera en el NIVEL (#11… el bloque 2); dentro de
    // un bloque, cada peldaño vuelve a su `variation_index`.
    peldanos: celda.peldanos
      .filter((p) => ids.has(p.block_id))
      .map((p) => ({ ...p, variation_index: p.indice_del_bloque })),
  };
}

/** El `bloque_n` de un bloque (1 si no está en la lista). */
export function bloqueNDe(bloques: readonly BloqueDeLaCelda[] | null, blockId: number): number {
  return bloques?.find((b) => b.id === blockId)?.bloque_n ?? 1;
}

/* ========================================================================== */
/* El número de un peldaño en su nivel                                          */
/* ========================================================================== */

/** Peldaños de un bloque: el CHECK de `workouts.variation_index` (1…10). */
export const PELDANOS_POR_BLOQUE = 10;

/**
 * EL NÚMERO de un peldaño en su nivel: #1…#10 el bloque 1, #11…#20 el 2…
 * La única definición del orden de un nivel con varios bloques.
 */
export function posicionEnElNivel(bloqueN: number, variationIndex: number): number {
  return (Math.max(1, bloqueN) - 1) * PELDANOS_POR_BLOQUE + variationIndex;
}

/** Al revés: de su número en el nivel a su sitio (bloque y `variation_index`). */
export function sitioEnElNivel(posicion: number): { bloque_n: number; variation_index: number } {
  const p = Math.max(1, Math.floor(posicion));
  return {
    bloque_n: Math.floor((p - 1) / PELDANOS_POR_BLOQUE) + 1,
    variation_index: ((p - 1) % PELDANOS_POR_BLOQUE) + 1,
  };
}

/* ========================================================================== */
/* El `bloque_n` de los bloques que comparten nivel                             */
/* ========================================================================== */

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Un bloque y la clave de su nivel (coordenada × nivel, como la arme quien llama). */
export interface BloqueDeUnNivel {
  id: number;
  nivel: string;
}

/** El `bloque_n` de un bloque en el mapa de `bloqueNDeLosNiveles` (1 si no está). */
export function nDelBloque(mapa: ReadonlyMap<number, number>, blockId: number): number {
  return mapa.get(blockId) ?? 1;
}

/**
 * El `bloque_n` de los bloques que COMPARTEN nivel con otro (misma `nivel`).
 * Los demás no entran en el mapa: son el 1. Sin ningún nivel repetido —sin la
 * migración no puede haberlo; con ella, mientras nadie abra un segundo bloque—
 * no consulta nada.
 *
 * Nunca falla: si la lectura de `bloque_n` falla, se toma el orden en que se
 * crearon (`id`), que es el mismo (el segundo se abre con el primero lleno), y
 * se avisa en el log. Una lectura no se cae por una columna de orden.
 */
export async function bloqueNDeLosNiveles(
  supabase: SupabaseLike,
  bloques: readonly BloqueDeUnNivel[],
): Promise<Map<number, number>> {
  const porNivel = new Map<string, Set<number>>();
  for (const b of bloques) {
    const s = porNivel.get(b.nivel) ?? new Set<number>();
    s.add(b.id);
    porNivel.set(b.nivel, s);
  }
  const repetidos = [...porNivel.values()].filter((s) => s.size > 1);
  const mapa = new Map<number, number>();
  if (repetidos.length === 0) return mapa;

  const ids = repetidos.flatMap((s) => [...s]);
  const { data, error } = await supabase.from("workout_blocks").select("id, bloque_n").in("id", ids);
  if (!error && Array.isArray(data)) {
    for (const r of data as Array<{ id: number; bloque_n: number | null }>) mapa.set(r.id, r.bloque_n ?? 1);
    return mapa;
  }
  console.warn("[bloqueNDeLosNiveles] no se ha podido leer bloque_n; se ordena por creación", error);
  for (const s of repetidos) [...s].sort((a, b) => a - b).forEach((id, i) => mapa.set(id, i + 1));
  return mapa;
}

/** Bloques en el orden del nivel: por su número y, en el raro empate, por creación. */
export function enOrdenDeBloque<T extends { id: number }>(bloques: readonly T[], mapa: ReadonlyMap<number, number>): T[] {
  return [...bloques].sort((a, b) => nDelBloque(mapa, a.id) - nDelBloque(mapa, b.id) || a.id - b.id);
}

/**
 * De cada nivel, solo su PRIMER bloque: lo que toca una escritura por la
 * coordenada sin `bloqueN` (importar de TrainingPeaks, la hoja). Para que la
 * pasada en seco mire exactamente lo que se va a escribir. Sin niveles con dos
 * bloques devuelve las filas tal cual, sin consultar nada.
 */
export async function primerosBloques<T extends { id: number }>(
  supabase: SupabaseLike,
  filas: readonly T[],
  nivel: (f: T) => string,
): Promise<T[]> {
  const mapa = await bloqueNDeLosNiveles(supabase, filas.map((f) => ({ id: f.id, nivel: nivel(f) })));
  if (mapa.size === 0) return [...filas];
  const primero = new Map<string, T>();
  for (const f of enOrdenDeBloque(filas, mapa)) if (!primero.has(nivel(f))) primero.set(nivel(f), f);
  const quedan = new Set([...primero.values()].map((f) => f.id));
  return filas.filter((f) => quedan.has(f.id));
}

/* ========================================================================== */
/* La hoja del catálogo: una fila por nivel                                     */
/* ========================================================================== */

/**
 * Las filas de la hoja (una por BLOQUE, como las lee `getCatalogSheetRaw`)
 * unidas en UNA por nivel: la cabecera (id, nombre, volúmenes, familia,
 * candado, dureza) es la del primer bloque; los peldaños, los de todos sus
 * bloques en el orden del nivel, cada uno con su número (`idx`: #11… el bloque
 * 2) y su `bloque_n`; las colgadas, todas; `ladder_count`, la suma. Así el
 * mapa, la hoja y la pantalla de la celda cuentan un nivel una vez, sin
 * duplicar ni mezclar. Sin niveles con dos bloques no consulta nada y devuelve
 * las filas tal cual. La llama `getCatalogSheetRaw`.
 */
export async function hojaPorNivel(supabase: SupabaseLike, rows: readonly CatalogSheetRow[]): Promise<CatalogSheetRow[]> {
  const mapa = await bloqueNDeLosNiveles(
    supabase,
    rows.map((r) => ({ id: r.id, nivel: `${r.zone_code}|${r.obj_code}|${r.level_n}` })),
  );
  return unirFilasDeLaHoja(rows, mapa);
}

/** Lo puro de `hojaPorNivel`, con el mapa de `bloqueNDeLosNiveles`. */
export function unirFilasDeLaHoja(rows: readonly CatalogSheetRow[], mapa: ReadonlyMap<number, number>): CatalogSheetRow[] {
  if (mapa.size === 0) return [...rows];
  const grupos = new Map<string, CatalogSheetRow[]>();
  const orden: string[] = [];
  for (const r of rows) {
    const k = `${r.zone_code}|${r.obj_code}|${r.level_n}`;
    const g = grupos.get(k);
    if (g) g.push(r);
    else {
      grupos.set(k, [r]);
      orden.push(k);
    }
  }
  return orden.map((k) => {
    const g = enOrdenDeBloque(grupos.get(k)!, mapa);
    const base = g[0]!;
    if (g.length === 1 && nDelBloque(mapa, base.id) === 1) return base;
    return {
      ...base,
      peldanos: g.flatMap((r) => {
        const n = nDelBloque(mapa, r.id);
        return r.peldanos.map((p) => ({ ...p, idx: posicionEnElNivel(n, p.idx), bloque_n: n }));
      }),
      colgadas: g.flatMap((r) => r.colgadas ?? []),
      ladder_count: g.reduce((s, r) => s + r.ladder_count, 0),
    };
  });
}
