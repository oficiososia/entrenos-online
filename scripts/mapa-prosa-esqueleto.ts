/**
 * MAPA prosa vs esqueleto. SOLO LECTURA — no escribe nada en BD.
 *
 * Copia EXTENDIDA de scripts/mapa-parser-catalogo.ts (que se deja intacto a
 * propósito: se está tocando en paralelo). Misma forma de leer (bloques en
 * una consulta, workouts paginado de 250 con reintentos), pero responde otra
 * pregunta:
 *
 *   De los entrenos que HOY no dan `parsed`, ¿cuántos se arreglan quitando la
 *   PROSA no ejecutable con reglas MECÁNICAS y dejando el ESQUELETO medible?
 *   Ya está verificado a mano que 4 patrones sueltos funcionan (ver
 *   lib/workouts/parser-prosa-probe.test.ts, la "sonda" que dejó el otro
 *   trabajo en marcha) — este script lo comprueba para TODOS.
 *
 * Parte 2 (mismo fichero de salida): audita `workout_blocks.progression_semantics`
 * — cobertura y coherencia contra `hardness_span` / `progression_mechanic`.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/mapa-prosa-esqueleto.ts
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

import {
  normalizeNotation,
  parseWorkoutDescription,
  type DisciplineCode,
} from "@/lib/workouts/parser";
import { measureHardness } from "@/lib/workouts/hardness";
import {
  parseProgressionSemantics,
  type ProgressionSemantics,
} from "@/lib/periodization/progression-semantics";

const OUT_DIR = join(process.cwd(), "docs", "ui-review");
const OUT_FILE = join(OUT_DIR, "07-prosa-vs-esqueleto.md");

/* ============================================================================
 * PARTE 1 — Reglas mecánicas de limpieza de prosa (encargo §1)
 * ========================================================================== */

type ReglaId = "parenFinal" | "comaFinal" | "puntoYComa" | "slashPalabra" | "prosaSuelta";

/** Orden de aplicación del COMBO. Importa: parenFinal antes que comaFinal
 * (una prosa "..., algo (95%RZ6)" se pela de fuera hacia dentro); slashPalabra
 * antes que prosaSuelta (si no, "remadas/técnica/nado" deja barras colgando
 * al quitar solo las palabras — ver la nota de `quitarSlashPalabra`). */
const REGLAS_ORDEN: readonly ReglaId[] = [
  "parenFinal",
  "comaFinal",
  "puntoYComa",
  "slashPalabra",
  "prosaSuelta",
];

const REGLA_LABEL: Record<ReglaId, string> = {
  parenFinal: "quitar (...) final sin medida",
  comaFinal: "quitar tras última coma sin dígitos",
  puntoYComa: "';' → ' + '",
  slashPalabra: "quitar /palabra no numérica",
  prosaSuelta: "quitar palabras de prosa conocidas",
};

/**
 * dígito + UNIDAD EXPLÍCITA (m/km/'/"). Bare numbers ("400" a secas) NO
 * cuentan como medida aquí — es literalmente lo que pide el encargo ("dígito +
 * unidad") y es una LIMITACIÓN CONOCIDA: un `(2x400)` de natación sin unidad
 * explícita se trataría como prosa y se perdería. Se busca activamente esta
 * fuga en los resultados (sección de peligro del informe).
 */
const HAS_MEASURE_RE = /\d+(?:[.,]\d+)?\s*(?:kms?|km|metros?|m\b|'|"|′|″)/i;

function quitarParenFinal(t: string): string {
  const m = t.match(/\s*\(([^()]*)\)\s*\.?\s*$/);
  if (!m) return t;
  if (HAS_MEASURE_RE.test(m[1]!)) return t; // el paréntesis SÍ lleva una medida: no se toca
  return t.slice(0, m.index).trim();
}

function quitarComaFinal(t: string): string {
  const idx = t.lastIndexOf(",");
  if (idx === -1) return t;
  const cola = t.slice(idx + 1);
  if (/\d/.test(cola)) return t; // la cola lleva un dígito: podría ser dato, no prosa pura
  return t.slice(0, idx).trim();
}

function puntoYComaAMas(t: string): string {
  return t.replace(/;/g, " + ");
}

/** "/bajada" → fuera. Guardia: solo cuando lo que sigue a "/" es UNA PALABRA
 * (letras), nunca dígitos — así no toca "50/30"" (descanso de natación). */
function quitarSlashPalabra(t: string): string {
  return t.replace(/\/\s*[a-zA-Zá-úÁ-ÚñÑ]+\b/g, "");
}

const PROSA_PALABRAS = [
  "suaves?",
  "progresivos?",
  "en\\s+llano",
  "subiendo\\s+puerto",
  "de\\s+pie",
  "sentad[oa]s?",
  "remadas?",
  "t[ée]cnicas?",
  "nado",
  "sensaci[oó]n(?:es)?",
  "all\\s+out",
  "la\\s+bajada",
];
const PROSA_RE = new RegExp(PROSA_PALABRAS.map((w) => `\\b${w}\\b`).join("|"), "gi");

function quitarProsaSuelta(t: string): string {
  return t.replace(PROSA_RE, " ");
}

const REGLA_FN: Record<ReglaId, (t: string) => string> = {
  parenFinal: quitarParenFinal,
  comaFinal: quitarComaFinal,
  puntoYComa: puntoYComaAMas,
  slashPalabra: quitarSlashPalabra,
  prosaSuelta: quitarProsaSuelta,
};

function limpiarPuntuacion(t: string): string {
  return t
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;+)])/g, "$1")
    .replace(/\+\s*\+/g, "+")
    .replace(/^[\s+,;.]+/, "")
    .replace(/[\s+,;.]+$/, "")
    .trim();
}

/** Aplica una lista de reglas EN ORDEN sobre texto ya normalizado (comillas
 * tipográficas → rectas, vía `normalizeNotation`) y limpia la puntuación que
 * quede colgando al final. */
function aplicarReglas(textoNormalizado: string, reglas: readonly ReglaId[]): string {
  let t = textoNormalizado;
  for (const r of reglas) t = REGLA_FN[r](t);
  return limpiarPuntuacion(t);
}

/* ============================================================================
 * Parseo + medida. Usa measureHardness con cellZone — el MISMO camino que la
 * persistencia real (lib/workouts/hardness-metrics.ts), así que `medida` es
 * directamente comparable a `workouts.zone_amount` guardado.
 * ========================================================================== */

interface Intento {
  status: "parsed" | "partial" | "unparsed";
  medida: number | null;
  unit: "s" | "m" | null;
}

function intentar(texto: string, disc: DisciplineCode, cellZone: string): Intento {
  const r = parseWorkoutDescription(texto, disc);
  const h = r.structure ? measureHardness(r.structure, { cellZone }) : null;
  return {
    status: r.status,
    medida: h?.measurable ? h.zoneSeconds : null,
    unit: h?.measurable ? h.unit : null,
  };
}

/** Patrón de un texto: los números a N, para agrupar formas de notación. */
function patron(texto: string): string {
  return texto.replace(/\d+([.,]\d+)?/g, "N").replace(/\s+/g, " ").trim();
}

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

/* ============================================================================
 * Umbrales de clasificación (documentados aquí para que el informe los cite
 * literalmente — son juicio, no verdad revelada).
 * ========================================================================== */

const TOL_REL = 0.15; // 15% de margen al comparar contra zone_amount guardado
const TOL_ABS = 5; // o 5 unidades (m/s) absolutas, lo que sea mayor
const REF_MIN_FIABLE = 5; // un zone_amount guardado <=5 es del tamaño del propio bug: no sirve de referencia
const PELIGRO_RATIO = 0.7; // por DEBAJO del 70% de la referencia (solo esa dirección, ver nota)
const MEJORA_PLACEHOLDER_MAX = 2; // medida original <= esto = "era placeholder"
const MEJORA_MIN_ABS = 30; // medida del esqueleto >= esto = "ya mide algo real"

function dentroDeTolerancia(m: number, ref: number): boolean {
  return Math.abs(m - ref) <= Math.max(ref * TOL_REL, TOL_ABS);
}

/**
 * ¿Es peligrosa esta medida? DIRECCIÓN ÚNICA a propósito (igual que la "mina"
 * del script original): para un entreno que hoy es partial/unparsed, que el
 * esqueleto mida MÁS que el zone_amount guardado es el objetivo mismo de esta
 * tarea (rescatar volumen que el placeholder de 1 se estaba comiendo) — no es
 * peligro, es la mejora. Peligro real es que mida MENOS que lo que YA estaba
 * guardado: la regla mecánica se comió algo que antes se contaba.
 *
 * EXCEPCIÓN: si el status GUARDADO en BD es 'manual' (estructura hecha a mano,
 * el texto es ilustrativo), el zone_amount es la referencia de MÁXIMA
 * confianza y cualquier desvío — en cualquier dirección — es sospechoso.
 */
function esPeligroso(m1: number | null, ref: number | null, statusDB: string | null): boolean {
  if (m1 == null || ref == null) return false;
  if (statusDB === "manual") return !dentroDeTolerancia(m1, ref);
  if (ref <= REF_MIN_FIABLE) return false;
  return m1 < ref * PELIGRO_RATIO;
}

/* ============================================================================
 * main
 * ========================================================================== */

async function main() {
  const t0 = Date.now();
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  /* Bloques: una sola consulta (502 filas, no dispara el statement timeout),
     igual que el script original. Se añaden las columnas de Parte 2. */
  const { data: bloquesRaw, error: errBloques } = await supabase
    .from("workout_blocks")
    .select(
      "id, name, hardness_span, progression_mechanic, progression_semantics, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    );
  if (errBloques) throw new Error(errBloques.message);

  interface BloqueCrudo {
    id: number;
    name: string | null;
    hardness_span: number | string | null;
    progression_mechanic: string | null;
    progression_semantics: unknown;
    disciplines?: { code?: string } | null;
    zones?: { code?: string } | null;
    objectives?: { code?: string } | null;
    athlete_levels?: { n?: number } | null;
  }

  interface BloqueInfo {
    id: number;
    name: string | null;
    disciplina: string;
    zona: string;
    objetivo: string;
    nivel: number;
    hardnessSpan: number | null;
    mechanic: string | null;
    semantics: ProgressionSemantics | null;
    espina: number; // workouts con variation_index no nulo
  }

  const bloques = new Map<number, BloqueInfo>();
  for (const b of (bloquesRaw ?? []) as unknown as BloqueCrudo[]) {
    bloques.set(b.id, {
      id: b.id,
      name: b.name,
      disciplina: b.disciplines?.code ?? "?",
      zona: b.zones?.code ?? "?",
      objetivo: b.objectives?.code ?? "?",
      nivel: b.athlete_levels?.n ?? 0,
      hardnessSpan: b.hardness_span == null ? null : Number(b.hardness_span),
      mechanic: b.progression_mechanic,
      semantics: parseProgressionSemantics(b.progression_semantics),
      espina: 0,
    });
  }
  console.log(`Bloques leídos: ${bloques.size}`);

  const DISC_VALIDAS = new Set(["natacion", "ciclismo", "carrera"]);

  interface Fila {
    id: number;
    blockId: number;
    descripcionOriginal: string;
    statusDB: string | null;
    zoneAmountDB: number | null;
    disciplina: DisciplineCode | null;
    zona: string;
    objetivo: string;
    nivel: number;
  }

  const filas: Fila[] = [];
  const PAGE = 250;
  for (let desde = 0; ; desde += PAGE) {
    let data: Array<Record<string, unknown>> | null = null;
    for (let intento = 1; intento <= 4; intento++) {
      const res = await supabase
        .from("workouts")
        .select("id, block_id, description, structure_status, measure_unit, zone_amount, variation_index")
        .order("id")
        .range(desde, desde + PAGE - 1);
      if (!res.error) {
        data = res.data as unknown as Array<Record<string, unknown>>;
        break;
      }
      if (intento === 4) throw new Error(res.error.message);
      console.log(`  reintento ${intento} en offset ${desde}: ${res.error.message}`);
      await new Promise((r) => setTimeout(r, 1500 * intento));
    }
    if (!data || data.length === 0) break;
    for (const r of data as unknown as Array<{
      id: number;
      block_id: number;
      description: string | null;
      structure_status: string | null;
      measure_unit: string | null;
      zone_amount: number | string | null;
      variation_index: number | null;
    }>) {
      const b = bloques.get(r.block_id);
      if (r.variation_index != null && b) b.espina += 1;
      filas.push({
        id: r.id,
        blockId: r.block_id,
        descripcionOriginal: normalizeNotation((r.description ?? "").trim()),
        statusDB: r.structure_status,
        zoneAmountDB: r.zone_amount == null ? null : Number(r.zone_amount),
        disciplina: b && DISC_VALIDAS.has(b.disciplina) ? (b.disciplina as DisciplineCode) : null,
        zona: b?.zona ?? "?",
        objetivo: b?.objetivo ?? "?",
        nivel: b?.nivel ?? 0,
      });
    }
    if (data.length < PAGE) break;
  }
  console.log(`Entrenos leídos: ${filas.length} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

  /* ==========================================================================
   * PARTE 1 — prosa vs esqueleto
   * ======================================================================== */

  interface Resultado {
    fila: Fila;
    status0: Intento["status"];
    medida0: number | null;
    comboTexto: string;
    combo: Intento;
    porRegla: Record<ReglaId, Intento>;
    comboSinRegla: Record<ReglaId, Intento>;
    categoria: "RESCATADO_VALIDADO" | "RESCATADO_SIN_REF" | "RESCATADO_PELIGRO" | "MEJORA_PARCIAL" | "SIGUE_ROTO";
    peligro: boolean;
  }

  let vacios = 0;
  let yaParseados = 0;
  const sinDisciplinaValida: Fila[] = [];
  const resultados: Resultado[] = [];

  for (const f of filas) {
    if (!f.descripcionOriginal) {
      vacios++;
      continue;
    }
    if (!f.disciplina) {
      sinDisciplinaValida.push(f);
      continue;
    }

    const original = intentar(f.descripcionOriginal, f.disciplina, f.zona);
    if (original.status === "parsed") {
      yaParseados++;
      continue;
    }

    // --- objetivo: entreno que HOY no da parsed ---
    const comboTexto = aplicarReglas(f.descripcionOriginal, REGLAS_ORDEN);
    const combo = intentar(comboTexto, f.disciplina, f.zona);

    const porRegla = {} as Record<ReglaId, Intento>;
    for (const r of REGLAS_ORDEN) {
      porRegla[r] = intentar(aplicarReglas(f.descripcionOriginal, [r]), f.disciplina, f.zona);
    }

    const comboSinRegla = {} as Record<ReglaId, Intento>;
    for (const r of REGLAS_ORDEN) {
      const resto = REGLAS_ORDEN.filter((x) => x !== r);
      comboSinRegla[r] = intentar(aplicarReglas(f.descripcionOriginal, resto), f.disciplina, f.zona);
    }

    const ref = f.zoneAmountDB;
    const refFiable = ref != null && (f.statusDB === "manual" || ref > REF_MIN_FIABLE);
    const m1 = combo.medida;
    const peligro = esPeligroso(m1, ref, f.statusDB);

    let categoria: Resultado["categoria"];
    if (combo.status === "parsed") {
      categoria = peligro ? "RESCATADO_PELIGRO" : refFiable ? "RESCATADO_VALIDADO" : "RESCATADO_SIN_REF";
    } else if (original.status === "unparsed" && combo.status === "partial") {
      categoria = "MEJORA_PARCIAL";
    } else if (
      !peligro &&
      refFiable &&
      m1 != null &&
      (dentroDeTolerancia(m1, ref!) ||
        m1 >= ref! ||
        Math.abs(m1 - ref!) < Math.abs((original.medida ?? 0) - ref!) * 0.9)
    ) {
      categoria = "MEJORA_PARCIAL";
    } else if (!refFiable && (original.medida ?? 0) <= MEJORA_PLACEHOLDER_MAX && (m1 ?? 0) >= MEJORA_MIN_ABS) {
      categoria = "MEJORA_PARCIAL";
    } else {
      categoria = "SIGUE_ROTO";
    }

    resultados.push({
      fila: f,
      status0: original.status,
      medida0: original.medida,
      comboTexto,
      combo,
      porRegla,
      comboSinRegla,
      categoria,
      peligro,
    });
  }

  console.log(`Objetivo (no parsed hoy): ${resultados.length}`);
  console.log(`Ya parseados (fuera de alcance): ${yaParseados}`);

  // --- desglose por structure_status guardado en BD (dimensión importante:
  // 'manual' no está "roto", solo el texto no coincide con la estructura) ---
  const porStatusDB = new Map<string, number>();
  for (const r of resultados) porStatusDB.set(r.fila.statusDB ?? "null", (porStatusDB.get(r.fila.statusDB ?? "null") ?? 0) + 1);

  // --- por regla, sola: cuántos llegan a 'parsed' ---
  const soloRescata = new Map<ReglaId, number>();
  const soloValidado = new Map<ReglaId, number>();
  for (const r of REGLAS_ORDEN) {
    let n = 0;
    let nValidado = 0;
    for (const res of resultados) {
      const it = res.porRegla[r];
      if (it.status === "parsed") {
        n++;
        const ref = res.fila.zoneAmountDB;
        const refFiable = ref != null && (res.fila.statusDB === "manual" || ref > REF_MIN_FIABLE);
        if (refFiable && it.medida != null && (dentroDeTolerancia(it.medida, ref!) || it.medida >= ref!)) nValidado++;
      }
    }
    soloRescata.set(r, n);
    soloValidado.set(r, nValidado);
  }

  // --- aporte marginal dentro del combo (leave-one-out) ---
  const comboRescatados = resultados.filter((r) => r.combo.status === "parsed").length;
  const marginalPorRegla = new Map<ReglaId, number>();
  for (const r of REGLAS_ORDEN) {
    const sinElla = resultados.filter((res) => res.comboSinRegla[r].status === "parsed").length;
    marginalPorRegla.set(r, comboRescatados - sinElla);
  }

  // --- categorías ---
  const porCategoria = new Map<string, number>();
  for (const r of resultados) porCategoria.set(r.categoria, (porCategoria.get(r.categoria) ?? 0) + 1);

  // --- cruce categoría × structure_status guardado ---
  const cruceCategoriaStatus = new Map<string, number>();
  for (const r of resultados) {
    const k = `${r.categoria} · ${r.fila.statusDB ?? "null"}`;
    cruceCategoriaStatus.set(k, (cruceCategoriaStatus.get(k) ?? 0) + 1);
  }

  // --- SIGUE_ROTO agrupado por patrón ---
  const rotosPorPatron = new Map<string, { n: number; disc: string; ejemplo: string }>();
  for (const r of resultados) {
    if (r.categoria !== "SIGUE_ROTO") continue;
    const k = `${r.fila.disciplina} · ${patron(r.fila.descripcionOriginal)}`;
    const prev = rotosPorPatron.get(k);
    if (prev) prev.n += 1;
    else rotosPorPatron.set(k, { n: 1, disc: r.fila.disciplina!, ejemplo: r.fila.descripcionOriginal });
  }
  const topRotos = [...rotosPorPatron.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40);

  // --- peligro: detalle, separando causa ---
  // IMPORTANTE: `peligro` compara el COMBO contra `zone_amount` guardado, pero
  // ese guardado puede llevar YA desincronizado del texto actual (descripción
  // editada después del último parseo, o el parser cambió) — nada que ver con
  // las 5 reglas. Solo es "mi regla lo empeora" si el combo mide MENOS que lo
  // que el reparseo de HOY del texto ORIGINAL (sin tocar nada) ya medía.
  const peligrosos = resultados.filter((r) => r.peligro);
  const peligroPropio = (r: Resultado): boolean =>
    r.medida0 != null && r.combo.medida != null && r.combo.medida < r.medida0 * 0.95;
  const peligrososPropios = peligrosos.filter(peligroPropio);
  const peligrososPreexistentes = peligrosos.filter((r) => !peligroPropio(r));

  /* ==========================================================================
   * PARTE 2 — capa semántica
   * ======================================================================== */

  const todosLosBloques = [...bloques.values()];
  const conSemantica = todosLosBloques.filter((b) => b.semantics != null);
  const sinSemantica = todosLosBloques.filter((b) => b.semantics == null);
  const sinSemanticaGapReal = sinSemantica.filter((b) => b.espina >= 8);
  const sinSemanticaFueraAlcance = sinSemantica.filter((b) => b.espina > 0 && b.espina < 8);
  const sinSemanticaSinContenido = sinSemantica.filter((b) => b.espina === 0);

  const gapPorDisciplina = new Map<string, number>();
  for (const b of sinSemanticaGapReal) gapPorDisciplina.set(b.disciplina, (gapPorDisciplina.get(b.disciplina) ?? 0) + 1);

  const reparto = new Map<string, number>();
  for (const b of conSemantica) {
    const k = `${b.semantics!.direccion} · ${b.semantics!.volumenZona}`;
    reparto.set(k, (reparto.get(k) ?? 0) + 1);
  }
  const repartoPorDisciplina = new Map<string, number>();
  for (const b of conSemantica) {
    const k = `${b.disciplina} · ${b.semantics!.direccion} · ${b.semantics!.volumenZona}`;
    repartoPorDisciplina.set(k, (repartoPorDisciplina.get(k) ?? 0) + 1);
  }

  const confianzaDist = new Map<string, number>();
  for (const b of conSemantica) confianzaDist.set(b.semantics!.confianza, (confianzaDist.get(b.semantics!.confianza) ?? 0) + 1);

  const flagsFrecuencia = new Map<string, number>();
  for (const b of conSemantica) for (const flag of b.semantics!.flags) flagsFrecuencia.set(flag, (flagsFrecuencia.get(flag) ?? 0) + 1);

  interface Contradiccion {
    bloque: BloqueInfo;
    tipo: string;
    detalle: string;
  }
  const contradicciones: Contradiccion[] = [];
  for (const b of conSemantica) {
    const s = b.semantics!;
    if (s.direccion === "hacia_continuo" && b.hardnessSpan != null && b.hardnessSpan <= 0.02) {
      contradicciones.push({
        bloque: b,
        tipo: "span_plano_en_continuo",
        detalle: `direccion=hacia_continuo pero hardness_span=${b.hardnessSpan.toFixed(3)} (≈0 o negativo)`,
      });
    }
    if (s.direccion === "rotacion" && (b.mechanic === "densidad" || b.mechanic === "consolidacion")) {
      const yaFlagged = s.flags.includes("mecanica_contradice");
      contradicciones.push({
        bloque: b,
        tipo: yaFlagged ? "mecanica_contradice_ya_flagged" : "mecanica_contradice_SIN_FLAG",
        detalle: `direccion=rotacion pero progression_mechanic=${b.mechanic}${yaFlagged ? " (ya flagged)" : " — SIN flag"}`,
      });
    }
    if (s.volumenZona === "creciente" && s.linealidad?.volumen != null && Math.abs(s.linealidad.volumen) < 0.5) {
      contradicciones.push({
        bloque: b,
        tipo: "creciente_sin_senal_volumen",
        detalle: `volumen_zona=creciente pero linealidad.volumen=${s.linealidad.volumen.toFixed(3)} (<0.5)`,
      });
    }
  }
  const contradiccionesNuevas = contradicciones.filter((c) => c.tipo === "mecanica_contradice_SIN_FLAG" || c.tipo === "span_plano_en_continuo" || c.tipo === "creciente_sin_senal_volumen");

  const conAlertaAlguna = conSemantica.filter(
    (b) => b.semantics!.confianza !== "alta" || b.semantics!.flags.length > 0,
  ).length;

  /* ==========================================================================
   * Informe
   * ======================================================================== */

  const L: string[] = [];
  const push = (s = "") => L.push(s);

  push("# Mapa prosa vs esqueleto + auditoría de la capa semántica");
  push("");
  push(`Generado ${new Date().toISOString()}. SOLO LECTURA.`);
  push("");
  push("## Parte 1 — Prosa vs esqueleto");
  push("");
  push(`Entrenos leídos: **${filas.length}** · vacíos: ${vacios} · sin bloque/disciplina válida: ${sinDisciplinaValida.length}`);
  push(`Ya dan \`parsed\` hoy (fuera de alcance de esta tarea): **${yaParseados}**`);
  push(`**Objetivo — no dan \`parsed\` hoy: ${resultados.length}**`);
  push("");
  push("Desglose del objetivo por `structure_status` guardado en BD (importa: `manual` no está roto — el texto no tiene por qué coincidir con la estructura hecha a mano):");
  push("");
  for (const [k, v] of [...porStatusDB.entries()].sort((a, b) => b[1] - a[1])) push(`- ${k}: ${v}`);
  push("");
  push("### Metodología de comparación contra `zone_amount`");
  push("");
  push(
    `Tolerancia: ±${(TOL_REL * 100).toFixed(0)}% o ±${TOL_ABS} unidades (lo mayor). Una referencia guardada ≤${REF_MIN_FIABLE} no se usa (es del tamaño del propio bug del placeholder). **Peligro es de una sola dirección** para filas partial/unparsed: que el esqueleto mida MÁS que lo guardado es el objetivo de esta tarea, no un problema; que mida MENOS de ${(PELIGRO_RATIO * 100).toFixed(0)}% de lo guardado sí lo es. Para filas \`manual\` (referencia de máxima confianza) cualquier desvío cuenta, en cualquier dirección.`,
  );
  push("");
  push("### Cuánto rescata cada regla SOLA (aplicada en aislamiento sobre el texto original)");
  push("");
  push("| regla | rescata (→ parsed) | de esos, medida validada contra zone_amount |");
  push("|---|---:|---:|");
  for (const r of REGLAS_ORDEN) push(`| ${REGLA_LABEL[r]} | ${soloRescata.get(r)} | ${soloValidado.get(r)} |`);
  push("");
  push("### Aporte marginal dentro del COMBO (todas juntas menos esta = cuánto se pierde al quitarla)");
  push("");
  push(`Combo (las 5 juntas) rescata: **${comboRescatados}** de ${resultados.length}.`);
  push("");
  push("| regla | rescatados exclusivos suyos dentro del combo |");
  push("|---|---:|");
  for (const r of REGLAS_ORDEN) push(`| ${REGLA_LABEL[r]} | ${marginalPorRegla.get(r)} |`);
  push("");
  push("### Clasificación final (combo de las 5 reglas)");
  push("");
  push("| categoría | n |");
  push("|---|---:|");
  for (const [k, v] of [...porCategoria.entries()].sort((a, b) => b[1] - a[1])) push(`| ${k} | ${v} |`);
  push("");
  push("Cruce categoría × `structure_status` guardado:");
  push("");
  push("| categoría · status BD | n |");
  push("|---|---:|");
  for (const [k, v] of [...cruceCategoriaStatus.entries()].sort((a, b) => b[1] - a[1])) push(`| ${k} | ${v} |`);
  push("");
  push("### SIGUE ROTO — agrupado por patrón (números → N), top 40");
  push("");
  push("Esto es el trabajo que queda: lo que ni el esqueleto de las 5 reglas consigue medir.");
  push("");
  push("| n | disciplina | patrón | ejemplo |");
  push("|---:|---|---|---|");
  for (const [k, v] of topRotos) {
    const pat = k.slice(v.disc.length + 3);
    push(`| ${v.n} | ${v.disc} | \`${trunc(pat, 80)}\` | \`${trunc(v.ejemplo, 70)}\` |`);
  }
  push("");
  push(`### PELIGRO — el esqueleto mide menos que la referencia guardada (total: ${peligrosos.length})`);
  push("");
  push(
    "Casos donde el esqueleto (combo) mide MENOS que el `zone_amount` ya guardado (o, en filas `manual`, distinto en cualquier dirección). Se separa en DOS causas, porque no es la misma alarma: la regla mecánica puede estar comiéndose algo real, o el `zone_amount` guardado puede llevar YA desincronizado del texto actual — con o sin ninguna de las 5 reglas.",
  );
  push("");
  push(
    `**A) Causado por las reglas** (el combo mide MENOS de lo que el reparseo de HOY del texto original, sin tocar nada, ya medía): **${peligrososPropios.length}**. Esto sí es "la regla se pasa de lista".`,
  );
  push("");
  if (peligrososPropios.length === 0) {
    push("Ninguno con las reglas y los umbrales usados aquí.");
  } else {
    push("| id | status BD | zone_amount | medida original (hoy) | medida esqueleto | original | esqueleto | reglas solas que también fallan |");
    push("|---:|---|---:|---:|---:|---|---|---|");
    for (const r of peligrososPropios.slice(0, 60)) {
      const reglasCulpables =
        REGLAS_ORDEN.filter((reg) => r.porRegla[reg].medida != null && r.medida0 != null && r.porRegla[reg].medida! < r.medida0 * 0.95).join(
          ", ",
        ) || "—";
      push(
        `| ${r.fila.id} | ${r.fila.statusDB ?? "null"} | ${r.fila.zoneAmountDB ?? "—"} | ${r.medida0 ?? "—"} | ${r.combo.medida ?? "—"} | \`${trunc(r.fila.descripcionOriginal, 50)}\` | \`${trunc(r.comboTexto, 50)}\` | ${reglasCulpables} |`,
      );
    }
    if (peligrososPropios.length > 60) push(`\n… y ${peligrososPropios.length - 60} más.`);
  }
  push("");
  push(
    `**B) Discrepancia PREEXISTENTE** (el texto original, hoy, YA mide igual o menos que \`zone_amount\` — el desajuste no lo causan las 5 reglas; el dato guardado está desincronizado del texto actual, o el parser cambió desde que se guardó): **${peligrososPreexistentes.length}**.`,
  );
  push("");
  if (peligrososPreexistentes.length === 0) {
    push("Ninguno.");
  } else {
    push("| id | status BD | zone_amount | medida original (hoy) | medida esqueleto | texto original |");
    push("|---:|---|---:|---:|---:|---|");
    for (const r of peligrososPreexistentes.slice(0, 40)) {
      push(
        `| ${r.fila.id} | ${r.fila.statusDB ?? "null"} | ${r.fila.zoneAmountDB ?? "—"} | ${r.medida0 ?? "—"} | ${r.combo.medida ?? "—"} | \`${trunc(r.fila.descripcionOriginal, 70)}\` |`,
      );
    }
    if (peligrososPreexistentes.length > 40) push(`\n… y ${peligrososPreexistentes.length - 40} más (mismo patrón: revisar en bloque, no una a una).`);
  }
  push("");

  push("## Parte 2 — Revisión de la capa semántica (`workout_blocks.progression_semantics`)");
  push("");
  push(
    "Forma del jsonb: `v`, `direccion` (hacia_continuo | rotacion), `volumen_zona` (constante | creciente), `esqueleto`/`perilla` (narrativa), `linealidad` (dos correlaciones re-computables), `confianza`, `origen`, `flags[]`, `nota`. Contrato completo en `lib/periodization/progression-semantics.ts` y `docs/specs/autoria-directa-entrenador/semantica-progresiones-piloto.md`. Quien lo consume: `lib/periodization/select-rung-by-semantics.ts` (bifurca rampa/rotación/índice según estos campos).",
  );
  push("");
  push("### Censo actual (en vivo, no el de los docs de 2026-08-05/06)");
  push("");
  push(`Bloques totales: **${todosLosBloques.length}**`);
  push(`Con \`progression_semantics\`: **${conSemantica.length}**`);
  push(`Sin ella: **${sinSemantica.length}**, de los cuales:`);
  push(`- espina ≥8 (candidatos reales a semantizar, NO por diseño fuera de alcance): **${sinSemanticaGapReal.length}**`);
  push(`- espina 1–7 (fuera de alcance por diseño, igual que documentó la siembra de 2026-08-05): ${sinSemanticaFueraAlcance.length}`);
  push(`- espina 0 (sin contenido): ${sinSemanticaSinContenido.length}`);
  push("");
  if (conSemantica.length !== 322) {
    push(
      `**Nota**: el doc \`semantica-catalogo-completo.md\` (2026-08-05/06) reporta 322/462. Hoy hay ${conSemantica.length}/${todosLosBloques.length} — ${todosLosBloques.length > 462 ? `el catálogo creció ${todosLosBloques.length - 462} bloques desde entonces` : "el total cambió"} y la clasificación **no se ha vuelto a correr** sobre lo nuevo.`,
    );
    push("");
  }
  push("Gap real (espina ≥8 sin semántica) por disciplina:");
  push("");
  if (gapPorDisciplina.size === 0) {
    push("Ninguno: todo lo que falta por semantizar es, hoy, fuera de alcance por diseño (espina corta o sin contenido).");
  }
  for (const [k, v] of [...gapPorDisciplina.entries()].sort((a, b) => b[1] - a[1])) push(`- ${k}: ${v}`);
  if (sinSemanticaGapReal.length > 0) {
    push("");
    push("Detalle (hasta 30):");
    push("");
    push("| id | nombre | disciplina | zona | objetivo | nivel | espina |");
    push("|---:|---|---|---|---|---:|---:|");
    for (const b of sinSemanticaGapReal.slice(0, 30)) {
      push(`| ${b.id} | ${trunc(b.name ?? "—", 40)} | ${b.disciplina} | ${b.zona} | ${b.objetivo} | ${b.nivel} | ${b.espina} |`);
    }
  }
  push("");
  push("### Reparto dirección × volumen (bloques con semántica)");
  push("");
  push("| dirección · volumen | n |");
  push("|---|---:|");
  for (const [k, v] of [...reparto.entries()].sort((a, b) => b[1] - a[1])) push(`| ${k} | ${v} |`);
  push("");
  push("Por disciplina:");
  push("");
  for (const [k, v] of [...repartoPorDisciplina.entries()].sort((a, b) => b[1] - a[1])) push(`- ${k}: ${v}`);
  push("");
  push("Confianza:");
  push("");
  for (const [k, v] of [...confianzaDist.entries()].sort((a, b) => b[1] - a[1])) push(`- ${k}: ${v}`);
  push("");
  push(`Bloques con alguna señal de alerta (confianza ≠ alta, o algún flag): **${conAlertaAlguna}** de ${conSemantica.length} (${((conAlertaAlguna / Math.max(1, conSemantica.length)) * 100).toFixed(0)}%)`);
  push("");
  push("Frecuencia de flags:");
  push("");
  for (const [k, v] of [...flagsFrecuencia.entries()].sort((a, b) => b[1] - a[1])) push(`- ${k}: ${v}`);
  push("");
  push("### Coherencia — contradicciones concretas encontradas HOY");
  push("");
  push(
    `Total de comprobaciones que dispararon: **${contradicciones.length}**. De ellas, **${contradiccionesNuevas.length}** son señales que NO tienen por qué estar ya cubiertas por un flag existente (posible degradación silenciosa del copiloto).`,
  );
  push("");
  const porTipo = new Map<string, number>();
  for (const c of contradicciones) porTipo.set(c.tipo, (porTipo.get(c.tipo) ?? 0) + 1);
  push("| tipo | n |");
  push("|---|---:|");
  for (const [k, v] of [...porTipo.entries()].sort((a, b) => b[1] - a[1])) push(`| ${k} | ${v} |`);
  push("");
  push("Detalle (hasta 40, priorizando las SIN flag):");
  push("");
  push("| id | nombre | disciplina zona objetivo nivel | tipo | detalle |");
  push("|---:|---|---|---|---|");
  const contradiccionesOrdenadas = [...contradicciones].sort((a, b) => {
    const aNueva = a.tipo.includes("SIN_FLAG") || a.tipo === "span_plano_en_continuo" || a.tipo === "creciente_sin_senal_volumen";
    const bNueva = b.tipo.includes("SIN_FLAG") || b.tipo === "span_plano_en_continuo" || b.tipo === "creciente_sin_senal_volumen";
    return Number(bNueva) - Number(aNueva);
  });
  for (const c of contradiccionesOrdenadas.slice(0, 40)) {
    push(
      `| ${c.bloque.id} | ${trunc(c.bloque.name ?? "—", 30)} | ${c.bloque.disciplina} ${c.bloque.zona} ${c.bloque.objetivo} N${c.bloque.nivel} | ${c.tipo} | ${c.detalle} |`,
    );
  }
  push("");
  push("### Veredicto");
  push("");
  push(
    `La capa semántica cubre ${((conSemantica.length / todosLosBloques.length) * 100).toFixed(0)}% del catálogo actual (${conSemantica.length}/${todosLosBloques.length}), pero ${sinSemanticaGapReal.length} bloques con espina completa (≥8 peldaños) se quedaron fuera — ${sinSemanticaGapReal.length > 0 ? "casi con toda seguridad crecimiento del catálogo posterior a la siembra del 2026-08-05 que nunca se re-clasificó" : "ninguno detectado hoy"}. De los ${conSemantica.length} sembrados, ${conAlertaAlguna} (${((conAlertaAlguna / Math.max(1, conSemantica.length)) * 100).toFixed(0)}%) llevan confianza <alta o algún flag — es decir, se conocen y están declarados. Lo que SÍ es agujero silencioso son las ${contradiccionesNuevas.length} contradicciones de esta pasada sin flag correspondiente: contenido que hoy dice una cosa (\`direccion\`/\`volumen_zona\`) y mide otra en \`hardness_span\`/\`progression_mechanic\`, sin que nadie lo haya marcado.`,
  );
  push("");

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_FILE, L.join("\n"), "utf8");

  console.log(`\nGuardado: ${OUT_FILE}`);
  console.log(
    `Objetivo: ${resultados.length} · Combo rescata: ${comboRescatados} · Peligrosos: ${peligrosos.length} (propios: ${peligrososPropios.length} · preexistentes: ${peligrososPreexistentes.length})`,
  );
  console.log(`Semántica: ${conSemantica.length}/${todosLosBloques.length} · gap real: ${sinSemanticaGapReal.length} · contradicciones nuevas: ${contradiccionesNuevas.length}`);
  console.log(`Tiempo total: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
