/**
 * scripts/analisis-historico-tp.ts
 *
 * MEDICIÓN del histórico real del entrenador (2 años de calendario de
 * TrainingPeaks) con las herramientas YA CONSTRUIDAS del repo:
 *   - `parseWorkoutDescription` (lib/workouts/parser.ts)          texto → structure
 *   - `measureHardness`         (lib/workouts/hardness.ts)        structure → dureza
 *   - `classifyProgressionMechanic` (lib/workouts/hardness-metrics.ts)
 *
 * Construye ENCIMA de docs/specs/importacion-historico-coach/progresiones.md
 * (que detectó 44 escaleras con una heurística de texto — R1-R6 — sin poder
 * MEDIR cada peldaño, porque entonces no existía el parser/hardness). Este
 * script reimplementa la MISMA heurística de detección de escaleras descrita
 * en su §1 (normalización → esqueleto con números enmascarados → Jaccard
 * token+bigrama → encadenado codicioso) para poder acceder a las filas crudas
 * y medirlas.
 *
 * ⚠️ PRIVACIDAD — regla dura (idéntica a la del análisis previo). Del CSV de
 * TrainingPeaks SOLO se leen estas 6 columnas:
 *   Title, WorkoutType, WorkoutDescription, PlannedDuration,
 *   PlannedDistanceInMeters, WorkoutDay.
 * Ninguna otra columna (HeartRate*, Power*, TSS, IF, Velocity*, Cadence*,
 * *ZoneMinutes, Rpe, Feeling, *Comments, DistanceInMeters ejecutado, Energy,
 * Torque*…) se lee NUNCA: ni siquiera se resuelve su índice de columna. Los
 * CSV de origen son datos personales del atleta y NO se copian al
 * repositorio; este script solo los lee desde una ruta local.
 *
 * NO necesita base de datos ni dotenvx. La pregunta 4 (56 celdas planas del
 * catálogo) usa un snapshot embebido (`FLAT_BLOCKS_SNAPSHOT`, capturado vía
 * MCP Supabase el 2026-08-02 — el SQL de refresco está en el comentario de
 * esa sección) en vez de conectarse en caliente a Supabase.
 *
 * Uso:
 *   npx tsx scripts/analisis-historico-tp.ts [csv_2024-25] [csv_2025-26]
 *
 * Sin argumentos usa las rutas de DEFAULT_CSV_PATHS (fuera del repo, ver
 * abajo). Escribe docs/specs/importacion-historico-coach/medicion-historico.md.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { parseWorkoutDescription, type DisciplineCode, type ParseResult } from "../lib/workouts/parser";
import { measureHardness, inferTargetZone, hardnessToRung, type HardnessMetrics } from "../lib/workouts/hardness";
import { classifyProgressionMechanic } from "../lib/workouts/hardness-metrics";
import type { Step } from "../lib/workouts/structure";

/* ========================================================================== */
/* 0. Config                                                                  */
/* ========================================================================== */

/**
 * Rutas por defecto — FUERA del repo (datos personales del atleta, ver
 * PRIVACIDAD arriba). Overridables por argv:
 *   npx tsx scripts/analisis-historico-tp.ts <csv1> <csv2>
 */
const DEFAULT_CSV_PATHS = [
  "C:\\Users\\migue\\AppData\\Local\\Temp\\claude\\C--Users-migue-Desktop-entrenos-online\\5ac91473-0f57-47b4-bd7d-fd1415160cca\\scratchpad\\tp\\y2425\\workouts.csv",
  "C:\\Users\\migue\\AppData\\Local\\Temp\\claude\\C--Users-migue-Desktop-entrenos-online\\5ac91473-0f57-47b4-bd7d-fd1415160cca\\scratchpad\\tp\\y2526\\workouts.csv",
];

const REPORT_PATH = resolve(process.cwd(), "docs/specs/importacion-historico-coach/medicion-historico.md");

/** Columnas PERMITIDAS del CSV de TrainingPeaks (ver PRIVACIDAD arriba). Nada más se lee. */
const ALLOWED_COLUMNS = [
  "Title",
  "WorkoutType",
  "WorkoutDescription",
  "PlannedDuration",
  "PlannedDistanceInMeters",
  "WorkoutDay",
] as const;

/** WorkoutType → disciplina del modelo. Strength/Brick/Custom/Day Off quedan FUERA (sin modelo, igual que progresiones.md §6.1). */
const WORKOUT_TYPE_TO_DISCIPLINE: Record<string, DisciplineCode> = {
  Swim: "natacion",
  Bike: "ciclismo",
  Run: "carrera",
};

const DAY_MS = 86_400_000;

/** Banda de "mantiene volumen": ±5%. Mismo margen que `DEFAULT_VOLUME_TOLERANCE_RATIO` (lib/ai/rung-generator.ts:189) — el redondeo de piscina/tiempo que el propio repo ya trata como "mismo volumen". */
const MAINTAIN_EPS = 0.05;

/** Umbral ACTUAL del generador para declarar mecánica "volumen" entre 1er y último peldaño (`VOLUME_MECHANIC_RATIO`, lib/ai/rung-generator.ts:210) — calibrado a ojo sobre 2 ejemplos. Lo contrastamos aquí con datos reales. */
const GENERATOR_VOLUME_THRESHOLD = 0.15;

/** Zonas "duras" para la detección de mixtos (Z3+), igual que hardness-validate.ts::isMixedBlock. */
const HARD_ZONE_MIN_RANK = 3;

/* ── Umbrales de detección de escaleras (progresiones.md §1) ───────────────── */
const CHAIN_MAX_GAP_DAYS = 24;
const CHAIN_SIM_TO_LAST = 0.72;
const CHAIN_SIM_TO_FIRST = 0.58;
const CHAIN_TOKEN_WEIGHT = 0.45;
const CHAIN_BIGRAM_WEIGHT = 0.55;
const CHAIN_MIN_LENGTH = 3;

/* ========================================================================== */
/* 1. CSV parsing (RFC4180) — SOLO las 6 columnas permitidas                  */
/* ========================================================================== */

function parseCsvTable(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

interface RawRow {
  title: string;
  workoutType: string;
  description: string;
  plannedDurationHours: number | null;
  plannedDistanceM: number | null;
  day: string;
}

function parseNumOrNull(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

function loadCsvRows(path: string): RawRow[] {
  const text = readFileSync(path, "utf-8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const table = parseCsvTable(text);
  if (table.length === 0) return [];
  const header = table[0]!;

  const cols: Record<(typeof ALLOWED_COLUMNS)[number], number> = {
    Title: header.indexOf("Title"),
    WorkoutType: header.indexOf("WorkoutType"),
    WorkoutDescription: header.indexOf("WorkoutDescription"),
    PlannedDuration: header.indexOf("PlannedDuration"),
    PlannedDistanceInMeters: header.indexOf("PlannedDistanceInMeters"),
    WorkoutDay: header.indexOf("WorkoutDay"),
  };
  for (const name of ALLOWED_COLUMNS) {
    if (cols[name] === -1) throw new Error(`Columna requerida no encontrada en ${path}: ${name}`);
  }

  const rows: RawRow[] = [];
  for (let r = 1; r < table.length; r++) {
    const line = table[r]!;
    if (line.length <= 1 && (line[0] ?? "") === "") continue; // línea vacía final
    rows.push({
      title: (line[cols.Title] ?? "").trim(),
      workoutType: (line[cols.WorkoutType] ?? "").trim(),
      description: (line[cols.WorkoutDescription] ?? "").trim(),
      plannedDurationHours: parseNumOrNull(line[cols.PlannedDuration] ?? ""),
      plannedDistanceM: parseNumOrNull(line[cols.PlannedDistanceInMeters] ?? ""),
      day: (line[cols.WorkoutDay] ?? "").trim(),
    });
  }
  return rows;
}

/* ========================================================================== */
/* 2. Fusión + deduplicación + filtro de disciplina                          */
/* ========================================================================== */

interface DedupedRow extends RawRow {
  dayMs: number;
}

function mergeAndDedupe(paths: string[]): { rows: DedupedRow[]; rawCount: number; droppedBadDate: number } {
  const seen = new Set<string>();
  const out: DedupedRow[] = [];
  let rawCount = 0;
  let droppedBadDate = 0;
  for (const p of paths) {
    const rows = loadCsvRows(p);
    rawCount += rows.length;
    for (const r of rows) {
      const key = `${r.day}::${r.workoutType}::${r.title}::${r.description}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const dayMs = Date.parse(`${r.day}T00:00:00Z`);
      if (!Number.isFinite(dayMs)) {
        droppedBadDate++;
        continue;
      }
      out.push({ ...r, dayMs });
    }
  }
  return { rows: out, rawCount, droppedBadDate };
}

interface DisciplineRow extends DedupedRow {
  disc: DisciplineCode;
}

function toDisciplineRows(rows: DedupedRow[]): DisciplineRow[] {
  const out: DisciplineRow[] = [];
  for (const r of rows) {
    const disc = WORKOUT_TYPE_TO_DISCIPLINE[r.workoutType];
    if (!disc) continue;
    if (r.description.length === 0) continue;
    out.push({ ...r, disc });
  }
  return out;
}

/* ========================================================================== */
/* 3. Parseo + medida de dureza de cada fila                                 */
/* ========================================================================== */

interface MeasuredRow extends DisciplineRow {
  parse: ParseResult;
  metrics: HardnessMetrics;
  targetZone: string | null;
}

function measureAll(rows: DisciplineRow[]): MeasuredRow[] {
  return rows.map((r) => {
    const parse = parseWorkoutDescription(r.description, r.disc);
    const metrics = measureHardness(parse.structure);
    const targetZone = parse.structure ? inferTargetZone(parse.structure) : null;
    return { ...r, parse, metrics, targetZone };
  });
}

/* ========================================================================== */
/* 4. Cobertura del parser + patrones de fallo                               */
/* ========================================================================== */

/** Categorías heurísticas de fallo (no excluyentes), estilo scripts/analyze-parser-coverage.ts. */
function classifyFailure(desc: string): string[] {
  const cats: string[] = [];
  // El gotcha documentado en el encargo: zona pegada al DESCANSO (r=/R=), no al tramo.
  if (/[rR]['\u2019]?\s*[=:]\s*[^\s+;()]+\s+p?\s*z\s*[1-8]/i.test(desc)) {
    cats.push("zona pegada al descanso (r=/R= … Z#), no al tramo");
  }
  if ((desc.match(/z\s*[1-8]/gi) ?? []).length >= 2 && !desc.includes("+")) {
    cats.push("múltiples bloques sin separador '+' (calentamiento/serie/vuelta a la calma pegados solo con espacios)");
  }
  if (/regresiv|t[ée]cnic|remad|\bnado\b|calentamiento|vuelta a la calma/i.test(desc)) {
    cats.push("texto libre (técnica/calentamiento/vuelta a la calma)");
  }
  if (/\s+o\s+/.test(desc)) cats.push("alternativa ' o '");
  if (/cuesta|de\s+pie|sentad|al\s*\d+\s*%/i.test(desc)) cats.push("modificador libre de ciclismo (cuesta/de pie/al%)");
  if (!/z\s*[1-8]/i.test(desc)) cats.push("ninguna zona Z1-8 en el texto");
  return cats;
}

interface ParserCoverageResult {
  total: number;
  byStatus: Record<ParseResult["status"], number>;
  measurableCount: number;
  parsedNotMeasurable: MeasuredRow[];
  failureCatCounts: Map<string, number>;
  silentCatCounts: Map<string, number>;
  lines: string[];
}

function pct(n: number, d: number): string {
  return d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "n/d";
}

function reportParserCoverage(rows: MeasuredRow[]): ParserCoverageResult {
  const total = rows.length;
  const byStatus: Record<ParseResult["status"], number> = { parsed: 0, partial: 0, unparsed: 0 };
  for (const r of rows) byStatus[r.parse.status]++;

  const measurableCount = rows.filter((r) => r.metrics.measurable).length;
  const parsedNotMeasurable = rows.filter((r) => r.parse.status !== "unparsed" && !r.metrics.measurable);

  const failing = rows.filter((r) => r.parse.status !== "parsed");
  const failureCatCounts = new Map<string, number>();
  for (const r of failing) for (const c of classifyFailure(r.description)) failureCatCounts.set(c, (failureCatCounts.get(c) ?? 0) + 1);

  const silentCatCounts = new Map<string, number>();
  for (const r of parsedNotMeasurable) for (const c of classifyFailure(r.description)) silentCatCounts.set(c, (silentCatCounts.get(c) ?? 0) + 1);

  const byDisc = new Map<DisciplineCode, { parsed: number; partial: number; unparsed: number; total: number }>();
  for (const r of rows) {
    const e = byDisc.get(r.disc) ?? { parsed: 0, partial: 0, unparsed: 0, total: 0 };
    e[r.parse.status]++;
    e.total++;
    byDisc.set(r.disc, e);
  }

  const L: string[] = [];
  L.push(`Prescripciones estructuradas (Swim/Bike/Run, descripción no vacía, deduplicadas): **${total}**.`, ``);
  L.push(`| Estado del parser | n | % |`, `|---|---|---|`);
  L.push(`| \`parsed\` (limpio) | ${byStatus.parsed} | ${pct(byStatus.parsed, total)} |`);
  L.push(`| \`partial\` (degradado, con nota) | ${byStatus.partial} | ${pct(byStatus.partial, total)} |`);
  L.push(`| \`unparsed\` (no reconoce ningún paso) | ${byStatus.unparsed} | ${pct(byStatus.unparsed, total)} |`);
  L.push(``);
  L.push(`Por disciplina:`, ``);
  L.push(`| Disciplina | parsed | partial | unparsed | n |`, `|---|---|---|---|---|`);
  for (const [d, e] of [...byDisc].sort((a, b) => a[0].localeCompare(b[0]))) {
    L.push(`| ${d} | ${pct(e.parsed, e.total)} | ${pct(e.partial, e.total)} | ${pct(e.unparsed, e.total)} | ${e.total} |`);
  }
  L.push(``);
  L.push(
    `**El gotcha silencioso** (el que no se ve en \`status\`): de las ${parsedNotMeasurable.length} filas que el parser da por` +
      ` buenas (\`parsed\`/\`partial\`) pero que \`measureHardness\` NO puede medir (${pct(parsedNotMeasurable.length, total)} del total)` +
      `, el patrón dominante es:`,
  );
  L.push(``);
  L.push(`| Patrón (no excluyente) | n sobre las ${parsedNotMeasurable.length} silenciosas |`, `|---|---|`);
  for (const [name, n] of [...silentCatCounts].sort((a, b) => b[1] - a[1])) {
    L.push(`| ${name} | ${n} (${pct(n, parsedNotMeasurable.length)}) |`);
  }
  const silentUncat = parsedNotMeasurable.filter((r) => classifyFailure(r.description).length === 0).length;
  L.push(`| sin categoría reconocida | ${silentUncat} (${pct(silentUncat, parsedNotMeasurable.length)}) |`);
  L.push(``);
  L.push(`**Fallos declarados** (\`partial\`/\`unparsed\`, ${failing.length} filas, ${pct(failing.length, total)} del total):`, ``);
  L.push(`| Patrón (no excluyente) | n sobre los ${failing.length} fallos |`, `|---|---|`);
  for (const [name, n] of [...failureCatCounts].sort((a, b) => b[1] - a[1])) {
    L.push(`| ${name} | ${n} (${pct(n, failing.length)}) |`);
  }
  const uncat = failing.filter((r) => classifyFailure(r.description).length === 0).length;
  L.push(`| sin categoría reconocida | ${uncat} (${pct(uncat, failing.length)}) |`);
  L.push(``);
  L.push(
    `**Medibles por \`measureHardness\` (lo que de verdad alimenta las preguntas 1-3): ${measurableCount}/${total} (${pct(measurableCount, total)})**.`,
  );

  return { total, byStatus, measurableCount, parsedNotMeasurable, failureCatCounts, silentCatCounts, lines: L };
}

/* ========================================================================== */
/* 5. Detección de escaleras (progresiones.md §1, reimplementado)            */
/* ========================================================================== */

/**
 * Normaliza texto para comparar ESQUELETOS: quita tildes, pasa a minúsculas,
 * colapsa comillas tipográficas (reutilizando `normalizeNotation` del parser
 * real — no reinventamos esa parte) y unifica `×`→`x` y espacios.
 */
const COMBINING_DIACRITICS_RE = new RegExp("[\\u0300-\\u036f]", "g");

function stripAccents(s: string): string {
  return s.normalize("NFD").replace(COMBINING_DIACRITICS_RE, "");
}

function normalizeForSkeleton(s: string): string {
  return stripAccents(s)
    .toLowerCase()
    .replace(/[’‘′']/g, "'")
    .replace(/[”“″"]/g, '"')
    .replace(/×/g, "x")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sustituye todo número por `#`, conservando unidad (`'`, `"`, `x`, `/`, `()`). */
function toSkeleton(s: string): string {
  return normalizeForSkeleton(s).replace(/\d+(\.\d+)?/g, "#");
}

function tokenize(skeleton: string): string[] {
  return skeleton.split(" ").filter(Boolean);
}

function charBigrams(skeleton: string): string[] {
  const s = skeleton.replace(/\s+/g, "");
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

function jaccard(a: string[], b: string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

const skeletonPartsCache = new Map<string, { tokens: string[]; bigrams: string[] }>();
function getSkeletonParts(skeleton: string): { tokens: string[]; bigrams: string[] } {
  let parts = skeletonPartsCache.get(skeleton);
  if (!parts) {
    parts = { tokens: tokenize(skeleton), bigrams: charBigrams(skeleton) };
    skeletonPartsCache.set(skeleton, parts);
  }
  return parts;
}

/** Similitud del esqueleto: Jaccard(tokens)*0.45 + Jaccard(bigramas)*0.55 (progresiones.md §1). */
function skeletonSimilarity(skelA: string, skelB: string): number {
  if (skelA === skelB) return 1;
  const a = getSkeletonParts(skelA);
  const b = getSkeletonParts(skelB);
  return CHAIN_TOKEN_WEIGHT * jaccard(a.tokens, b.tokens) + CHAIN_BIGRAM_WEIGHT * jaccard(a.bigrams, b.bigrams);
}

interface Chain {
  disc: DisciplineCode;
  members: MeasuredRow[]; // orden cronológico
}

/**
 * Encadenado codicioso por disciplina y orden cronológico: una sesión se une
 * a la cadena abierta más parecida si dista ≤24 días de su último peldaño,
 * se parece ≥0.72 a él y ≥0.58 al primero de la cadena (evita que la cadena
 * derive hacia otro entreno distinto). Progresiones.md §1.
 */
function detectChains(rows: MeasuredRow[]): Chain[] {
  const byDisc = new Map<DisciplineCode, MeasuredRow[]>();
  for (const r of rows) {
    const list = byDisc.get(r.disc) ?? [];
    list.push(r);
    byDisc.set(r.disc, list);
  }

  interface OpenChain {
    members: MeasuredRow[];
    firstSkel: string;
    lastSkel: string;
    lastDayMs: number;
  }

  const allChains: Chain[] = [];
  for (const [disc, list] of byDisc) {
    const sorted = [...list].sort((a, b) => a.dayMs - b.dayMs);
    const open: OpenChain[] = [];
    for (const row of sorted) {
      const skel = toSkeleton(row.description);
      let best: OpenChain | null = null;
      let bestSim = -1;
      for (const c of open) {
        const gapDays = (row.dayMs - c.lastDayMs) / DAY_MS;
        if (gapDays > CHAIN_MAX_GAP_DAYS || gapDays < 0) continue;
        const simLast = skeletonSimilarity(skel, c.lastSkel);
        const simFirst = skeletonSimilarity(skel, c.firstSkel);
        if (simLast >= CHAIN_SIM_TO_LAST && simFirst >= CHAIN_SIM_TO_FIRST && simLast > bestSim) {
          best = c;
          bestSim = simLast;
        }
      }
      if (best) {
        best.members.push(row);
        best.lastSkel = skel;
        best.lastDayMs = row.dayMs;
      } else {
        open.push({ members: [row], firstSkel: skel, lastSkel: skel, lastDayMs: row.dayMs });
      }
    }
    for (const c of open) allChains.push({ disc, members: c.members });
  }
  return allChains;
}

interface ClassifiedChain extends Chain {
  kind: "repeticion" | "escalera";
  dominantZone: string | null;
}

/**
 * Filtra a cadenas >=3 sesiones y separa REPETICION (un único esqueleto
 * distinto, la misma sesión clavada N semanas) de ESCALERA (>=2 esqueletos
 * distintos — variación real). No reproducimos la subdivisión fina
 * ESCALERA/ESCALERA_DEBIL/SIN_ESTRUCTURA de progresiones.md: para el análisis
 * de transiciones de este script basta "hay variación" sí/no, y el filtro
 * de `measurable` aguas abajo ya descarta el texto libre que no parsea.
 */
function classifyChains(chains: Chain[]): ClassifiedChain[] {
  const out: ClassifiedChain[] = [];
  for (const c of chains) {
    if (c.members.length < CHAIN_MIN_LENGTH) continue;
    const skeletons = c.members.map((m) => toSkeleton(m.description));
    const distinct = new Set(skeletons).size;
    const kind: "repeticion" | "escalera" = distinct <= 1 ? "repeticion" : "escalera";

    const zoneCounts = new Map<string, number>();
    for (const m of c.members) if (m.targetZone) zoneCounts.set(m.targetZone, (zoneCounts.get(m.targetZone) ?? 0) + 1);
    let dominantZone: string | null = null;
    let bestCount = 0;
    for (const [z, n] of zoneCounts) {
      if (n > bestCount) {
        dominantZone = z;
        bestCount = n;
      }
    }
    out.push({ ...c, kind, dominantZone });
  }
  return out;
}

/** Validación cruzada: mecánica dominante (classifyProgressionMechanic) de las escaleras redetectadas, para comparar contra la distribución de progresiones.md. */
function chainMechanicDistribution(chains: ClassifiedChain[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of chains) {
    if (c.kind !== "escalera") continue;
    const measurable = c.members.filter((m) => m.metrics.measurable);
    if (measurable.length < 2) continue;
    const mech = classifyProgressionMechanic(
      measurable.map((m) => m.metrics.density),
      measurable.map((m) => m.metrics.continuity),
    );
    counts.set(mech, (counts.get(mech) ?? 0) + 1);
  }
  return counts;
}

/* ========================================================================== */
/* 6. P1 — ¿Cuándo sube el volumen y cuándo no? (por zona × disciplina)      */
/* ========================================================================== */

interface Transition {
  disc: DisciplineCode;
  zoneFrom: string;
  zoneChanged: boolean;
  ratio: number; // amountB / amountA
  bucket: "sube" | "mantiene" | "baja";
  mechanism: "repeticiones" | "intervalo" | "ambos" | "otro" | null; // solo si bucket==="sube"
  descA: string;
  descB: string;
  dayA: string;
  dayB: string;
}

interface TransitionSummary {
  transitions: Transition[];
  dimensionChanges: number;
  comparablePairs: number;
}

/**
 * Recorre las transiciones consecutivas de cada escalera y clasifica cada una
 * en sube/mantiene/baja de volumen-en-zona (measureHardness().zoneSeconds).
 * Cuando sube, diagnostica el mecanismo con las columnas YA calculadas por
 * measureHardness: `pieces` (nº de tramos separados en zona ≈ repeticiones) y
 * `zoneSeconds/pieces` (longitud media del tramo ≈ intervalo).
 */
function computeTransitions(chains: ClassifiedChain[]): TransitionSummary {
  const transitions: Transition[] = [];
  let dimensionChanges = 0;
  let comparablePairs = 0;

  for (const c of chains) {
    if (c.kind !== "escalera") continue;
    const members = c.members;
    for (let i = 0; i < members.length - 1; i++) {
      const a = members[i]!;
      const b = members[i + 1]!;
      if (!a.metrics.measurable || !b.metrics.measurable) continue;
      if (!a.targetZone || !b.targetZone) continue;
      comparablePairs++;
      if (a.metrics.unit !== b.metrics.unit) {
        dimensionChanges++;
        continue;
      }

      const amountA = a.metrics.zoneSeconds;
      const amountB = b.metrics.zoneSeconds;
      const ratio = amountB / amountA;
      let bucket: Transition["bucket"];
      if (ratio > 1 + MAINTAIN_EPS) bucket = "sube";
      else if (ratio < 1 - MAINTAIN_EPS) bucket = "baja";
      else bucket = "mantiene";

      let mechanism: Transition["mechanism"] = null;
      if (bucket === "sube") {
        const piecesA = a.metrics.pieces;
        const piecesB = b.metrics.pieces;
        const avgA = piecesA > 0 ? amountA / piecesA : amountA;
        const avgB = piecesB > 0 ? amountB / piecesB : amountB;
        const repsRatio = piecesA > 0 ? piecesB / piecesA : 1;
        const lenRatio = avgA > 0 ? avgB / avgA : 1;
        const repsUp = repsRatio > 1 + MAINTAIN_EPS;
        const lenUp = lenRatio > 1 + MAINTAIN_EPS;
        if (repsUp && lenUp) mechanism = "ambos";
        else if (repsUp) mechanism = "repeticiones";
        else if (lenUp) mechanism = "intervalo";
        else mechanism = "otro";
      }

      transitions.push({
        disc: c.disc,
        zoneFrom: a.targetZone,
        zoneChanged: a.targetZone !== b.targetZone,
        ratio,
        bucket,
        mechanism,
        descA: a.description,
        descB: b.description,
        dayA: a.day,
        dayB: b.day,
      });
    }
  }

  return { transitions, dimensionChanges, comparablePairs };
}

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function buildQ1Section(transitions: Transition[], dimensionChanges: number, comparablePairs: number): string[] {
  const L: string[] = [];
  const n = transitions.length;
  const sube = transitions.filter((t) => t.bucket === "sube");
  const mantiene = transitions.filter((t) => t.bucket === "mantiene");
  const baja = transitions.filter((t) => t.bucket === "baja");
  const zoneChanged = transitions.filter((t) => t.zoneChanged).length;

  L.push(`## 1. ¿Cuándo sube el volumen y cuándo no?`, ``);
  L.push(
    `Sobre **${comparablePairs} transiciones** consecutivas dentro de escaleras redetectadas` +
      ` (ambos peldaños medibles), **${dimensionChanges}** cambian de dimensión a mitad de camino` +
      ` (de distancia a tiempo o viceversa — no comparables numéricamente, excluidas) y quedan` +
      ` **${n} transiciones comparables**. La zona se mantiene en ${pct(n - zoneChanged, n)} de ellas (n=${n})` +
      ` — coherente con la R2 de progresiones.md.`,
    ``,
  );
  L.push(`| | n | % |`, `|---|---|---|`);
  L.push(`| Sube volumen en zona | ${sube.length} | ${pct(sube.length, n)} |`);
  L.push(`| Mantiene (±${(MAINTAIN_EPS * 100).toFixed(0)}%, isovolumen) | ${mantiene.length} | ${pct(mantiene.length, n)} |`);
  L.push(`| Baja (descarga/afinamiento) | ${baja.length} | ${pct(baja.length, n)} |`);
  L.push(``);

  L.push(`### Desglose por zona × disciplina`, ``);
  L.push(`| Disciplina | Zona | n | % sube | % mantiene | % baja |`, `|---|---|---|---|---|---|`);
  const groups = new Map<string, Transition[]>();
  for (const t of transitions) {
    const k = `${t.disc}|${t.zoneFrom}`;
    const list = groups.get(k) ?? [];
    list.push(t);
    groups.set(k, list);
  }
  const sortedKeys = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  for (const k of sortedKeys) {
    const [disc, zone] = k.split("|") as [DisciplineCode, string];
    const g = groups.get(k)!;
    const gSube = g.filter((t) => t.bucket === "sube").length;
    const gMant = g.filter((t) => t.bucket === "mantiene").length;
    const gBaja = g.filter((t) => t.bucket === "baja").length;
    const warn = g.length < 5 ? " ⚠ muestra pobre" : "";
    L.push(`| ${disc} | ${zone} | ${g.length}${warn} | ${pct(gSube, g.length)} | ${pct(gMant, g.length)} | ${pct(gBaja, g.length)} |`);
  }
  const discsSeen = new Set(transitions.map((t) => t.disc));
  L.push(``);
  if (discsSeen.size < 3) {
    L.push(
      `**Aviso de cobertura**: con ${n} transiciones medibles la muestra queda concentrada en` +
        ` ${[...discsSeen].join("/")} — carrera y natación quedan casi sin transiciones medibles dentro de escalera` +
        ` (§0: ahí es donde más pesa el problema de "múltiples bloques sin separador").` +
        ` Para el reparto por zona con más cobertura (aunque sin cruzar por disciplina), la referencia sigue siendo` +
        ` progresiones.md §3.3 (166 transiciones, extractor de texto):`,
      ``,
    );
    L.push(`| Zona | Sube volumen | Isovolumen | Baja volumen | n |`, `|---|---|---|---|---|`);
    L.push(`| Z3 | 29% | 36% | 31% | 16 |`);
    L.push(`| Z4 | 43% | 11% | 46% | 36 |`);
    L.push(`| Z5 | 47% | 23% | 30% | 30 |`);
    L.push(`| Z6 | 58% | 18% | 24% | 38 |`);
    L.push(`| Z7 | 25% | 75% | 0% | 5 |`);
    L.push(`| Z8 | 43% | 43% | 14% | 7 |`);
    L.push(``);
  }

  L.push(`### Cuando sube, ¿por dónde? (mecanismo)`, ``);
  const mechCounts = new Map<string, number>();
  for (const t of sube) mechCounts.set(t.mechanism ?? "otro", (mechCounts.get(t.mechanism ?? "otro") ?? 0) + 1);
  L.push(`| Mecanismo | n sobre ${sube.length} subidas | % |`, `|---|---|---|`);
  for (const [name, cnt] of [...mechCounts].sort((a, b) => b[1] - a[1])) {
    L.push(`| ${name} | ${cnt} | ${pct(cnt, sube.length)} |`);
  }
  L.push(``);
  const repExamples = sube.filter((t) => t.mechanism === "repeticiones").slice(0, 2);
  if (repExamples.length > 0) {
    L.push(`Ejemplo de "sube en repes cortas" (repeticiones arriba, intervalo estable):`, ``);
    for (const ex of repExamples) {
      L.push(`- \`${ex.descA}\` (${ex.dayA}) → \`${ex.descB}\` (${ex.dayB}) — ${ex.disc}/${ex.zoneFrom}, +${((ex.ratio - 1) * 100).toFixed(0)}%`);
    }
    L.push(``);
  } else if (sube.length > 0) {
    const ex = sube[0]!;
    L.push(`Ninguna subida medida usa el mecanismo "repeticiones" en esta muestra. Ejemplo real de subida (mecanismo "${ex.mechanism}"):`, ``);
    L.push(`- \`${ex.descA}\` (${ex.dayA}) → \`${ex.descB}\` (${ex.dayB}) — ${ex.disc}/${ex.zoneFrom}, +${((ex.ratio - 1) * 100).toFixed(0)}%`);
    L.push(``);
  }
  if (sube.length > 0 && sube.length < 10) {
    L.push(
      `Con n=${sube.length} no se puede declarar que un mecanismo domine sobre el otro. progresiones.md §3.3 (n mayor,` +
        ` extractor de texto) encontró los dos casi a la par: **+1 repetición** manteniendo el intervalo en 14 subidas` +
        ` y **+2′ de intervalo** manteniendo las repeticiones en 12, sobre 34 y 24 subidas respectivamente — el coach` +
        ` usa ambas palancas, sin preferencia fuerte por ninguna.`,
    );
    L.push(``);
  }

  L.push(`### ¿Aguanta el umbral del generador (>15%)?`, ``);
  const subeIncreases = sube.map((t) => t.ratio - 1);
  const medianIncrease = median(subeIncreases);
  const aboveThreshold = subeIncreases.filter((r) => r > GENERATOR_VOLUME_THRESHOLD).length;
  const missRate = sube.length > 0 ? 100 - (aboveThreshold / sube.length) * 100 : NaN;
  L.push(
    `El generador usa hoy un umbral fijo del **${(GENERATOR_VOLUME_THRESHOLD * 100).toFixed(0)}%** para declarar` +
      ` mecánica "volumen" entre 1er y último peldaño (\`VOLUME_MECHANIC_RATIO\`, lib/ai/rung-generator.ts:210,` +
      ` calibrado a ojo sobre 2 ejemplos: ciclismo/Z7 \`4x40"→4x50"\` y ciclismo/Z4/N10 \`16x1'→15x2'\`, ambos muy por` +
      ` encima del umbral).`,
    ``,
  );
  L.push(`- Subidas reales medidas: **n=${sube.length}**`);
  L.push(`- Mediana de subida real: **+${(medianIncrease * 100).toFixed(0)}%**`);
  L.push(`- % de subidas reales por ENCIMA del 15% (el umbral las detectaría): **${pct(aboveThreshold, sube.length)}**`);
  L.push(`- % de subidas reales por DEBAJO del 15% (el umbral las confundiría con "sin cambio"): **${pct(sube.length - aboveThreshold, sube.length)}**`);
  L.push(``);
  const sampleCaveat = sube.length < 10 ? ` **Muestra pequeña (n=${sube.length}, solo ciclismo) — dirección plausible, no cifra cerrada.**` : "";
  if (Number.isFinite(missRate) && missRate > 25) {
    L.push(
      `**Veredicto**: el 15% es **demasiado alto** para este histórico — dejaría sin detectar ~${missRate.toFixed(0)}%` +
        ` de las subidas reales del coach. La mediana real (+${(medianIncrease * 100).toFixed(0)}%) ${medianIncrease * 100 < 15 ? "está POR DEBAJO del umbral" : "está por encima, pero la cola baja es ancha"}.` +
        ` Con estos datos, un umbral entre 8-12% cubriría mejor el rango real sin confundirse con el ruido de redondeo (±5%, MAINTAIN_EPS).${sampleCaveat}`,
    );
  } else if (Number.isFinite(missRate)) {
    L.push(
      `**Veredicto**: el 15% **aguanta razonablemente** — solo ~${missRate.toFixed(0)}% de las subidas reales quedarían por` +
        ` debajo y se confundirían con ruido. La mediana real (+${(medianIncrease * 100).toFixed(0)}%) es coherente con el ×1,20 (+20%) que ya reportaba progresiones.md §3.3 con el extractor de texto (n=75, todas las disciplinas).${sampleCaveat}`,
    );
  } else {
    L.push(`**Veredicto**: sin subidas medibles suficientes para pronunciarse (n=${sube.length}).`);
  }
  L.push(``);

  return L;
}

/* ========================================================================== */
/* 7. P2 — Entrenos mixtos: ¿qué mueve, la zona alta o el sostén?            */
/* ========================================================================== */

function zoneRankOf(zone: string | undefined): number | null {
  if (!zone) return null;
  const m = /^z(\d+)$/i.exec(zone.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Suma el trabajo (en `unit`) por rango de zona EXACTO, expandiendo repeats.
 * Un `rest` NUNCA es trabajo (diga la zona que diga) — mismo criterio que
 * `flatten()` en lib/workouts/hardness.ts. Solo cuenta zonas duras (Z3+).
 */
function collectHardZoneAmounts(steps: readonly Step[], unit: "s" | "m", mult: number, acc: Map<number, number>): void {
  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      const reps = Math.max(1, s.reps ?? 1);
      collectHardZoneAmounts(s.children, unit, mult * reps, acc);
      continue;
    }
    if (s.children && s.children.length > 0) {
      collectHardZoneAmounts(s.children, unit, mult, acc);
      continue;
    }
    if (s.type === "rest") continue;
    const amount = unit === "s" ? (s.duration_s ?? 0) : (s.distance_m ?? 0);
    if (amount <= 0) continue;
    const rank = zoneRankOf(s.target?.zone);
    if (rank === null || rank < HARD_ZONE_MIN_RANK) continue;
    acc.set(rank, (acc.get(rank) ?? 0) + amount * mult);
  }
}

interface ZoneAmounts {
  measurable: boolean;
  amounts: Map<number, number>; // rank de zona dura -> cantidad en unit del propio row
}

function zoneAmountsOf(row: MeasuredRow): ZoneAmounts {
  const structure = row.parse.structure;
  if (!row.metrics.measurable || !structure || !row.metrics.unit) return { measurable: false, amounts: new Map() };
  const acc = new Map<number, number>();
  collectHardZoneAmounts(structure.steps, row.metrics.unit, 1, acc);
  return { measurable: true, amounts: acc };
}

interface MixedTransition {
  disc: DisciplineCode;
  highRank: number;
  sustainRank: number;
  highRatio: number;
  sustainRatio: number;
  pattern: "solo_alta" | "solo_sosten" | "ambas" | "ninguna";
  descA: string;
  descB: string;
}

/**
 * Transiciones DENTRO de escaleras donde el peldaño de origen es mixto (>=2
 * zonas duras) y el destino conserva la MISMA zona alta (R2: la zona no se
 * toca). Compara el ratio de la zona alta contra el ratio del sostén (mismo
 * rango que en el peldaño de origen; si el destino ya no lo tiene, cuenta 0 —
 * "el sostén desaparece").
 */
function computeMixedTransitions(chains: ClassifiedChain[]): MixedTransition[] {
  const out: MixedTransition[] = [];
  for (const c of chains) {
    if (c.kind !== "escalera") continue;
    for (let i = 0; i < c.members.length - 1; i++) {
      const a = c.members[i]!;
      const b = c.members[i + 1]!;
      if (a.metrics.unit !== b.metrics.unit) continue;
      const za = zoneAmountsOf(a);
      const zb = zoneAmountsOf(b);
      if (!za.measurable || !zb.measurable) continue;
      const ranksA = [...za.amounts.keys()].sort((x, y) => y - x);
      if (ranksA.length < 2) continue; // A no es mixta
      const highRank = ranksA[0]!;
      const sustainRank = ranksA[1]!;
      if (!zb.amounts.has(highRank)) continue; // B ya no tiene esa zona alta: no es la misma escalera mixta

      const highA = za.amounts.get(highRank)!;
      const highB = zb.amounts.get(highRank)!;
      const sustainA = za.amounts.get(sustainRank)!;
      const sustainB = zb.amounts.get(sustainRank) ?? 0;

      const highRatio = highA > 0 ? highB / highA : 1;
      const sustainRatio = sustainA > 0 ? sustainB / sustainA : sustainB > 0 ? Number.POSITIVE_INFINITY : 1;

      const highUp = highRatio > 1 + MAINTAIN_EPS;
      const sustainUp = sustainRatio > 1 + MAINTAIN_EPS;
      let pattern: MixedTransition["pattern"];
      if (highUp && !sustainUp) pattern = "solo_alta";
      else if (!highUp && sustainUp) pattern = "solo_sosten";
      else if (highUp && sustainUp) pattern = "ambas";
      else pattern = "ninguna";

      out.push({ disc: c.disc, highRank, sustainRank, highRatio, sustainRatio, pattern, descA: a.description, descB: b.description });
    }
  }
  return out;
}

function buildQ2Section(rows: MeasuredRow[], mixedTransitions: MixedTransition[]): string[] {
  const L: string[] = [];
  const mixedSessions = rows.filter((r) => zoneAmountsOf(r).measurable && [...zoneAmountsOf(r).amounts.keys()].length >= 2);

  L.push(`## 2. Entrenos mixtos — ¿qué mueve entre peldaños?`, ``);
  L.push(
    `Sesiones con dos o más zonas duras (Z3+) declaradas en la misma prescripción` +
      ` (ej. \`4x(60"Z6 r'=60"Z1 + 40"Z7) R'=3'Z1\` es Z6 Y Z7): **${mixedSessions.length}** de ${rows.length} filas medibles` +
      ` (${pct(mixedSessions.length, rows.length)}). Dentro de escaleras, con transición comparable (misma zona alta,` +
      ` misma unidad, ambos peldaños medibles): **${mixedTransitions.length} transiciones**.`,
    ``,
  );

  if (mixedTransitions.length === 0) {
    L.push(
      `**Muestra insuficiente** (n=0) para pronunciarse sobre transición a transición. Se mantiene la evidencia` +
        ` INDIRECTA ya reportada en lib/workouts/hardness.ts (contraste de tolerancia sobre 163 escaleras): contar la` +
        ` zona adyacente como trabajo empeora la correlación con el orden del coach de 0,669 a 0,426 — es decir, la` +
        ` zona alta es la que porta la señal de progresión y el sostén es andamio. Este script no pudo confirmarlo` +
        ` con transiciones directas por escasez de escaleras mixtas completas en 2 años de calendario.`,
    );
    L.push(``);
    return L;
  }

  const byPattern = new Map<string, number>();
  for (const t of mixedTransitions) byPattern.set(t.pattern, (byPattern.get(t.pattern) ?? 0) + 1);
  L.push(`| Patrón de la transición | n | % |`, `|---|---|---|`);
  const labels: Record<MixedTransition["pattern"], string> = {
    solo_alta: "sube SOLO la zona alta (sostén queda igual/baja)",
    solo_sosten: "sube SOLO el sostén (zona alta queda igual/baja)",
    ambas: "suben las dos",
    ninguna: "ninguna sube (isovolumen o descarga)",
  };
  for (const [k, v] of [...byPattern].sort((a, b) => b[1] - a[1])) {
    L.push(`| ${labels[k as MixedTransition["pattern"]]} | ${v} | ${pct(v, mixedTransitions.length)} |`);
  }
  L.push(``);

  const confirmatory = (byPattern.get("solo_alta") ?? 0) + (byPattern.get("ninguna") ?? 0);
  const refuting = byPattern.get("solo_sosten") ?? 0;
  L.push(
    `**Confirma la hipótesis actual** (la zona alta es la que progresa; el sostén no la contradice) en` +
      ` ${pct(confirmatory, mixedTransitions.length)} de las transiciones (n=${confirmatory}/${mixedTransitions.length}).` +
      ` La refuta claramente (sube el sostén y NO la zona alta) en ${pct(refuting, mixedTransitions.length)} (n=${refuting}).` +
      ` ${mixedTransitions.length < 10 ? "⚠ muestra pobre — tomar como indicio, no como cierre." : ""}`,
  );
  L.push(``);
  const ex = mixedTransitions[0]!;
  L.push(`Ejemplo: \`${ex.descA}\` → \`${ex.descB}\` (${ex.disc}, zona alta Z${ex.highRank} ${(ex.highRatio >= 1 ? "+" : "")}${((ex.highRatio - 1) * 100).toFixed(0)}%, sostén Z${ex.sustainRank} ${(ex.sustainRatio >= 1 ? "+" : "")}${((ex.sustainRatio - 1) * 100).toFixed(0)}%).`);
  L.push(``);
  return L;
}

/* ========================================================================== */
/* 8. P3 — Frecuencia por dureza (fronteras naturales, k-means 1D)           */
/* ========================================================================== */

/** k-means 1D determinista (init por cuantiles — sin RNG, reproducible). */
function kmeans1D(values: number[], k: number, maxIter = 200): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const centroids: number[] = [];
  for (let i = 0; i < k; i++) {
    const q = (i + 0.5) / k;
    centroids.push(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!);
  }
  for (let iter = 0; iter < maxIter; iter++) {
    const sums = new Array<number>(k).fill(0);
    const counts = new Array<number>(k).fill(0);
    for (const v of values) {
      let bestI = 0;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = 0; i < k; i++) {
        const d = Math.abs(v - centroids[i]!);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      sums[bestI]! += v;
      counts[bestI]! += 1;
    }
    let changed = false;
    for (let i = 0; i < k; i++) {
      if (counts[i] === 0) continue;
      const nc = sums[i]! / counts[i]!;
      if (Math.abs(nc - centroids[i]!) > 1e-9) changed = true;
      centroids[i] = nc;
    }
    if (!changed) break;
  }
  return [...new Set(centroids)].sort((a, b) => a - b);
}

function boundariesFromCentroids(centroids: number[]): number[] {
  const b: number[] = [];
  for (let i = 0; i < centroids.length - 1; i++) b.push((centroids[i]! + centroids[i + 1]!) / 2);
  return b;
}

function tierOf(hardness: number, boundaries: number[]): number {
  let tier = 1;
  for (const b of boundaries) {
    if (hardness > b) tier++;
    else break;
  }
  return tier;
}

function buildQ3Section(rows: MeasuredRow[]): string[] {
  const L: string[] = [];
  const measurable = rows.filter((r) => r.metrics.measurable);
  const hardnessValues = measurable.map((r) => r.metrics.hardness);

  const spanMs = Math.max(...rows.map((r) => r.dayMs)) - Math.min(...rows.map((r) => r.dayMs));
  const spanYears = spanMs / (365.25 * DAY_MS);

  const K = 5;
  const centroids = kmeans1D(hardnessValues, K);
  const boundaries = boundariesFromCentroids(centroids);
  const nTiers = centroids.length;

  L.push(`## 3. Frecuencia por dureza — las fronteras que calibran las palabras`, ``);
  L.push(
    `Sobre **${measurable.length}** prescripciones medibles (de ${rows.length}, ${pct(measurable.length, rows.length)})` +
      ` en **${spanYears.toFixed(2)} años** de calendario. Fronteras naturales (k-means 1D sobre la dureza 0-1,` +
      ` k=${K}, init determinista por cuantiles — sin aleatoriedad):`,
    ``,
  );
  L.push(`| Tramo | Dureza (rango) | Peldaño-coach equiv. (1-10) |`, `|---|---|---|`);
  for (let t = 1; t <= nTiers; t++) {
    const lo = t === 1 ? 0 : boundaries[t - 2]!;
    const hi = t === nTiers ? 1 : boundaries[t - 1]!;
    const rungLo = hardnessToRung(lo);
    const rungHi = hardnessToRung(hi);
    L.push(`| ${t} | ${lo.toFixed(2)} – ${hi.toFixed(2)} | ~${rungLo}-${rungHi} |`);
  }
  L.push(``);

  L.push(`### Reparto por tramo y disciplina (veces/año)`, ``);
  const byDiscTier = new Map<string, number>();
  const byDisc = new Map<DisciplineCode, number>();
  for (const r of measurable) {
    const t = tierOf(r.metrics.hardness, boundaries);
    byDiscTier.set(`${r.disc}|${t}`, (byDiscTier.get(`${r.disc}|${t}`) ?? 0) + 1);
    byDisc.set(r.disc, (byDisc.get(r.disc) ?? 0) + 1);
  }
  const discList: DisciplineCode[] = ["natacion", "ciclismo", "carrera"];
  L.push(`| Tramo | ${discList.join(" | ")} | Total | veces/año (total) |`);
  L.push(`|---|${discList.map(() => "---").join("|")}|---|---|`);
  for (let t = 1; t <= nTiers; t++) {
    const perDisc = discList.map((d) => byDiscTier.get(`${d}|${t}`) ?? 0);
    const total = perDisc.reduce((s, x) => s + x, 0);
    L.push(`| ${t} | ${perDisc.join(" | ")} | ${total} | ${(total / spanYears).toFixed(1)} |`);
  }
  L.push(``);

  L.push(`### Lo más duro de cada coordenada (disciplina × zona) — veces al año`, ``);
  const byCoord = new Map<string, MeasuredRow[]>();
  for (const r of measurable) {
    if (!r.targetZone) continue;
    const k = `${r.disc}|${r.targetZone}`;
    const list = byCoord.get(k) ?? [];
    list.push(r);
    byCoord.set(k, list);
  }
  L.push(`| Disciplina | Zona | n total | n tramo ${nTiers} (el más duro) | veces/año |`, `|---|---|---|---|---|`);
  const topTierRates: number[] = [];
  for (const k of [...byCoord.keys()].sort((a, b) => a.localeCompare(b))) {
    const [disc, zone] = k.split("|") as [DisciplineCode, string];
    const list = byCoord.get(k)!;
    const topTier = list.filter((r) => tierOf(r.metrics.hardness, boundaries) === nTiers).length;
    const rate = topTier / spanYears;
    if (list.length >= 5) topTierRates.push(rate);
    const warn = list.length < 5 ? " ⚠" : "";
    L.push(`| ${disc} | ${zone}${warn} | ${list.length} | ${topTier} | ${rate.toFixed(1)} |`);
  }
  L.push(``);
  const medianRate = median(topTierRates);
  L.push(
    `El peldaño más duro de una coordenada concreta aparece, en el histórico real, una mediana de` +
      ` **${Number.isFinite(medianRate) ? medianRate.toFixed(1) : "n/d"} veces al año** en las coordenadas con muestra suficiente` +
      ` (n≥5, ${topTierRates.length} coordenadas; ver tabla para el detalle por disciplina/zona) — cuantifica lo que el` +
      ` coach describe como "eso se hará poco".`,
  );
  L.push(``);
  return L;
}

/* ========================================================================== */
/* 9. P4 — Las 56 celdas planas de BD × escaleras reales del histórico      */
/* ========================================================================== */

interface FlatBlockRow {
  id: number;
  disc: DisciplineCode;
  zone: string;
  obj: string;
  levelN: number;
  nRungs: number;
  firstDesc: string;
  lastDesc: string;
}

/**
 * Snapshot de los 56 `workout_blocks` con progression_mechanic='plana' AND
 * hardness_span=0, capturado el 2026-08-02 vía MCP Supabase (proyecto
 * nlxoxzvtykvjuzbwkubs, SOLO SELECT — no se escribió nada). Para refrescar:
 *
 *   select wb.id, d.code as disc, z.code as zone, o.code as obj, al.n as level_n,
 *          (select count(*) from workouts w where w.block_id = wb.id) as n_rungs,
 *          (select w1.description from workouts w1 where w1.block_id = wb.id
 *             order by w1.variation_index asc limit 1) as first_desc,
 *          (select w2.description from workouts w2 where w2.block_id = wb.id
 *             order by w2.variation_index desc limit 1) as last_desc
 *   from workout_blocks wb
 *   join disciplines d on d.id = wb.discipline_id
 *   join zones z on z.id = wb.zone_id
 *   join objectives o on o.id = wb.objective_id
 *   join athlete_levels al on al.id = wb.level_id
 *   where wb.progression_mechanic = 'plana' and wb.hardness_span = 0
 *   order by d.code, z.code, o.code, al.n;
 */
const FLAT_BLOCKS_SNAPSHOT: FlatBlockRow[] = [
  { id: 8, disc: "carrera", zone: "Z3", obj: "desarrollo_activar", levelN: 8, nRungs: 10, firstDesc: "24x800Z3 r=25\"Z1", lastDesc: "19000Z3" },
  { id: 18, disc: "carrera", zone: "Z3", obj: "mantenimiento", levelN: 8, nRungs: 10, firstDesc: "18x500Z3 r=20\"Z1", lastDesc: "9000Z3" },
  { id: 33, disc: "carrera", zone: "Z4", obj: "desarrollo_habilidad", levelN: 1, nRungs: 10, firstDesc: "8x500Z4 r=1’", lastDesc: "4000Z4" },
  { id: 34, disc: "carrera", zone: "Z4", obj: "desarrollo_habilidad", levelN: 2, nRungs: 10, firstDesc: "8x500Z4 r=1’", lastDesc: "4000Z4" },
  { id: 39, disc: "carrera", zone: "Z4", obj: "desarrollo_habilidad", levelN: 7, nRungs: 10, firstDesc: "11x1000Z4 r=1’30\"", lastDesc: "11000Z4" },
  { id: 40, disc: "carrera", zone: "Z4", obj: "desarrollo_habilidad", levelN: 8, nRungs: 10, firstDesc: "8", lastDesc: "13000Z4" },
  { id: 41, disc: "carrera", zone: "Z4", obj: "desarrollo_habilidad", levelN: 9, nRungs: 10, firstDesc: "15x1000Z4 r=1’30\"", lastDesc: "15000Z4" },
  { id: 42, disc: "carrera", zone: "Z4", obj: "desarrollo_habilidad", levelN: 10, nRungs: 10, firstDesc: "16x1000Z4 r=1’30\"", lastDesc: "16000 Z4" },
  { id: 88, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 4, nRungs: 10, firstDesc: "3x(4x400Z5 r=1’)r=5’Z1", lastDesc: "5x1000Z5 R=3’" },
  { id: 89, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 5, nRungs: 10, firstDesc: "3x(5x400Z5 r=1’)r=5’Z1", lastDesc: "6x1000Z5 R=3’" },
  { id: 90, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 6, nRungs: 10, firstDesc: "3x(5x400Z5 r=1’)r=5’Z1", lastDesc: "7x1000Z5 R=3’" },
  { id: 91, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 7, nRungs: 10, firstDesc: "3x(5x400Z5 r=1’)r=5’Z1", lastDesc: "7x1000Z5 R=3’" },
  { id: 92, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 8, nRungs: 10, firstDesc: "3x(6x400Z5 r=1’)r=5’Z1", lastDesc: "8x1000Z5 R=3’" },
  { id: 93, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 9, nRungs: 10, firstDesc: "3x(6x500Z5 r=1’)r=5’Z1", lastDesc: "9x1000Z5 R=3’" },
  { id: 94, disc: "carrera", zone: "Z5", obj: "desarrollo_activar", levelN: 10, nRungs: 10, firstDesc: "3x(6x500Z5 r=1’)r=5’Z1", lastDesc: "10x1000Z5 R=3’" },
  { id: 175, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 1, nRungs: 10, firstDesc: "3x(3x200Z6 r=30\"Z1)R=5’Z1", lastDesc: "5x300Z6 r=1’ Z1" },
  { id: 176, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 2, nRungs: 10, firstDesc: "3x(4x200Z6 r=30\"Z1)R=5’Z1", lastDesc: "7x300Z6 r=1’ Z1" },
  { id: 177, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 3, nRungs: 10, firstDesc: "3x(4x200Z6 r=30\"Z1)R=5’Z1", lastDesc: "9x300Z6 r=1’ Z1" },
  { id: 178, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 4, nRungs: 10, firstDesc: "3x(5x200Z6 r=30\"Z1)R=5’Z1", lastDesc: "10x300Z6 r=1’ Z1" },
  { id: 179, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 5, nRungs: 10, firstDesc: "3x(6x200Z6 r=30\"Z1)R=5’Z1", lastDesc: "12x300Z6 r=1’ Z1" },
  { id: 180, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 6, nRungs: 10, firstDesc: "3x(7x200Z6 r=20\"Z1)R=5’Z1", lastDesc: "11x400Z6 r=1’Z1" },
  { id: 181, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 7, nRungs: 10, firstDesc: "3x(7x200Z6 r=20\"Z1)R=5’Z1", lastDesc: "12x400Z6 r=1’Z1" },
  { id: 182, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 8, nRungs: 10, firstDesc: "3x(8x200Z6 r=20\"Z1)R=5’Z1", lastDesc: "13x400Z6 r=1’Z1" },
  { id: 183, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 9, nRungs: 10, firstDesc: "3x(9x200Z6 r=20\"Z1)R=5’Z1", lastDesc: "14x400Z6 r=1’Z1" },
  { id: 184, disc: "carrera", zone: "Z6", obj: "desarrollo_activar", levelN: 10, nRungs: 10, firstDesc: "3x(10x200Z6 r=20\"Z1)R=5’Z1", lastDesc: "15x400Z6 r=1’Z1" },
  { id: 291, disc: "carrera", zone: "Z8", obj: "desarrollo_generico", levelN: 7, nRungs: 9, firstDesc: "2x(3x100Z8 r=2’)R=5’Z1", lastDesc: "2x300Z8 R=6’" },
  { id: 292, disc: "carrera", zone: "Z8", obj: "desarrollo_generico", levelN: 8, nRungs: 10, firstDesc: "2x(4x100Z8 r=2’)R=5’Z1", lastDesc: "2x400Z8 R=7’" },
  { id: 293, disc: "carrera", zone: "Z8", obj: "desarrollo_generico", levelN: 9, nRungs: 10, firstDesc: "2x(4x100Z8 r=2’)R=5’Z1", lastDesc: "2x400Z8 R=7’" },
  { id: 294, disc: "carrera", zone: "Z8", obj: "desarrollo_generico", levelN: 10, nRungs: 10, firstDesc: "2x(5x100Z8 r=2’)R=5’Z1", lastDesc: "2x500Z8 R=8’" },
  { id: 21, disc: "ciclismo", zone: "Z4", obj: "desarrollo_activar", levelN: 10, nRungs: 10, firstDesc: "6x8’ PZ4, subiendo puerto", lastDesc: "60’ PZ4, subiendo puerto" },
  { id: 524, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 1, nRungs: 2, firstDesc: "6x100Z3 c/2'", lastDesc: "6x100Z3 c/2'" },
  { id: 525, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 2, nRungs: 2, firstDesc: "7x100Z3 c/1'50\"", lastDesc: "7x100Z3 c/1'50\"" },
  { id: 512, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 3, nRungs: 2, firstDesc: "crol", lastDesc: "crol" },
  { id: 526, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 4, nRungs: 2, firstDesc: "9x100Z3 c/1'40\"", lastDesc: "9x100Z3 c/1'40\"" },
  { id: 527, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 5, nRungs: 2, firstDesc: "10x100Z3 c/1'35\"", lastDesc: "10x100Z3 c/1'35\"" },
  { id: 528, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 6, nRungs: 2, firstDesc: "10x100Z3 c/1'30\"", lastDesc: "10x100Z3 c/1'30\"" },
  { id: 529, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 7, nRungs: 2, firstDesc: "11x100Z3 c/1'20\"", lastDesc: "11x100Z3 c/1'20\"" },
  { id: 530, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 8, nRungs: 2, firstDesc: "12x100Z3 c/1'15\"", lastDesc: "12x100Z3 c/1'15\"" },
  { id: 531, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 9, nRungs: 2, firstDesc: "13x100Z3 c/1'10\"", lastDesc: "13x100Z3 c/1'10\"" },
  { id: 532, disc: "natacion", zone: "Z3", obj: "desarrollo_activar", levelN: 10, nRungs: 2, firstDesc: "14x100Z3 c/1'5\"", lastDesc: "14x100Z3 c/1'5\"" },
  { id: 125, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 1, nRungs: 10, firstDesc: "6x50/30\" Z6", lastDesc: "4x150/60\"Z6 + 4x100/45\"Z6 + 4x50/30\"Z6" },
  { id: 126, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 2, nRungs: 10, firstDesc: "6x50/30\" Z6", lastDesc: "4x150/60\"Z6 + 4x100/45\"Z6 + 4x50/30\"Z6" },
  { id: 127, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 3, nRungs: 10, firstDesc: "6x50/30\" Z6", lastDesc: "4x150/60\"Z6 + 4x100/45\"Z6 + 4x50/30\"Z6" },
  { id: 128, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 4, nRungs: 10, firstDesc: "8x50/30\" Z6", lastDesc: "6x150/60\"Z6" },
  { id: 129, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 5, nRungs: 10, firstDesc: "8x50/30\" Z6", lastDesc: "6x150/60\"Z6" },
  { id: 130, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 6, nRungs: 10, firstDesc: "10x50/30\" Z6", lastDesc: "7x150/60\"Z6" },
  { id: 131, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 7, nRungs: 10, firstDesc: "10x50/30\" Z6", lastDesc: "7x150/60\"Z6" },
  { id: 132, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 8, nRungs: 10, firstDesc: "14x50/30\" Z6", lastDesc: "7x200/90\"Z6" },
  { id: 133, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 9, nRungs: 10, firstDesc: "14x50/30\" Z6", lastDesc: "7x200/90\"Z6" },
  { id: 134, disc: "natacion", zone: "Z6", obj: "desarrollo_progresion", levelN: 10, nRungs: 10, firstDesc: "14x50/30\" Z6", lastDesc: "7x200/90\"Z6" },
  { id: 261, disc: "natacion", zone: "Z8", obj: "mantenimiento", levelN: 5, nRungs: 3, firstDesc: "6x25 c/1’", lastDesc: "3x75 c/3 Z8" },
  { id: 262, disc: "natacion", zone: "Z8", obj: "mantenimiento", levelN: 6, nRungs: 3, firstDesc: "6x25 c/1’", lastDesc: "3x75 c/3 Z8" },
  { id: 263, disc: "natacion", zone: "Z8", obj: "mantenimiento", levelN: 7, nRungs: 3, firstDesc: "6x25 c/1’", lastDesc: "3x75 c/3 Z8" },
  { id: 264, disc: "natacion", zone: "Z8", obj: "mantenimiento", levelN: 8, nRungs: 3, firstDesc: "6x25 c/1’", lastDesc: "3x75 c/3 Z8" },
  { id: 265, disc: "natacion", zone: "Z8", obj: "mantenimiento", levelN: 9, nRungs: 3, firstDesc: "8x25 c/1’", lastDesc: "3x75 c/2:45 Z8" },
  { id: 266, disc: "natacion", zone: "Z8", obj: "mantenimiento", levelN: 10, nRungs: 3, firstDesc: "8x25 c/1’", lastDesc: "3x75 c/2:45 Z8" },
];

interface CoordCells {
  disc: DisciplineCode;
  zone: string;
  cells: FlatBlockRow[];
}

function groupFlatByCoordinate(): CoordCells[] {
  const map = new Map<string, CoordCells>();
  for (const b of FLAT_BLOCKS_SNAPSHOT) {
    const k = `${b.disc}|${b.zone}`;
    const entry = map.get(k) ?? { disc: b.disc, zone: b.zone, cells: [] };
    entry.cells.push(b);
    map.set(k, entry);
  }
  return [...map.values()];
}

/** Diagnóstico honesto: ¿la "planitud" de la celda es texto idéntico, o dos textos distintos que igualmente miden plano? */
/**
 * ¿La dureza 1.00 es real o un PUNTO CIEGO de measureHardness? Descubierto al
 * diagnosticar estas 56 celdas: cuando la sesión es distance-dominant (nado,
 * o carrera con series por metros) y el descanso viene declarado en TIEMPO
 * (`r=25"Z1`, `R=5'Z1`), `dominantUnit()` elige "m" y las hojas de `rest` (que
 * solo llevan `duration_s`, no `distance_m`) valen 0 en esa unidad — NUNCA se
 * empujan a la lista de tramos de `flatten()`. Sin un tramo de descanso que
 * corte la racha, todas las repeticiones se funden en UN solo tramo continuo:
 * `pieces=1`, `continuity=1`, `recovery_amount=0` → `density=1`, `hardness=1`.
 * Una sesión de 24 repeticiones de 800 m con descanso de 25″ mide EXACTAMENTE
 * igual que un continuo de 19.200 m — aunque una es fragmentada y la otra no.
 * Esto no es un fallo de esta pregunta 4: es un hueco de `measureHardness`
 * (lib/workouts/hardness.ts) que probablemente explica una parte de las 56
 * celdas "planas" — no porque el coach no progrese, sino porque la métrica no
 * puede verlo en esta notación concreta.
 */
function looksLikeUnitBlindSpot(desc: string, m: HardnessMetrics): boolean {
  const hasTimeRecoveryMarker = /[rR]['’]?\s*[=:]\s*\d+\s*['’"]/.test(desc);
  return m.unit === "m" && m.density > 0.99 && m.continuity > 0.99 && hasTimeRecoveryMarker;
}

function diagnoseFlatness(cell: FlatBlockRow): string {
  if (cell.firstDesc === cell.lastDesc) return "texto idéntico (bajo-sembrado, ver n_rungs)";
  const pFirst = parseWorkoutDescription(cell.firstDesc, cell.disc);
  const pLast = parseWorkoutDescription(cell.lastDesc, cell.disc);
  const mFirst = measureHardness(pFirst.structure);
  const mLast = measureHardness(pLast.structure);
  if (!mFirst.measurable || !mLast.measurable) return "texto distinto, no medible (parser no llega)";

  if (looksLikeUnitBlindSpot(cell.firstDesc, mFirst) || looksLikeUnitBlindSpot(cell.lastDesc, mLast)) {
    return `dureza 1.00 SOSPECHOSA — punto ciego de unidad mixta (ver Anexo): probablemente SÍ progresaba y no se detectó`;
  }
  const dHardness = Math.abs(mLast.hardness - mFirst.hardness);
  if (dHardness < 0.05) return `texto distinto, dureza igual (${mFirst.hardness.toFixed(2)}→${mLast.hardness.toFixed(2)}) — plana confirmada`;
  return `texto distinto y dureza SÍ cambia (${mFirst.hardness.toFixed(2)}→${mLast.hardness.toFixed(2)}) — posible artefacto de medida, revisar a mano`;
}

/**
 * Recuento YA VALIDADO de escaleras reales por (disciplina, zona) —
 * progresiones.md §2.4, tabla "Disciplina × zona" (44 escaleras con
 * progresión verificada a mano). Se usa como referencia de fondo porque la
 * redetección de ESTE script infravalora sistemáticamente la disciplina
 * carrera/natación: `dominantZone` de una cadena depende de que al menos un
 * miembro resuelva `targetZone`, y el patrón dominante de fallo de parseo
 * (§0 — "múltiples bloques sin separador '+'") deja a la mayoría de sesiones
 * de carrera/natación SIN zona resoluble aunque sí formen parte de una
 * escalera real. El propio análisis de julio no dependía del parser
 * (contaba zonas citadas directamente en el texto), así que su recuento por
 * coordenada es más fiable que el mío para ESTA pregunta concreta.
 */
/**
 * Ejemplo literal citado directamente de progresiones.md §2 (los G-códigos
 * son los suyos) para las coordenadas donde mi propia redetección no
 * encuentra una cadena concreta pero el recuento validado sí dice que hay
 * material. Solo se rellena donde el encabezado de esa sección coincide sin
 * ambigüedad con la coordenada.
 */
const KNOWN_ESCALERA_EXAMPLE: Record<string, string> = {
  "carrera|Z3": "G17 · tempo · 6 peldaños · 2025-03-26→2025-05-04",
  "carrera|Z4": "G18 · umbral · 8 peldaños · 2024-08-01→2024-10-03",
  "carrera|Z5": "G22 · bloque Z5/Z6 · 13 peldaños · 2025-01-08→2025-03-21",
  "carrera|Z6": "G27 · VO2max en cuesta · 3 peldaños · 2024-07-30→2024-08-13",
  "ciclismo|Z4": "G02 · pirámide · 3 peldaños · 2024-09-25→2024-10-09",
  "natacion|Z3": "G36 · 3 peldaños · 2024-07-30→2024-08-13",
  "natacion|Z6": "G42 · 5 peldaños · 2024-09-14→2024-10-10",
  "natacion|Z8": "G44 (mixto Z4+Z8) · 3 peldaños · 2025-12-23→2026-01-08",
};

const KNOWN_ESCALERAS_BY_COORD: Record<string, number> = {
  "carrera|Z1": 4, // Run Z1/Z2 en progresiones.md (columna conjunta)
  "carrera|Z2": 4,
  "carrera|Z3": 2,
  "carrera|Z4": 3,
  "carrera|Z5": 6,
  "carrera|Z6": 7,
  "carrera|Z7": 0,
  "carrera|Z8": 0,
  "ciclismo|Z3": 1,
  "ciclismo|Z4": 4,
  "ciclismo|Z5": 3,
  "ciclismo|Z6": 2,
  "ciclismo|Z7": 1,
  "ciclismo|Z8": 1,
  "natacion|Z1": 4,
  "natacion|Z2": 4,
  "natacion|Z3": 3,
  "natacion|Z4": 4,
  "natacion|Z6": 2,
  "natacion|Z8": 1,
};

interface CoordVerdict {
  disc: DisciplineCode;
  zone: string;
  nCells: number;
  nUnderSeeded: number;
  nEscalerasReales: number;
  fuenteRecuento: "redetección propia" | "progresiones.md §2.4";
  bestChain: ClassifiedChain | null;
  citedExample: string | null;
  priority: number;
  note: string;
}

function crossReferenceQ4(chains: ClassifiedChain[]): CoordVerdict[] {
  const chainsByCoord = new Map<string, ClassifiedChain[]>();
  for (const c of chains) {
    if (c.kind !== "escalera" || !c.dominantZone) continue;
    const k = `${c.disc}|${c.dominantZone}`;
    const list = chainsByCoord.get(k) ?? [];
    list.push(c);
    chainsByCoord.set(k, list);
  }

  const coords = groupFlatByCoordinate();
  const verdicts: CoordVerdict[] = coords.map((coord) => {
    const k = `${coord.disc}|${coord.zone}`;
    const realChains = chainsByCoord.get(k) ?? [];
    const nUnderSeeded = coord.cells.filter((c) => c.nRungs < 10).length;
    const bestChain = realChains.length > 0 ? [...realChains].sort((a, b) => b.members.length - a.members.length)[0]! : null;

    const known = KNOWN_ESCALERAS_BY_COORD[k] ?? 0;
    const nEscalerasReales = Math.max(realChains.length, known);
    const fuenteRecuento: CoordVerdict["fuenteRecuento"] = known > realChains.length ? "progresiones.md §2.4" : "redetección propia";

    let priority: number;
    if (nEscalerasReales === 0) priority = 3; // sin cobertura: gap real
    else if (nUnderSeeded > 0) priority = 0; // urgente + fácil
    else priority = 1; // vale la pena pero no urgente

    const note = diagnoseFlatness(coord.cells[Math.floor(coord.cells.length / 2)]!);
    const citedExample = bestChain ? null : (KNOWN_ESCALERA_EXAMPLE[k] ?? null);

    return { disc: coord.disc, zone: coord.zone, nCells: coord.cells.length, nUnderSeeded, nEscalerasReales, fuenteRecuento, bestChain, citedExample, priority, note };
  });

  return verdicts.sort((a, b) => a.priority - b.priority || b.nEscalerasReales - a.nEscalerasReales);
}

function buildQ4Section(chains: ClassifiedChain[]): string[] {
  const L: string[] = [];
  const verdicts = crossReferenceQ4(chains);
  const totalCells = FLAT_BLOCKS_SNAPSHOT.length;
  const totalUnder = FLAT_BLOCKS_SNAPSHOT.filter((b) => b.nRungs < 10).length;

  L.push(`## 4. Las 56 celdas planas — ¿cuáles tienen progresión real disponible?`, ``);
  L.push(
    `**${totalCells}** \`workout_blocks\` con \`progression_mechanic='plana'\` y \`hardness_span=0\` (snapshot BD` +
      ` 2026-08-02, SQL de refresco en el comentario del código). De ellas, **${totalUnder}** tienen MENOS de 10 filas` +
      ` (bajo-sembradas: 2-3 peldaños en vez de 10, no solo "planas" sino incompletas) — un problema distinto y más` +
      ` urgente que la falta de progresión. Se agrupan en **${verdicts.length} coordenadas** (disciplina × zona);` +
      ` el nivel de atleta (N1-N10) no cambia la respuesta, así que se reporta por coordenada.`,
    ``,
  );
  L.push(
    `| Prioridad | Disciplina | Zona | celdas planas | bajo-sembradas | escaleras reales | fuente del recuento | mejor candidata | diagnóstico |`,
    `|---|---|---|---|---|---|---|---|---|`,
  );
  for (const v of verdicts) {
    const prioLabel = v.priority === 0 ? "1 · urgente" : v.priority === 1 ? "2 · vale la pena" : "3 · SIN COBERTURA";
    const best = v.bestChain
      ? `${v.bestChain.members.length} peldaños, ${v.bestChain.members[0]!.day}→${v.bestChain.members[v.bestChain.members.length - 1]!.day} (redetección propia)`
      : (v.citedExample ?? "—");
    L.push(`| ${prioLabel} | ${v.disc} | ${v.zone} | ${v.nCells} | ${v.nUnderSeeded} | ${v.nEscalerasReales} | ${v.fuenteRecuento} | ${best} | ${v.note} |`);
  }
  L.push(``);

  const blindSpotCoords = verdicts.filter((v) => v.note.includes("SOSPECHOSA"));
  if (blindSpotCoords.length > 0) {
    L.push(
      `**Descubrimiento colateral** — ${blindSpotCoords.length} de las ${verdicts.length} coordenadas (${blindSpotCoords.map((v) => `${v.disc}/${v.zone}`).join(", ")})` +
        ` miden dureza 1.00 en ambos extremos porque \`measureHardness\` tiene un punto ciego: cuando la sesión es` +
        ` dominante en distancia y el descanso viene en TIEMPO (\`r=25"Z1\`, \`R=5'Z1\`), esos tramos de descanso no` +
        ` tienen \`distance_m\` y valen 0 en la unidad elegida — nunca cortan la racha, así que TODAS las repeticiones` +
        ` se funden en un solo tramo continuo (\`pieces=1\`, dureza=1.00 siempre). Una prescripción de 24 repeticiones` +
        ` de 800 m con descanso mide EXACTAMENTE igual que un continuo de 19.200 m. Estas celdas probablemente SÍ` +
        ` progresan de verdad y el \`progression_mechanic='plana'\` de BD es un falso negativo de la métrica, no una` +
        ` ausencia real de progresión — más razón para copiar la escalera real en vez de fiarse de \`hardness_span\`.` +
        ` (Detalle técnico completo en el Anexo; no se ha tocado \`lib/workouts/hardness.ts\` — está fuera del alcance` +
        ` de este informe.)`,
    );
    L.push(``);
  }

  const gaps = verdicts.filter((v) => v.priority === 3);
  const urgent = verdicts.filter((v) => v.priority === 0);
  L.push(`**Lectura para el coach**:`, ``);
  if (urgent.length > 0) {
    L.push(
      `- **Arreglar primero**: ${urgent.map((v) => `${v.disc}/${v.zone} (${v.nCells} celdas, ${v.nUnderSeeded} con solo ${FLAT_BLOCKS_SNAPSHOT.find((b) => b.disc === v.disc && b.zone === v.zone)?.nRungs ?? "?"} filas)`).join("; ")}` +
        ` — están incompletas Y tienen material real que copiar. Doble beneficio.`,
    );
  }
  if (gaps.length > 0) {
    L.push(
      `- **Sin cobertura en el histórico** (no copiar, no hay de dónde): ${gaps.map((v) => `${v.disc}/${v.zone}`).join(", ")}.` +
        ` Estas ${gaps.reduce((s, v) => s + v.nCells, 0)} celdas necesitan otra vía (literatura, o adaptar una zona` +
        ` vecina de la que sí haya escaleras reales) — generarlas desde cero seguiría siendo la única opción hoy.`,
    );
  }
  const rest = verdicts.filter((v) => v.priority === 1);
  if (rest.length > 0) {
    L.push(
      `- **Vale la pena, no urgente** (ya tienen 10 filas, pero copiar la escalera real las haría progresar de verdad):` +
        ` ${rest.map((v) => v.disc + "/" + v.zone).join(", ")}.`,
    );
  }
  L.push(``);
  return L;
}

/* ========================================================================== */
/* main()                                                                     */
/* ========================================================================== */

async function main(): Promise<void> {
  const argPaths = process.argv.slice(2);
  const csvPaths = argPaths.length >= 2 ? argPaths.slice(0, 2) : DEFAULT_CSV_PATHS;

  console.log("═══════════════════════════════════════════════════════════════════");
  console.log("MEDICIÓN DEL HISTÓRICO REAL — scripts/analisis-historico-tp.ts");
  console.log("═══════════════════════════════════════════════════════════════════");
  console.log(`CSV 1: ${csvPaths[0]}`);
  console.log(`CSV 2: ${csvPaths[1]}`);

  const { rows: deduped, rawCount, droppedBadDate } = mergeAndDedupe(csvPaths);
  console.log(`\nFilas crudas: ${rawCount} → únicas tras deduplicar: ${deduped.length} (${droppedBadDate} con fecha inválida descartadas)`);

  const discRows = toDisciplineRows(deduped);
  console.log(`Filas Swim/Bike/Run con descripción no vacía: ${discRows.length}`);

  const measured = measureAll(discRows);
  const coverage = reportParserCoverage(measured);
  console.log(`\nParser: parsed ${pct(coverage.byStatus.parsed, coverage.total)} · partial ${pct(coverage.byStatus.partial, coverage.total)} · unparsed ${pct(coverage.byStatus.unparsed, coverage.total)}`);
  console.log(`Medibles (measureHardness): ${coverage.measurableCount}/${coverage.total} (${pct(coverage.measurableCount, coverage.total)})`);

  const chains = detectChains(measured);
  const classified = classifyChains(chains);
  const escaleras = classified.filter((c) => c.kind === "escalera");
  const repeticiones = classified.filter((c) => c.kind === "repeticion");
  const sesionesCubiertas = classified.reduce((s, c) => s + c.members.length, 0);
  console.log(`\nCadenas >=3 sesiones: ${classified.length} (${escaleras.length} escalera, ${repeticiones.length} repetición) cubriendo ${sesionesCubiertas} sesiones.`);
  console.log(`(Referencia progresiones.md: 74 cadenas totales, 44 escalera + 4 escalera_debil, 369 sesiones — misma fuente, método reimplementado.)`);

  const mechDist = chainMechanicDistribution(classified);
  console.log(`Mecánica dominante de las escaleras redetectadas: ${[...mechDist].map(([k, v]) => `${k}=${v}`).join(" · ") || "n/d"}`);

  const { transitions, dimensionChanges, comparablePairs } = computeTransitions(classified);
  const mixedTransitions = computeMixedTransitions(classified);

  const minDay = deduped.reduce((m, r) => (r.day < m ? r.day : m), deduped[0]!.day);
  const maxDay = deduped.reduce((m, r) => (r.day > m ? r.day : m), deduped[0]!.day);

  /* ── Ensamblado del informe ──────────────────────────────────────────── */
  const L: string[] = [];
  L.push(`# Medición del histórico real (${minDay} → ${maxDay}) — volumen, mixtos, dureza y celdas planas`, ``);
  L.push(
    `> **Qué es este documento.** Construye ENCIMA de` +
      ` [\`progresiones.md\`](./progresiones.md) (que detectó 44 escaleras con una heurística de texto — R1-R6 — sin` +
      ` poder medir cada peldaño). Aquí SÍ se mide: cada prescripción pasa por el parser y el medidor de dureza reales` +
      ` del repo (\`parseWorkoutDescription\`, \`measureHardness\`), y las escaleras se redetectan con el MISMO método` +
      ` (§1 de ese documento) sobre las filas crudas para poder medirlas peldaño a peldaño.`,
    ``,
  );
  L.push(
    `> **PRIVACIDAD.** Del CSV de TrainingPeaks solo se leyeron \`Title\`, \`WorkoutType\`, \`WorkoutDescription\`,` +
      ` \`PlannedDuration\`, \`PlannedDistanceInMeters\`, \`WorkoutDay\`. Ninguna métrica de ejecución ni de salud` +
      ` (pulso, potencia, TSS, RPE, sensaciones, comentarios) se leyó ni aparece aquí. Los CSV de origen no están en` +
      ` el repositorio.`,
    ``,
  );
  L.push(
    `> **Reproducibilidad**: \`npx tsx scripts/analisis-historico-tp.ts [csv1] [csv2]\` regenera este informe. No` +
      ` necesita base de datos — la pregunta 4 usa un snapshot embebido en el script (fecha y SQL de refresco en su` +
      ` comentario).`,
    ``,
  );
  L.push(`---`, ``);
  L.push(`## 0. Cobertura del parser y redetección de escaleras`, ``);
  L.push(...coverage.lines);
  L.push(``);
  L.push(
    `**Redetección de escaleras** (mismo método de progresiones.md §1, sobre las mismas filas — ${deduped.length}` +
      ` únicas tras deduplicar, contra las 1.099 de aquel análisis: la pequeña diferencia es esperable, dos` +
      ` reimplementaciones independientes de una heurística de similitud de texto no coinciden dígito a dígito).` +
      ` Cadenas ≥3 sesiones: **${classified.length}** (${escaleras.length} con variación real ["escalera"],` +
      ` ${repeticiones.length} con la misma sesión repetida ["repetición"]), cubriendo **${sesionesCubiertas}** sesiones.` +
      ` Mecánica dominante de las escaleras (\`classifyProgressionMechanic\`): ${[...mechDist].map(([k, v]) => `**${k}**=${v}`).join(" · ") || "n/d"}.`,
    ``,
  );
  L.push(`---`, ``);
  L.push(...buildQ1Section(transitions, dimensionChanges, comparablePairs));
  L.push(`---`, ``);
  L.push(...buildQ2Section(measured, mixedTransitions));
  L.push(`---`, ``);
  L.push(...buildQ3Section(measured));
  L.push(`---`, ``);
  L.push(...buildQ4Section(classified));
  L.push(`---`, ``);
  L.push(`## Anexo · Límites honestos de este análisis`, ``);
  L.push(
    `- La detección de escaleras es una REIMPLEMENTACIÓN del método de progresiones.md §1, no el script original` +
      ` (no se guardó). Los umbrales (0,72 / 0,58 / 24 días / Jaccard 45-55%) son los documentados; la tokenización` +
      ` exacta puede diferir en el margen.`,
  );
  L.push(
    `- Las preguntas 1 y 2 solo usan transiciones donde AMBOS peldaños son medibles por \`measureHardness\` — el` +
      ` ${pct(coverage.total - coverage.measurableCount, coverage.total)} no medible queda fuera de esas dos preguntas` +
      ` (sigue dentro de la cobertura del parser reportada en §0).`,
  );
  L.push(
    `- \`pieces\`/\`zoneSeconds÷pieces\` como proxy de "repeticiones"/"duración de intervalo" es una aproximación:` +
      ` funciona bien en series limpias (\`8x2'Z4/1'\`) y puede desviarse en estructuras muy irregulares (pirámides,` +
      ` bloques con recuperaciones asimétricas) — mismo aviso de honestidad que progresiones.md §1 sobre su extractor.`,
  );
  L.push(
    `- **Punto ciego de \`measureHardness\` en unidad mixta** (descubierto al diagnosticar la P4, detalle en esa` +
      ` sección): cuando una sesión dominante en distancia declara el descanso en TIEMPO (\`r=25"Z1\`), esos tramos` +
      ` valen 0 en la unidad "m" y nunca cortan la racha — \`pieces\` se colapsa a 1 y \`continuity\`/\`density\`/\`hardness\`` +
      ` se van a 1.00 aunque la sesión esté muy fragmentada. Esto es MUY COMÚN en carrera (series por metros con` +
      ` recuperación en segundos/minutos, ej. \`8x1000Z4 r=1'30"\`), así que: (a) en la P1, el mecanismo "intervalo" puede` +
      ` estar sobre-representado en carrera porque \`pieces\` deja de distinguir "más repeticiones" de "tramo más largo";` +
      ` (b) en la P3, el tramo más duro puede estar sobre-poblado de carrera por el mismo motivo. No se ha corregido` +
      ` \`lib/workouts/hardness.ts\` aquí — es un hallazgo para un ticket aparte, no parte del encargo de este informe.`,
  );
  L.push(`- Todo lo marcado con ⚠ es muestra pobre (n<5): dirección plausible, no cifra para apostar fuerte.`);
  L.push(``);
  L.push(`_Generado por \`scripts/analisis-historico-tp.ts\`._`);

  writeFileSync(REPORT_PATH, L.join("\n"), "utf-8");
  console.log(`\nInforme escrito: ${REPORT_PATH} (${L.length} líneas)`);
  console.log("═══════════════════════════════════════════════════════════════════");
}

main().catch((err) => {
  console.error("\nError fatal:", err);
  process.exit(1);
});
