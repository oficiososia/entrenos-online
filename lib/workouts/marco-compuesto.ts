/**
 * marco-compuesto.ts — EL MARCO DE UNA SESIÓN DE BIBLIOTECA, compuesto UNA
 * vez: lo que va antes y después de la principal, y lo que cuenta. Puro.
 *
 * ── LA AVERÍA QUE CIERRA (26-oct) ───────────────────────────────────────────
 * Una sesión de biblioteca puesta tenía DOS marcos. Lo copiado y lo publicado
 * llevaban las piezas reales del bloque (el calentamiento de
 * `default_warmup_session_id` escalado y la vuelta de
 * `default_cooldown_session_id`, o los override de la fila); la carga contaba
 * otro, el de la doctrina (`tssDelResto`: calentamiento por banda × nivel y una
 * vuelta fija de 10′), y solo si la sesión se puso con su duración. Y el
 * propio resto de lo copiado se calculaba contra la doctrina y no contra las
 * piezas que de verdad iban en el texto.
 *
 * Ahora hay UNA composición, ésta, y la usan las tres puertas:
 *   · lo copiado y lo publicado: `componerSesionConCliente`
 *     (lib/publish/componer-sesion-core.ts), que lee las piezas de la base;
 *   · la carga del atleta y del grupo: `tssDelMarcoDeLaSesion`
 *     (lib/periodization/carga-del-plan.ts), con las piezas que trae la
 *     lectura única de las asignaciones (`piezas_del_bloque`,
 *     asignaciones-de-semanas-queries.ts) o la de los huecos del grupo.
 *
 * ── QUÉ COMPONE ─────────────────────────────────────────────────────────────
 *   · las piezas del bloque (override > defecto del bloque, la regla de
 *     `resolveWarmupCooldown`), el calentamiento ESCALADO al tamaño de la
 *     principal (`resolveScaledWarmupSegments`, la doctrina de la biblioteca);
 *   · si se puso con su duración, el RESTO hasta lo pedido (`marcoDelPedido`,
 *     relleno.ts) contado contra lo que MIDEN esas piezas;
 *   · el RESPALDO: si al bloque le falta la pieza (origen «none») y la sesión
 *     tiene marco de pedido que CABE en lo pedido, la de la doctrina («15’ progresivo», «10’ Z1»,
 *     `marcoDeLaSesion`, marco.ts —su único sitio—), y se ESCRIBE en lo que se
 *     copia: lo que se cuenta es lo que se hace. «Este bloque es la sesión
 *     entera» (`whole_workout`) no lleva ni pieza ni respaldo.
 *
 * ── QUÉ CUENTA (`tssDeLasPartes`) ───────────────────────────────────────────
 * Cada parte con la MISMA fórmula que la principal (`estimatePlannedTss`,
 * lib/actividades/metrics.ts: Σ duración × IF^e, natación incluida por sus
 * metros): lo que el lector lee de su texto; si no lo lee, su medida suelta
 * (`medidaDeLinea`, las bandas «28’ Z1-Z2»), y si tampoco, lo que la fila de
 * la pieza dice que mide, en `ZONA_DEL_RESTO_POR_DEFECTO`. Una pieza que no
 * se pudo leer de la base (sus series ausentes) no cuenta: su TSS es 0 y el
 * resto se cuenta contra la doctrina, el respaldo.
 */

import { estimatePlannedTss, type PhysiologyThresholds } from "@/lib/actividades/metrics";
import { lineaDeLaVuelta, lineaDelCalentamiento, ZONA_DEL_RESTO_POR_DEFECTO, type Marco } from "@/lib/library/pedido/marco";
import { marcoDelPedido, rellenoDelMarco, type RellenoDeLaSesion } from "@/lib/library/pedido/relleno";
import { resolveScaledWarmupSegments, type OrigenDePieza } from "@/lib/library/warmup-cooldown-resolver";
import { scalingConfigForDiscipline } from "@/lib/library/warmup-doctrine";
import { lineasLimpias } from "@/lib/workouts/marco-editado";
import { medidaDeLinea } from "@/lib/workouts/marco-del-entreno";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";
import type { PieceSegment } from "@/lib/workouts/trainingpeaks-format";

/** Una serie de una pieza (`session_segments`), venga de donde venga la lectura. */
export interface SerieDePieza {
  position: number;
  /** `custom_description`. */
  texto: string | null;
  duracionS: number | null;
  metros: number | null;
  swimRole: string | null;
  /** El `workout` al que apunta, si apunta a uno. */
  entreno: { structure: unknown; description: string | null } | null;
}

export interface EntradaDelMarcoCompuesto {
  disciplina: DisciplineCode;
  /** La zona del bloque (la activación del calentamiento, el resto). */
  zona: string | null;
  /** La principal, en su notación (`workouts.description`). */
  principal: string;
  /** La duración con la que se puso (`planned_duration_s`), o `null`. */
  duracionPedidaS: number | null;
  /** `workout_blocks.target_duration_seconds`. */
  objetivoDelBloqueS: number | null;
  /** Al que se escala el calentamiento: el objetivo del bloque en su unidad (o el de la referencia del hueco). */
  tamanoPrincipal: number | null;
  nivel: number | null;
  origenCalentamiento: OrigenDePieza;
  origenVuelta: OrigenDePieza;
  /** Las series de cada pieza; `null` con origen de pieza = no se leyeron. */
  calentamiento: readonly SerieDePieza[] | null;
  vuelta: readonly SerieDePieza[] | null;
}

/** Una parte del marco, lista para contar. */
export interface ParteDelMarco {
  texto: string;
  /** Lo que mide, si se sabe sin leer el texto (s o m, según la disciplina). */
  cantidad?: number | null;
  /** Sus zonas, si se saben sin leer el texto (el resto, el respaldo): reparto a partes iguales. */
  zonas?: readonly string[] | null;
  /** Su árbol de pasos, si la serie apunta a un entreno. */
  estructura?: unknown;
}

export interface MarcoCompuesto {
  /** Las series SERVIDAS de cada pieza (el calentamiento escalado), o `null` sin pieza. */
  calentamiento: PieceSegment[] | null;
  vuelta: PieceSegment[] | null;
  /** La pieza de la doctrina donde al bloque le falta la suya (`null` = no hace falta). */
  respaldoAntes: string | null;
  respaldoDespues: string | null;
  /** El resto hasta lo pedido (dentro de `antes` y `despues`), o `null`. */
  relleno: RellenoDeLaSesion | null;
  /** Todo lo de antes de la principal, en orden: resto, y pieza o respaldo. */
  antes: ParteDelMarco[];
  /** Todo lo de después: resto, y pieza o respaldo. */
  despues: ParteDelMarco[];
}

/** El calentamiento de la doctrina, en su zona («progresivo»: Z1 → Z2, a partes iguales). */
const ZONAS_DEL_PROGRESIVO = ["Z1", "Z2"] as const;

/** Las zonas de una banda («Z1-Z2» → Z1, Z2). */
function zonasDeLaBanda(banda: string): string[] {
  const m = /^Z(\d)\s*-\s*Z(\d)$/i.exec(banda.trim());
  if (!m) return [banda.trim().toUpperCase()];
  const out: string[] = [];
  for (let z = Number(m[1]); z <= Number(m[2]); z++) out.push(`Z${z}`);
  return out;
}

/** Filas de una pieza → las servidas, con su texto (el escalado lo reescribe) y su medida. */
function seriesServidas(
  series: readonly SerieDePieza[],
  servidas: ReadonlyArray<{ index: number; text: string; amount: number }> | undefined,
  unidad: "s" | "m",
): Array<{ seg: PieceSegment; parte: ParteDelMarco }> {
  const ordenadas = series.slice().sort((a, b) => a.position - b.position);
  const porIndice = servidas != null ? new Map(servidas.map((s) => [s.index, s])) : null;
  const out: Array<{ seg: PieceSegment; parte: ParteDelMarco }> = [];
  ordenadas.forEach((fila, idx) => {
    const w = fila.entreno;
    // Una serie que apunta a un `workout` queda fuera del ajuste: el resolutor
    // no reescribe árboles de pasos, solo notación de texto.
    const servida = w == null ? porIndice?.get(idx) : undefined;
    if (porIndice != null && w == null && !servida) return;
    const texto = servida?.text ?? w?.description ?? fila.texto ?? null;
    out.push({
      seg: { structure: w?.structure, text: texto },
      parte: {
        texto: texto ?? "",
        cantidad: servida?.amount ?? (unidad === "m" ? fila.metros : fila.duracionS),
        estructura: w?.structure,
      },
    });
  });
  return out;
}

/** Lo que miden unas partes en la unidad, o `null` si alguna no se sabe. */
function medidaDeLasPartes(partes: readonly ParteDelMarco[], disciplina: DisciplineCode): number | null {
  let total = 0;
  for (const p of partes) {
    const leida = p.texto.trim() ? medidaDeLinea(p.texto, disciplina)?.cantidad : undefined;
    const c = leida ?? p.cantidad;
    if (c == null || !(c > 0)) return null;
    total += c;
  }
  return total;
}

/**
 * El calentamiento escalado: las mismas entradas que la ficha del bloque, o
 * `null` (fuera de alcance: una serie apunta a un árbol de pasos, o alguna no
 * declara su tamaño, y entonces se sirve intacta).
 */
function escalado(e: EntradaDelMarcoCompuesto, unidad: "s" | "m") {
  const series = (e.calentamiento ?? []).slice().sort((a, b) => a.position - b.position);
  if (series.length === 0 || e.tamanoPrincipal == null || !(e.tamanoPrincipal > 0)) return null;
  const entradas: Array<{ text: string; amount: number; swimRole: string | null }> = [];
  for (const f of series) {
    if (f.entreno != null) return null;
    const amount = unidad === "m" ? f.metros : f.duracionS;
    if (amount == null || !(amount > 0)) return null;
    entradas.push({ text: f.texto ?? "", amount, swimRole: f.swimRole ?? null });
  }
  const { config, measure } = scalingConfigForDiscipline(e.disciplina);
  const r = resolveScaledWarmupSegments({
    segments: entradas,
    mainAmount: e.tamanoPrincipal,
    // La ZONA del principal decide la activación (Z1 no lleva, Z2+ sí).
    mainZone: e.zona,
    measure,
    config,
    discipline: e.disciplina,
  });
  return r.wasScaled ? r.segments : null;
}

const tienePieza = (o: OrigenDePieza) => o === "override" || o === "block_default";

/** Compone el marco de una sesión de biblioteca sin marco aceptado. */
export function componerElMarco(e: EntradaDelMarcoCompuesto): MarcoCompuesto {
  const unidad: "s" | "m" = e.disciplina === "natacion" ? "m" : "s";

  const cal = tienePieza(e.origenCalentamiento) && e.calentamiento
    ? seriesServidas(e.calentamiento, escalado(e, unidad) ?? undefined, unidad)
    : null;
  const vuelta = tienePieza(e.origenVuelta) && e.vuelta ? seriesServidas(e.vuelta, undefined, unidad) : null;

  // Lo que miden de verdad (0 si el bloque es la sesión entera; `null` = sin
  // pieza o sin medida: la doctrina, en `marcoDeLaSesion`).
  const medida = (origen: OrigenDePieza, piezas: typeof cal) =>
    origen === "whole_workout" ? 0 : piezas ? medidaDeLasPartes(piezas.map((p) => p.parte), e.disciplina) : null;

  const marco: Marco | null = marcoDelPedido({
    disciplina: e.disciplina,
    zona: e.zona,
    nivel: e.nivel,
    principal: e.principal,
    duracionS: e.duracionPedidaS,
    objetivoDelBloqueS: e.objetivoDelBloqueS,
    calentamientoMedido: medida(e.origenCalentamiento, cal),
    vueltaMedida: medida(e.origenVuelta, vuelta),
  });
  const relleno = rellenoDelMarco(marco);

  // El respaldo: solo donde el bloque NO tiene pieza («none») y el marco CABE
  // en lo pedido (`Marco.cabe`): si la principal ya llena la duración, no se
  // le cuelga un calentamiento que la pase.
  const conRespaldo = marco != null && marco.cabe;
  const respaldoAntes = conRespaldo && e.origenCalentamiento === "none" ? lineaDelCalentamiento(marco) : null;
  const respaldoDespues = conRespaldo && e.origenVuelta === "none" ? lineaDeLaVuelta(marco) : null;

  const zonasDelResto = zonasDeLaBanda(marco?.zonaDelResto ?? ZONA_DEL_RESTO_POR_DEFECTO);
  const antes: ParteDelMarco[] = [];
  const despues: ParteDelMarco[] = [];
  if (relleno?.antes && marco) antes.push({ texto: relleno.antes, cantidad: marco.restoAntes, zonas: zonasDelResto });
  if (respaldoAntes && marco) antes.push({ texto: respaldoAntes, cantidad: marco.calentamiento, zonas: ZONAS_DEL_PROGRESIVO });
  for (const p of cal ?? []) antes.push(p.parte);
  if (relleno?.despues && marco) despues.push({ texto: relleno.despues, cantidad: marco.restoDespues, zonas: zonasDelResto });
  if (respaldoDespues && marco) despues.push({ texto: respaldoDespues, cantidad: marco.vuelta, zonas: ["Z1"] });
  for (const p of vuelta ?? []) despues.push(p.parte);

  return {
    calentamiento: cal ? cal.map((p) => p.seg) : null,
    vuelta: vuelta ? vuelta.map((p) => p.seg) : null,
    respaldoAntes,
    respaldoDespues,
    relleno,
    antes,
    despues,
  };
}

/* -------------------------------------------------------------------------- */
/* Lo que cuenta                                                               */
/* -------------------------------------------------------------------------- */

/** La fórmula relativa (IF^e) no lee los umbrales: `estimatePlannedTss` los pide por contrato. */
const SIN_UMBRALES: PhysiologyThresholds = {
  ftpWatts: null,
  thresholdHr: null,
  maxHr: null,
  thresholdPaceSPerKm: null,
  cssSwimSPer100m: null,
};

/** Una cantidad repartida a partes iguales entre zonas, como pasos. */
function pasosDeZonas(cantidad: number, zonas: readonly string[], unidad: "s" | "m"): Step[] {
  const zs = zonas.length > 0 ? zonas : zonasDeLaBanda(ZONA_DEL_RESTO_POR_DEFECTO);
  return zs.map((z) => ({
    type: "interval",
    target: { zone: z },
    ...(unidad === "m" ? { distance_m: cantidad / zs.length } : { duration_s: cantidad / zs.length }),
  })) as Step[];
}

/** El TSS de UNA parte (ver la cabecera), o 0 si no hay nada que medir. */
function tssDeLaParte(p: ParteDelMarco, disciplina: DisciplineCode): number {
  const unidad: "s" | "m" = disciplina === "natacion" ? "m" : "s";
  const tss = (structure: WorkoutStructure) => estimatePlannedTss(structure, disciplina, SIN_UMBRALES) ?? 0;
  if (p.zonas && p.cantidad != null && p.cantidad > 0) return tss({ version: 1, steps: pasosDeZonas(p.cantidad, p.zonas, unidad) });
  if (isValidStructure(p.estructura)) {
    const t = tss(p.estructura);
    if (t > 0) return t;
  }
  if (p.texto.trim()) {
    const leida = parseWorkoutDescription(p.texto, disciplina).structure;
    if (leida?.steps?.length) {
      const t = tss(leida);
      if (t > 0) return t;
    }
    const m = medidaDeLinea(p.texto, disciplina);
    if (m) return tss({ version: 1, steps: pasosDeZonas(m.cantidad, m.zonas, unidad) });
  }
  if (p.cantidad != null && p.cantidad > 0) return tss({ version: 1, steps: pasosDeZonas(p.cantidad, [], unidad) });
  return 0;
}

/** El TSS de unas partes del marco: la suma de las de cada una (la fórmula es aditiva). */
export function tssDeLasPartes(partes: readonly ParteDelMarco[], disciplina: DisciplineCode): number {
  let total = 0;
  for (const p of partes) total += tssDeLaParte(p, disciplina);
  return total;
}

/** Unas líneas sueltas (las de un marco aceptado) como partes. */
export function partesDeLasLineas(lineas: readonly string[]): ParteDelMarco[] {
  return lineasLimpias(lineas).map((texto) => ({ texto }));
}
