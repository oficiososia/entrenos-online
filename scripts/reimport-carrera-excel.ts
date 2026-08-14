/**
 * scripts/reimport-carrera-excel.ts — reimportación del catálogo de CARRERA
 * perdido en la importación original, más la limpieza de las réplicas falsas de
 * ciclismo Z5 y las celdas corruptas del Excel.
 *
 * CONTEXTO — ver `docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md`.
 * La fuente de verdad son las hojas POR DISCIPLINA del libro del entrenador
 * (`NATACION` / `CICLISMO` / `CARRERA`), NO la hoja `GENERAL`, que es un recorte
 * al que le faltan cinco columnas de objetivo. La importación original fue fiel
 * en el texto (99,96 % verbatim) pero perdió SEIS COLUMNAS ENTERAS de `CARRERA`:
 * 10 niveles × 10 peldaños cada una = 600 entrenos, alojados en 60 bloques que
 * tampoco existen.
 *
 * Tres fases, todas IDEMPOTENTES (correr dos veces no duplica ni destruye nada):
 *
 *   1. PURGA   ciclismo Z5 · desarrollo_habilidad, niveles N1–N9: 90 workouts
 *              replicados letra por letra del N10 (bloque 83, el único que la
 *              fuente define) + los 9 bloques que los alojan. Un N1 recibía el
 *              entreno de un N10 — falsa diferenciación por nivel. Antes de
 *              borrar comprueba que NADA los referencia; si algo apareciera,
 *              aborta sin escribir.
 *   2. FIX     celdas corruptas del propio Excel que ya están en BD.
 *   3. IMPORT  60 bloques + 600 workouts de carrera, `description` VERBATIM del
 *              Excel (comillas tipográficas incluidas), `source` NULL (el
 *              invariante del proyecto es "source no-nulo = generado"; esto es
 *              material original del coach), `structure` por el parser
 *              determinista del repo.
 *
 * Tras aplicar hay que refrescar las columnas derivadas:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/verify-hardness-metrics.ts
 *
 * USO (por defecto NO escribe — este script crea contenido que el coach revisa):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/reimport-carrera-excel.ts
 *   ... scripts/reimport-carrera-excel.ts --apply
 *
 * Flags:
 *   --apply          escribe de verdad. Sin él, dry-run que solo reporta.
 *   --only=<fases>   lista separada por comas: purge,fix,import. Por defecto las tres.
 *   --xlsx=<ruta>    libro alternativo (por defecto el de la raíz del repo).
 *   --dump=<ruta>    vuelca a JSON lo que leería/insertaría (auditoría).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

/* ────────────────────────────────────────────────────────────────────────────
 * Lector XLSX mínimo, sin dependencias.
 *
 * Un .xlsx es un ZIP de XML. El repo no tiene (ni quiere) una librería de
 * hojas de cálculo para un script de mantenimiento, así que aquí va lo justo:
 * abrir el ZIP con `zlib.inflateRawSync`, resolver el nombre de cada hoja por
 * la relación del workbook, y leer las celdas como TEXTO CRUDO. Deliberadamente
 * NO se interpretan formatos: el catálogo del coach es texto (`3x3’Z4 r=2’Z1`)
 * y lo que importa es conservarlo carácter a carácter.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Descomprime un ZIP en memoria: nombre de entrada -> contenido. */
function readZip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  // End Of Central Directory: firma 0x06054b50, buscando desde el final.
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 0xffff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("No es un ZIP válido (falta el End Of Central Directory)");

  const entryCount = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16); // offset del directorio central

  for (let n = 0; n < entryCount; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Directorio central corrupto");
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);

    // Cabecera local: sus longitudes de nombre/extra pueden diferir de las del
    // directorio central, así que hay que releerlas para localizar los datos.
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compressedSize);
    files.set(name, method === 0 ? Buffer.from(raw) : inflateRawSync(raw));

    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, ent: string) => {
    if (ent.startsWith("#x") || ent.startsWith("#X")) return String.fromCodePoint(parseInt(ent.slice(2), 16));
    if (ent.startsWith("#")) return String.fromCodePoint(parseInt(ent.slice(1), 10));
    return XML_ENTITIES[ent] ?? whole;
  });
}

/** `B12` -> { row: 11, col: 1 } (0-based). */
function decodeCellRef(ref: string): { row: number; col: number } {
  let col = 0;
  let i = 0;
  for (; i < ref.length; i++) {
    const c = ref.charCodeAt(i);
    if (c < 65 || c > 90) break;
    col = col * 26 + (c - 64);
  }
  return { row: parseInt(ref.slice(i), 10) - 1, col: col - 1 };
}

/**
 * Lee una hoja como matriz de strings. Índices [fila][columna], 0-based,
 * huecos rellenados con "". El texto se devuelve TAL CUAL viene del fichero.
 */
function readSheet(xlsxPath: string, sheetName: string): string[][] {
  const zip = readZip(readFileSync(xlsxPath));
  const get = (name: string) => {
    const b = zip.get(name);
    if (!b) throw new Error(`El .xlsx no contiene ${name}`);
    return b.toString("utf8");
  };

  // workbook.xml -> nombre de hoja + r:id ; workbook.xml.rels -> r:id -> fichero
  const workbook = get("xl/workbook.xml");
  const rels = get("xl/_rels/workbook.xml.rels");
  const relTarget = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) relTarget.set(id, target.replace(/^\/?xl\//, "").replace(/^\//, ""));
  }
  let sheetFile: string | undefined;
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]+)"/.exec(m[0])?.[1];
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    if (name && decodeXml(name) === sheetName && rid) sheetFile = relTarget.get(rid);
  }
  if (!sheetFile) throw new Error(`El .xlsx no tiene una hoja llamada ${sheetName}`);

  // OJO con los elementos AUTOCERRADOS (`<c .../>`, `<si/>`, `<t/>`): si el
  // grupo de atributos fuese greedy (`[^>]*`) se comería la barra y la rama
  // `>…</c>` ganaría, tragándose la celda SIGUIENTE entera y desplazando todo.
  // De ahí el `*?` y la alternancia explícita en los tres sitios.
  const CELL_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const SI_RE = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
  const T_RE = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;

  // sharedStrings: un <si> puede traer varios <t> (runs con formato distinto).
  const shared: string[] = [];
  const sharedRaw = zip.get("xl/sharedStrings.xml")?.toString("utf8");
  if (sharedRaw) {
    for (const si of sharedRaw.matchAll(SI_RE)) {
      let text = "";
      for (const t of (si[1] ?? "").matchAll(T_RE)) text += decodeXml(t[1] ?? "");
      shared.push(text);
    }
  }

  const xml = get(`xl/${sheetFile}`);
  const grid: string[][] = [];
  for (const cell of xml.matchAll(CELL_RE)) {
    const attrs = cell[1];
    const body = cell[2] ?? "";
    const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
    if (!ref) continue;
    const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "n";
    let value = "";
    if (type === "s") {
      const idx = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      if (idx != null) value = shared[Number(idx)] ?? "";
    } else if (type === "inlineStr") {
      for (const t of body.matchAll(T_RE)) value += decodeXml(t[1] ?? "");
    } else {
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      if (v != null) value = decodeXml(v);
    }
    const { row, col } = decodeCellRef(ref);
    while (grid.length <= row) grid.push([]);
    const line = grid[row]!;
    while (line.length <= col) line.push("");
    line[col] = value;
  }
  const width = grid.reduce((m, r) => Math.max(m, r.length), 0);
  for (const r of grid) while (r.length < width) r.push("");
  return grid;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Parseo de la hoja del coach
 *
 * Layout (113 filas): fila 0 = zona (se extiende a varias columnas, forward-fill),
 * fila 1 = objetivo, fila 2 = sub-objetivo. Luego 10 bloques de 11 filas: la
 * primera es el marcador de nivel — que ADEMÁS lleva el tiempo-en-zona objetivo
 * de ese nivel por columna — y las 10 siguientes son los peldaños 1..10.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Quita acentos y colapsa espacios, para absorber las erratas de cabecera. */
function normHeader(s: string): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function zoneOf(raw: string): string | null {
  const m = /(?:ZONA|Z)\s*([1-8])/.exec((raw ?? "").toUpperCase());
  return m ? `Z${m[1]}` : null;
}

/**
 * El Excel escribe el objetivo con erratas (`Mantenimineto`, `Desarrollol`,
 * `Desarrolllo`, `Mantenimiento de zona`…) y a veces deja la fila del objetivo
 * en blanco con el sub-objetivo relleno — en ese caso se hereda `Desarrollo`.
 */
function objectiveCode(objRaw: string, subRaw: string): string | null {
  const o = normHeader(objRaw);
  const s = normHeader(subRaw);
  if (s.startsWith("activar")) return "desarrollo_activar";
  if (s.startsWith("habilidad")) return "desarrollo_habilidad";
  if (s.startsWith("progresi")) return "desarrollo_progresion";
  if (o.startsWith("manteni")) return "mantenimiento";
  if (o.startsWith("desarroll")) return "desarrollo_generico";
  return null;
}

interface Volume {
  raw: string;
  seconds: number | null;
  meters: number | null;
}

/** `12’` -> 720 s · `30"` -> 30 s · `2’30` -> 150 s · `5’ +-500metros` -> ambos. */
function parseVolume(raw: string): Volume | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  let t = value.replace(/[’′´`]/g, "'").replace(/[“”″]/g, '"');
  let meters: number | null = null;
  const md = /(\d+)\s*metros/i.exec(t);
  if (md) {
    meters = Number(md[1]);
    t = t.replace(/[+\-~]*\s*\d+\s*metros/i, "").trim();
  }
  let seconds: number | null = null;
  if (t) {
    let m = /^[\s+\-~]*(\d+)\s*"\s*$/.exec(t);
    if (m) seconds = Number(m[1]);
    else if ((m = /^[\s+\-~]*(\d+)\s*'\s*(\d+)?"?\s*$/.exec(t))) seconds = Number(m[1]) * 60 + Number(m[2] ?? 0);
    else if ((m = /^[\s+\-~]*(\d+)\s*$/.exec(t))) seconds = Number(m[1]) * 60;
  }
  if (seconds == null && meters == null) return null;
  return { raw: value, seconds, meters };
}

interface SourceWorkout {
  zone: string;
  objectiveCode: string;
  level: number;
  rung: number;
  text: string;
  /** Fila del Excel 1-based, para poder señalar la celda en el informe. */
  excelRow: number;
  excelCol: number;
  corrected?: { from: string; reason: string };
}

interface SourceBlock {
  zone: string;
  objectiveCode: string;
  level: number;
  volume: Volume | null;
}

/**
 * Celdas del propio Excel que están mal y hay que corregir AL IMPORTAR. Las
 * cinco documentadas en §7.5 y §8 del diff; dos de ellas ya viven en BD (las
 * arregla la fase FIX) y estas cuatro entran con la reimportación.
 *
 * `from` es el valor exacto que debe haber en la celda: si el libro cambia y
 * ya no coincide, el script ABORTA en vez de pisar contenido que no conoce.
 */
interface CellFix {
  zone: string;
  objectiveCode: string;
  level: number;
  rung: number;
  from: string[];
  to: string;
  reason: string;
}

const IMPORT_CELL_FIXES: CellFix[] = [
  {
    zone: "Z4",
    objectiveCode: "desarrollo_progresion",
    level: 6,
    rung: 4,
    // La celda trae el NÚMERO DE NIVEL en vez del entreno. Según el lector,
    // "8" (crudo del fichero) u "8.0" (si algo lo convierte a float).
    from: ["8", "8.0"],
    to: "3x7’Z4 r=3’Z1",
    reason:
      "Celda corrupta (CARRERA fila 63, col 12): contiene el número de nivel. " +
      "`GENERAL` no trae esta columna, así que el valor se recupera por la escalera: " +
      "N6 = 3x4’ / 3x5’ / 3x6’ / ? / 3x8’ / 3x9’ / 3x10’ y N5 = … 3x6’ / 3x7’ / 3x8’ …",
  },
  {
    zone: "Z5",
    objectiveCode: "desarrollo_habilidad",
    level: 6,
    rung: 9,
    from: ["40000Z5 r=5’Z1 +3000Z5"],
    to: "4000Z5 r=5’Z1 +3000Z5",
    reason:
      "Un cero de más (CARRERA fila 68, col 15). La escalera del peldaño 9 es " +
      "2000/2000/2000/3000/3000/4000/4000/2x4000/5000/2x5000.",
  },
  {
    zone: "Z5",
    objectiveCode: "desarrollo_habilidad",
    level: 9,
    rung: 9,
    from: ["50000Z5 r=5’Z1 +4000Z5"],
    to: "5000Z5 r=5’Z1 +4000Z5",
    reason: "Un cero de más (CARRERA fila 101, col 15).",
  },
  {
    zone: "Z5",
    objectiveCode: "desarrollo_habilidad",
    level: 10,
    rung: 9,
    from: ["2x50000Z5 r=5’Z1"],
    to: "2x5000Z5 r=5’Z1",
    reason: "Un cero de más (CARRERA fila 112, col 15).",
  },
];

/** Las seis columnas de CARRERA que nunca llegaron a la base de datos. */
const TARGET_COORDS: Array<{ zone: string; objectiveCode: string }> = [
  { zone: "Z4", objectiveCode: "desarrollo_progresion" },
  { zone: "Z5", objectiveCode: "desarrollo_habilidad" },
  { zone: "Z5", objectiveCode: "desarrollo_progresion" },
  { zone: "Z6", objectiveCode: "desarrollo_habilidad" },
  { zone: "Z6", objectiveCode: "desarrollo_progresion" },
  { zone: "Z7", objectiveCode: "desarrollo_progresion" },
];

function parseCarreraSheet(xlsxPath: string): { workouts: SourceWorkout[]; blocks: SourceBlock[] } {
  const grid = readSheet(xlsxPath, "CARRERA");
  const cell = (r: number, c: number) => (grid[r]?.[c] ?? "").trim();
  const width = grid.reduce((m, r) => Math.max(m, r.length), 0);

  // Fila 0: zona, con forward-fill (la cabecera abarca varias columnas).
  const zones: (string | null)[] = [];
  let current: string | null = null;
  for (let c = 0; c < width; c++) {
    if (c > 0) {
      const z = zoneOf(cell(0, c));
      if (z) current = z;
      zones.push(current);
    } else {
      zones.push(null);
    }
  }

  const cols = new Map<number, { zone: string; objectiveCode: string }>();
  for (let c = 1; c < width; c++) {
    const zone = zones[c];
    if (!zone) continue;
    let objRaw = cell(1, c);
    const subRaw = cell(2, c);
    if (!objRaw && !subRaw) continue;
    if (!objRaw) objRaw = "Desarrollo";
    const code = objectiveCode(objRaw, subRaw);
    if (!code) continue;
    if (!TARGET_COORDS.some((t) => t.zone === zone && t.objectiveCode === code)) continue;
    cols.set(c, { zone, objectiveCode: code });
  }

  const missing = TARGET_COORDS.filter(
    (t) => ![...cols.values()].some((v) => v.zone === t.zone && v.objectiveCode === t.objectiveCode),
  );
  if (missing.length > 0) {
    throw new Error(
      `La hoja CARRERA no trae estas columnas: ${missing.map((m) => `${m.zone}·${m.objectiveCode}`).join(", ")}`,
    );
  }
  if (cols.size !== TARGET_COORDS.length) {
    throw new Error(`Se esperaban ${TARGET_COORDS.length} columnas y se mapearon ${cols.size}`);
  }

  const workouts: SourceWorkout[] = [];
  const blocks: SourceBlock[] = [];
  for (let k = 0; k < 10; k++) {
    const markerRow = 3 + 11 * k;
    const level = k + 1;
    const marker = cell(markerRow, 0);
    const num = /(\d+)/.exec(marker.replace(/nivel/i, "N"));
    if (!num || Number(num[1]) !== level) {
      throw new Error(`Fila ${markerRow + 1}: marcador de nivel "${marker}" no corresponde al nivel ${level}`);
    }
    for (const [c, meta] of cols) {
      blocks.push({ zone: meta.zone, objectiveCode: meta.objectiveCode, level, volume: parseVolume(cell(markerRow, c)) });
      for (let rung = 1; rung <= 10; rung++) {
        const r = markerRow + rung;
        const text = cell(r, c);
        if (!text) continue;
        workouts.push({
          zone: meta.zone,
          objectiveCode: meta.objectiveCode,
          level,
          rung,
          text,
          excelRow: r + 1,
          excelCol: c,
        });
      }
    }
  }

  // Correcciones de celda: exigimos que el valor previo sea el documentado.
  for (const fix of IMPORT_CELL_FIXES) {
    const hit = workouts.find(
      (w) => w.zone === fix.zone && w.objectiveCode === fix.objectiveCode && w.level === fix.level && w.rung === fix.rung,
    );
    if (!hit) {
      throw new Error(
        `Corrección imposible: no hay celda en carrera ${fix.zone}·${fix.objectiveCode} N${fix.level} p${fix.rung}`,
      );
    }
    if (!fix.from.includes(hit.text)) {
      throw new Error(
        `Corrección abortada en carrera ${fix.zone}·${fix.objectiveCode} N${fix.level} p${fix.rung}: ` +
          `la celda dice ${JSON.stringify(hit.text)} y se esperaba una de ${JSON.stringify(fix.from)}. ` +
          "El libro ha cambiado — revisa a mano antes de seguir.",
      );
    }
    hit.corrected = { from: hit.text, reason: fix.reason };
    hit.text = fix.to;
  }

  return { workouts, blocks };
}

/* ────────────────────────────────────────────────────────────────────────────
 * Base de datos
 * ──────────────────────────────────────────────────────────────────────────── */

/** El entrenador. Dueño de los 321 bloques del catálogo original. */
const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";
const DISCIPLINE_CARRERA = 3;
const DISCIPLINE_CODE: DisciplineCode = "carrera";

/** ciclismo Z5 · desarrollo_habilidad: los 9 bloques N1–N9 replicados del N10. */
const PURGE_BLOCK_IDS = [515, 516, 517, 518, 519, 520, 521, 522, 523];

/**
 * Filas YA EN BD con una celda corrupta del Excel. Igual que en las
 * correcciones de importación, `from` blinda contra pisar otra cosa.
 */
const DB_ROW_FIXES = [
  {
    zone: "Z4",
    objectiveCode: "desarrollo_habilidad",
    level: 8,
    rung: 1,
    from: ["8", "8.0"],
    to: '13x1000Z4 r=1’30"',
    reason:
      "Celda corrupta (CARRERA fila 82, col 11): contiene el número de nivel. " +
      "La hoja `GENERAL` sí conserva el valor bueno — es el único caso en todo el " +
      "catálogo donde `GENERAL` gana a las hojas por disciplina.",
  },
];

function buildClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

async function loadZoneIds(db: Db): Promise<Map<string, number>> {
  const { data, error } = await db.from("zones").select("id, code").eq("discipline_id", DISCIPLINE_CARRERA);
  if (error) throw new Error(`leyendo zones: ${error.message}`);
  return new Map((data ?? []).map((z) => [z.code, z.id]));
}

async function loadObjectiveIds(db: Db): Promise<Map<string, number>> {
  const { data, error } = await db.from("objectives").select("id, code");
  if (error) throw new Error(`leyendo objectives: ${error.message}`);
  return new Map((data ?? []).map((o) => [o.code, o.id]));
}

/* ── Fase 1: purga ────────────────────────────────────────────────────────── */

async function phasePurge(db: Db, apply: boolean): Promise<{ workouts: number; blocks: number }> {
  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("FASE 1 · PURGA — ciclismo Z5 · desarrollo_habilidad N1–N9 (réplicas del N10)");
  console.log("───────────────────────────────────────────────────────────────────────");

  const { data: blocks, error: blocksErr } = await db
    .from("workout_blocks")
    .select("id, level_id, zone_volume_seconds")
    .in("id", PURGE_BLOCK_IDS);
  if (blocksErr) throw new Error(`leyendo bloques a purgar: ${blocksErr.message}`);
  if (!blocks || blocks.length === 0) {
    console.log("Nada que purgar: los 9 bloques ya no existen (fase idempotente).");
    return { workouts: 0, blocks: 0 };
  }

  const { data: workouts, error: wErr } = await db
    .from("workouts")
    .select("id, block_id, variation_index, description")
    .in("block_id", PURGE_BLOCK_IDS);
  if (wErr) throw new Error(`leyendo workouts a purgar: ${wErr.message}`);
  const workoutIds = (workouts ?? []).map((w) => w.id);

  console.log(`Bloques encontrados: ${blocks.length} · workouts: ${workoutIds.length}`);

  // Ninguno de estos 9 bloques puede tener `zone_volume_seconds`: la fuente
  // solo define el N10. Si lo tuviera, alguien le ha puesto contenido propio.
  const withVolume = blocks.filter((b) => b.zone_volume_seconds != null);
  if (withVolume.length > 0) {
    throw new Error(
      `ABORTADO: los bloques ${withVolume.map((b) => b.id).join(", ")} tienen zone_volume_seconds. ` +
        "La fuente solo define el N10 — algo ha cambiado. Revisa a mano.",
    );
  }

  // Guardián: nada puede estar usando estas filas.
  const guards: Array<[string, number]> = [];
  const countIn = async (table: string, column: string, ids: number[]) => {
    if (ids.length === 0) return 0;
    const { count, error } = await (db as SupabaseClient)
      .from(table)
      .select("*", { count: "exact", head: true })
      .in(column, ids);
    if (error) throw new Error(`comprobando ${table}.${column}: ${error.message}`);
    return count ?? 0;
  };
  guards.push(["workout_assignments.workout_id", await countIn("workout_assignments", "workout_id", workoutIds)]);
  guards.push(["session_segments.workout_id", await countIn("session_segments", "workout_id", workoutIds)]);
  guards.push(["ai_workout_proposals.workout_id", await countIn("ai_workout_proposals", "workout_id", workoutIds)]);
  guards.push(["workouts.parent_workout_id", await countIn("workouts", "parent_workout_id", workoutIds)]);
  guards.push([
    "ai_assignment_decisions.proposed_block_id",
    await countIn("ai_assignment_decisions", "proposed_block_id", PURGE_BLOCK_IDS),
  ]);
  guards.push([
    "ai_assignment_decisions.final_block_id",
    await countIn("ai_assignment_decisions", "final_block_id", PURGE_BLOCK_IDS),
  ]);
  guards.push(["athlete_goal_events.peak_block_id", await countIn("athlete_goal_events", "peak_block_id", PURGE_BLOCK_IDS)]);
  guards.push(["mesocycles.peak_block_id", await countIn("mesocycles", "peak_block_id", PURGE_BLOCK_IDS)]);
  guards.push([
    "workout_families.canonical_block_id",
    await countIn("workout_families", "canonical_block_id", PURGE_BLOCK_IDS),
  ]);

  for (const [what, n] of guards) console.log(`  ${n === 0 ? "·" : "✗"} ${what}: ${n}`);
  const used = guards.filter(([, n]) => n > 0);
  if (used.length > 0) {
    throw new Error(
      `ABORTADO: hay referencias vivas a lo que ibas a borrar → ${used.map(([w, n]) => `${w}=${n}`).join(", ")}`,
    );
  }

  // Esto sí arrastra (ON DELETE CASCADE) y conviene decirlo en voz alta.
  const cascade = await countIn("workout_variations", "block_id", PURGE_BLOCK_IDS);
  console.log(`  · workout_variations (CASCADE, caché de propagación): ${cascade} filas se irán con los bloques`);

  if (!apply) {
    console.log(`DRY RUN — se borrarían ${workoutIds.length} workouts y ${blocks.length} bloques.`);
    return { workouts: workoutIds.length, blocks: blocks.length };
  }

  const { error: delW } = await db.from("workouts").delete().in("block_id", PURGE_BLOCK_IDS);
  if (delW) throw new Error(`borrando workouts: ${delW.message}`);
  const { error: delB } = await db.from("workout_blocks").delete().in("id", PURGE_BLOCK_IDS);
  if (delB) throw new Error(`borrando bloques: ${delB.message}`);
  console.log(`Borrados ${workoutIds.length} workouts y ${blocks.length} bloques.`);
  return { workouts: workoutIds.length, blocks: blocks.length };
}

/* ── Fase 2: correcciones de filas existentes ─────────────────────────────── */

async function phaseFix(db: Db, apply: boolean): Promise<number> {
  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("FASE 2 · CORRECCIÓN de celdas corruptas que ya están en BD");
  console.log("───────────────────────────────────────────────────────────────────────");

  const zoneIds = await loadZoneIds(db);
  const objectiveIds = await loadObjectiveIds(db);
  let fixed = 0;

  for (const fix of DB_ROW_FIXES) {
    const zoneId = zoneIds.get(fix.zone);
    const objectiveId = objectiveIds.get(fix.objectiveCode);
    if (!zoneId || !objectiveId) throw new Error(`No resuelvo ${fix.zone}/${fix.objectiveCode}`);

    const { data: block, error: bErr } = await db
      .from("workout_blocks")
      .select("id")
      .eq("discipline_id", DISCIPLINE_CARRERA)
      .eq("zone_id", zoneId)
      .eq("objective_id", objectiveId)
      .eq("level_id", fix.level)
      .maybeSingle();
    if (bErr) throw new Error(`buscando bloque a corregir: ${bErr.message}`);
    if (!block) throw new Error(`No existe el bloque carrera ${fix.zone}·${fix.objectiveCode} N${fix.level}`);

    const { data: row, error: rErr } = await db
      .from("workouts")
      .select("id, description")
      .eq("block_id", block.id)
      .eq("variation_index", fix.rung)
      .maybeSingle();
    if (rErr) throw new Error(`buscando fila a corregir: ${rErr.message}`);
    if (!row) throw new Error(`No existe el peldaño ${fix.rung} del bloque ${block.id}`);

    if (row.description === fix.to) {
      console.log(`  · workout ${row.id} ya está corregido (idempotente).`);
      continue;
    }
    if (!fix.from.includes(row.description ?? "")) {
      throw new Error(
        `ABORTADO: workout ${row.id} dice ${JSON.stringify(row.description)} y se esperaba una de ` +
          `${JSON.stringify(fix.from)}. No lo piso.`,
      );
    }

    const parsed = parseWorkoutDescription(fix.to, DISCIPLINE_CODE);
    const structure = parsed.structure && isValidStructure(parsed.structure) ? parsed.structure : null;
    console.log(
      `  ${apply ? "→" : "(dry)"} workout ${row.id} · carrera ${fix.zone}·${fix.objectiveCode} N${fix.level} p${fix.rung}\n` +
        `      antes: ${JSON.stringify(row.description)}\n` +
        `      ahora: ${JSON.stringify(fix.to)}  [${parsed.status}]`,
    );
    if (apply) {
      const { error } = await db
        .from("workouts")
        .update({ description: fix.to, structure: structure as never, structure_status: parsed.status })
        .eq("id", row.id);
      if (error) throw new Error(`corrigiendo workout ${row.id}: ${error.message}`);
    }
    fixed++;
  }
  if (fixed === 0) console.log("Nada que corregir.");
  return fixed;
}

/* ── Fase 3: reimportación ────────────────────────────────────────────────── */

async function phaseImport(
  db: Db,
  apply: boolean,
  xlsxPath: string,
  dumpPath: string | null,
): Promise<{ blocks: number; workouts: number; skipped: number; byStatus: Record<string, number> }> {
  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("FASE 3 · REIMPORTACIÓN de las seis columnas perdidas de CARRERA");
  console.log("───────────────────────────────────────────────────────────────────────");
  console.log(`Fuente: ${xlsxPath} · hoja CARRERA`);

  const { workouts: srcWorkouts, blocks: srcBlocks } = parseCarreraSheet(xlsxPath);
  console.log(`Leídos de la fuente: ${srcBlocks.length} bloques · ${srcWorkouts.length} entrenos`);
  for (const fix of srcWorkouts.filter((w) => w.corrected)) {
    console.log(
      `  corregido al importar · ${fix.zone}·${fix.objectiveCode} N${fix.level} p${fix.rung}: ` +
        `${JSON.stringify(fix.corrected!.from)} → ${JSON.stringify(fix.text)}`,
    );
  }

  const zoneIds = await loadZoneIds(db);
  const objectiveIds = await loadObjectiveIds(db);
  const coordKey = (z: string, o: string, l: number) => `${z}|${o}|${l}`;

  // Bloques ya existentes en las 6 coordenadas (idempotencia a nivel bloque).
  const targetZoneIds = [...new Set(TARGET_COORDS.map((t) => zoneIds.get(t.zone)!))];
  const targetObjIds = [...new Set(TARGET_COORDS.map((t) => objectiveIds.get(t.objectiveCode)!))];
  const { data: existing, error: exErr } = await db
    .from("workout_blocks")
    .select("id, zone_id, objective_id, level_id")
    .eq("discipline_id", DISCIPLINE_CARRERA)
    .in("zone_id", targetZoneIds)
    .in("objective_id", targetObjIds);
  if (exErr) throw new Error(`leyendo bloques existentes: ${exErr.message}`);

  const zoneCodeById = new Map([...zoneIds].map(([code, id]) => [id, code]));
  const objCodeById = new Map([...objectiveIds].map(([code, id]) => [id, code]));
  const blockIdByCoord = new Map<string, number>();
  for (const b of existing ?? []) {
    const z = zoneCodeById.get(b.zone_id);
    const o = objCodeById.get(b.objective_id);
    if (!z || !o) continue;
    if (!TARGET_COORDS.some((t) => t.zone === z && t.objectiveCode === o)) continue;
    blockIdByCoord.set(coordKey(z, o, b.level_id), b.id);
  }
  console.log(`Bloques que ya existían en esas coordenadas: ${blockIdByCoord.size}`);

  // 1) Crear los bloques que falten.
  const blocksToInsert = srcBlocks.filter((b) => !blockIdByCoord.has(coordKey(b.zone, b.objectiveCode, b.level)));
  console.log(`Bloques a crear: ${blocksToInsert.length}`);
  for (const b of blocksToInsert) {
    const v = b.volume;
    console.log(
      `  · carrera ${b.zone}·${b.objectiveCode} N${b.level}` +
        `  zone_volume_seconds=${v?.seconds ?? "NULL"}  zone_volume_meters=${v?.meters ?? "NULL"}` +
        (v ? `  (cabecera: ${JSON.stringify(v.raw)})` : "  (la fuente no da tiempo-en-zona)"),
    );
  }

  if (apply && blocksToInsert.length > 0) {
    const payload = blocksToInsert.map((b) => ({
      discipline_id: DISCIPLINE_CARRERA,
      zone_id: zoneIds.get(b.zone)!,
      objective_id: objectiveIds.get(b.objectiveCode)!,
      level_id: b.level,
      owner_user_id: COACH_USER_ID,
      // NULL como los 321 bloques del coach: solo los creados por IA llevan nombre.
      name: null,
      zone_volume_seconds: b.volume?.seconds ?? null,
      zone_volume_meters: b.volume?.meters ?? null,
      // Estas coordenadas no tienen familia (ningún `workout_families` las cubre),
      // igual que los otros 54 bloques originales sin familia → sin lock de nivel.
      level_locked: false,
    }));
    const { data: inserted, error } = await db.from("workout_blocks").insert(payload).select("id, zone_id, objective_id, level_id");
    if (error) throw new Error(`insertando bloques: ${error.message}`);
    for (const b of inserted ?? []) {
      const z = zoneCodeById.get(b.zone_id)!;
      const o = objCodeById.get(b.objective_id)!;
      blockIdByCoord.set(coordKey(z, o, b.level_id), b.id);
    }
    console.log(`Bloques creados: ${inserted?.length ?? 0}`);
  }

  // 2) Insertar los peldaños que falten (idempotencia por (block_id, variation_index)).
  const blockIds = [...blockIdByCoord.values()];
  const taken = new Set<string>();
  if (blockIds.length > 0) {
    const { data: rows, error } = await db.from("workouts").select("block_id, variation_index").in("block_id", blockIds);
    if (error) throw new Error(`leyendo peldaños existentes: ${error.message}`);
    for (const r of rows ?? []) taken.add(`${r.block_id}|${r.variation_index}`);
  }

  const byStatus: Record<string, number> = { parsed: 0, partial: 0, unparsed: 0 };
  const payload: Array<Record<string, unknown>> = [];
  const audit: Array<Record<string, unknown>> = [];
  let skipped = 0;

  for (const w of srcWorkouts) {
    const blockId = blockIdByCoord.get(coordKey(w.zone, w.objectiveCode, w.level));
    if (blockId == null) {
      if (apply) throw new Error(`Sin bloque para carrera ${w.zone}·${w.objectiveCode} N${w.level}`);
      // dry-run sin bloques creados: solo contamos el parseo.
      const res = parseWorkoutDescription(w.text, DISCIPLINE_CODE);
      byStatus[res.status]++;
      audit.push({ ...w, blockId: null, status: res.status });
      continue;
    }
    if (taken.has(`${blockId}|${w.rung}`)) {
      skipped++;
      continue;
    }
    const res = parseWorkoutDescription(w.text, DISCIPLINE_CODE);
    const structure: WorkoutStructure | null =
      res.structure && isValidStructure(res.structure) ? res.structure : null;
    byStatus[res.status]++;
    payload.push({
      block_id: blockId,
      variation_index: w.rung,
      description: w.text,
      structure,
      structure_status: res.status,
      // `coach_imported`: transcripción LITERAL de su Excel (MD5 verificado,
      // docs/specs/autoria-directa-entrenador/reimportacion-carrera.md §7.4).
      // Antes iba NULL "a propósito", bajo el invariante «source no-nulo =
      // generado». Ese invariante era falso: NULL no distinguía su Excel de
      // los 90 rellenos que sembraron dos migraciones el 2026-06-25.
      source: "coach_imported",
      peldano_locked: false,
    });
    audit.push({ ...w, blockId, status: res.status });
  }

  console.log(`\nPeldaños a insertar: ${payload.length} · ya existentes (saltados): ${skipped}`);
  console.log(`Parseo determinista: ${JSON.stringify(byStatus)}`);

  if (dumpPath) {
    writeFileSync(dumpPath, JSON.stringify({ blocks: srcBlocks, workouts: audit }, null, 1), "utf8");
    console.log(`Volcado de auditoría: ${dumpPath}`);
  }

  if (apply && payload.length > 0) {
    let written = 0;
    for (let i = 0; i < payload.length; i += 200) {
      const batch = payload.slice(i, i + 200);
      const { error } = await db.from("workouts").insert(batch as never);
      if (error) throw new Error(`insertando peldaños (lote ${i}): ${error.message}`);
      written += batch.length;
      process.stdout.write(`\r  insertados ${written}/${payload.length}`);
    }
    process.stdout.write("\n");

    // 3) Targets del bloque, DERIVADOS de la variación base (peldaño 1) — la
    //    misma regla que scripts/backfill-parse-structures.ts. Se hace aquí, y
    //    solo sobre los bloques nuevos, para no re-parsear el catálogo entero.
    //    Todos los bloques del coach tienen uno de los dos poblado; dejarlos a
    //    NULL sería la única excepción del catálogo.
    const baseByBlock = new Map<number, WorkoutStructure>();
    for (const row of payload) {
      if (row.variation_index === 1 && row.structure) {
        baseByBlock.set(row.block_id as number, row.structure as WorkoutStructure);
      }
    }
    let targeted = 0;
    for (const [blockId, structure] of baseByBlock) {
      const s = summarizeWorkload(structure);
      const { error } = await db
        .from("workout_blocks")
        .update({
          target_volume_meters: s.total_distance_m > 0 ? Math.round(s.total_distance_m) : null,
          target_duration_seconds:
            s.total_distance_m === 0 && s.total_duration_s > 0 ? Math.round(s.total_duration_s) : null,
        })
        .eq("id", blockId);
      if (error) throw new Error(`derivando targets del bloque ${blockId}: ${error.message}`);
      targeted++;
    }
    console.log(`Targets derivados del peldaño 1 en ${targeted} bloques.`);
  }

  return { blocks: blocksToInsert.length, workouts: payload.length, skipped, byStatus };
}

/* ────────────────────────────────────────────────────────────────────────── */

async function main() {
  const apply = process.argv.includes("--apply");
  const onlyArg = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
  const phases = new Set((onlyArg ?? "purge,fix,import").split(",").map((s) => s.trim()).filter(Boolean));
  const xlsxPath =
    process.argv.find((a) => a.startsWith("--xlsx="))?.slice("--xlsx=".length) ??
    path.join(process.cwd(), "Biblioteca de entrenamientos.xlsx");
  const dumpPath = process.argv.find((a) => a.startsWith("--dump="))?.slice("--dump=".length) ?? null;

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log(`REIMPORTACIÓN DE CARRERA — modo: ${apply ? "APPLY (escribe)" : "DRY RUN (no escribe nada)"}`);
  console.log(`Fases: ${[...phases].join(", ")}`);
  console.log("═══════════════════════════════════════════════════════════════════════");

  const db = buildClient();

  if (phases.has("purge")) await phasePurge(db, apply);
  if (phases.has("fix")) await phaseFix(db, apply);
  if (phases.has("import")) await phaseImport(db, apply, xlsxPath, dumpPath);

  console.log("\n═══════════════════════════════════════════════════════════════════════");
  if (apply) {
    console.log("HECHO. Ahora refresca las columnas derivadas:");
    console.log("  npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts");
    console.log("  npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/verify-hardness-metrics.ts");
  } else {
    console.log("DRY RUN — nada se ha escrito. Relanza con --apply para aplicar.");
  }
  console.log("═══════════════════════════════════════════════════════════════════════\n");
}

main().catch((err) => {
  console.error("\nError fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
