/**
 * celda-a-su-nivel.ts — LAS TRES ELECCIONES DE ENTRENO DEL «＋» Y DE «PONER LA
 * SEMANA», en un solo sitio: la celda (disciplina, zona) A SU NIVEL, su sesión
 * LARGA de la biblioteca y el PELDAÑO que toca a esa semana del bloque.
 *
 *   · `celdaASuNivel` — `resolveCatalogWorkout` (la regla de nivel del motor)
 *     probando las zonas en su orden;
 *   · `largaDeSuBiblioteca` — a su nivel (sin él, el más alto por debajo; si
 *     tampoco, el más bajo por encima), la ESCALERA más larga (duración de su
 *     peldaño más largo; luego TSS; luego la clave: determinista);
 *   · `peldanoDeSuSemana` — desde el de partida de su fase
 *     (`peldanoDePartida`), `proyectarFila` sobre la escalera de su nivel
 *     (`escaleraDelNivel`): lo mismo que escribe «Duplicar y progresar». Una
 *     elección suya, de su escalera, manda.
 *
 * Quién lo llama: el sugeridor del «＋» (`sugeridor-de-huecos.ts`, que añade
 * encima su variedad por FAMILIA, sus etiquetas y sus puntos) y «Poner la
 * semana» (`poner-la-semana.ts`). Antes cada uno tenía su copia; una regla de
 * elección que cambia aquí cambia en los dos. PURO: sin BD ni reloj.
 */

import { resolveCatalogWorkout, type CatalogBlockRow } from "./resolve-catalog-workout";
import { claveDelNivel, escaleraDelNivel } from "./progresion-por-orden";
import { proyectarFila, type MotivoDeProyeccion, type SemanaDestino } from "./proyectar-semana";
import { peldanoDePartida } from "./siguiente-peldano";

/** Las traducciones código ↔ id que hacen falta para buscar en el índice. */
export interface CatalogoDeCeldas {
  disciplinaIdPorCodigo: ReadonlyMap<string, number>;
  /** Clave `disciplina|Zx` → `zones.id`. */
  zonaIdPorCodigo: ReadonlyMap<string, number>;
  nivelIdPorN: ReadonlyMap<number, number>;
  nivelNPorId: ReadonlyMap<number, number>;
}

export type EntrenoHallado = { block: CatalogBlockRow; zona: string };

/**
 * La celda (disciplina, zona) a su nivel, probando `zonas` en su orden. `null`
 * = no hay entreno suyo. `excluir` = entrenos que no se quieren (ya puestos).
 */
export function celdaASuNivel(
  index: readonly CatalogBlockRow[],
  cat: CatalogoDeCeldas,
  niveles: Partial<Record<string, number>>,
  disciplina: string,
  zonas: readonly string[],
  excluir: ReadonlySet<number>,
  semilla: number,
): EntrenoHallado | null {
  const discId = cat.disciplinaIdPorCodigo.get(disciplina);
  if (discId == null) return null;
  const n = niveles[disciplina];
  const levelId = n != null ? (cat.nivelIdPorN.get(n) ?? null) : null;
  for (const zona of zonas) {
    const zonaId = cat.zonaIdPorCodigo.get(`${disciplina}|${zona}`);
    if (zonaId == null) continue;
    const base = resolveCatalogWorkout([...index], discId, zonaId, levelId, null, semilla, excluir);
    if (base && !excluir.has(base.workoutId)) return { block: base, zona };
  }
  return null;
}

/**
 * Su sesión LARGA: entre sus entrenos de `zonas` (excluidos los de `excluir`),
 * a su nivel, la escalera más larga. `claveDeRespaldo` da la clave de una fila
 * sin escalera de nivel (el sugeridor usa su familia); por defecto, el propio
 * entreno.
 */
export function largaDeSuBiblioteca(
  index: readonly CatalogBlockRow[],
  cat: CatalogoDeCeldas,
  niveles: Partial<Record<string, number>>,
  disciplina: string,
  zonas: readonly string[],
  excluir: ReadonlySet<number>,
  claveDeRespaldo?: (r: CatalogBlockRow) => string | null,
): EntrenoHallado | null {
  const discId = cat.disciplinaIdPorCodigo.get(disciplina);
  if (discId == null) return null;
  const candidatas = index.filter((r) => r.disciplineId === discId && zonas.includes(r.zoneCode) && !excluir.has(r.workoutId));
  if (candidatas.length === 0) return null;
  const nDe = (r: CatalogBlockRow) => cat.nivelNPorId.get(r.levelId) ?? null;
  const n = niveles[disciplina];
  let delNivel = candidatas;
  if (n != null) {
    const nivelesHay = [...new Set(candidatas.map(nDe).filter((x): x is number => x != null))];
    const debajo = nivelesHay.filter((x) => x <= n).sort((a, b) => b - a);
    const encima = nivelesHay.filter((x) => x > n).sort((a, b) => a - b);
    const elegido = debajo[0] ?? encima[0];
    if (elegido != null) delNivel = candidatas.filter((r) => nDe(r) === elegido);
  }
  const porEscalera = new Map<string, { base: CatalogBlockRow; dur: number; tss: number }>();
  for (const r of delNivel) {
    const k = claveDelNivel(r) ?? claveDeRespaldo?.(r) ?? `w:${r.workoutId}`;
    const dur = r.targetDurationS ?? 0;
    const tss = r.estimatedTss ?? 0;
    const cur = porEscalera.get(k);
    porEscalera.set(k, cur ? { base: cur.base, dur: Math.max(cur.dur, dur), tss: Math.max(cur.tss, tss) } : { base: r, dur, tss });
  }
  const [mejor] = [...porEscalera.entries()].sort((a, b) => b[1].dur - a[1].dur || b[1].tss - a[1].tss || a[0].localeCompare(b[0]));
  return mejor ? { block: mejor[1].base, zona: mejor[1].base.zoneCode } : null;
}

export interface PeldanoDeSuSemana {
  workoutId: number;
  /** Los peldaños de su nivel, en SU orden. */
  escalera: number[];
  claveEscalera: string | null;
  motivo: MotivoDeProyeccion;
  /** Posición (1-based) del peldaño; `null` si no hay escalera. */
  peldano: number | null;
  total: number;
  zona: string;
}

/**
 * El peldaño de ESA semana del bloque, desde el de PARTIDA de su fase en la
 * escalera de `base` (`peldanoDePartida`) y con el criterio único
 * (`proyectarFila` → `siguientePeldano`). `elegido` (de su escalera) manda.
 * `sourceId` es la clave de la fila para `proyectarFila`.
 */
export function peldanoDeSuSemana(
  index: readonly CatalogBlockRow[],
  semana: SemanaDestino,
  base: CatalogBlockRow,
  sourceId: string,
  elegido?: number | null,
): PeldanoDeSuSemana {
  const escalera = escaleraDelNivel(index, base.workoutId);
  // Su respuesta 3 (23-oct-2026): desde dónde empieza lo pone el mesociclo
  // (`peldanoDePartida`, siguiente-peldano.ts), no el primero de la escalera.
  const primero = peldanoDePartida({ escalera, fase: semana.phase }) ?? escalera[0]?.workoutId ?? base.workoutId;
  const proy = proyectarFila({
    sourceId,
    workoutId: primero,
    index,
    semana,
    elegido: elegido != null && escalera.some((r) => r.workoutId === elegido) ? elegido : null,
  });
  const workoutId = proy.workoutIdDestino ?? base.workoutId;
  return {
    workoutId,
    escalera: proy.escalera,
    claveEscalera: escalera[0] ? claveDelNivel(escalera[0]) : null,
    motivo: proy.motivo,
    peldano: proy.peldanoDestino,
    total: proy.totalPeldanos,
    zona: index.find((r) => r.workoutId === workoutId)?.zoneCode ?? base.zoneCode,
  };
}
