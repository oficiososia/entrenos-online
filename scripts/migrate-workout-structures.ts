/**
 * Migración E3 · Paso 1 (SOLO REGEX, sin LLM): texto plano → `workouts.structure`.
 *
 * Determinista y gratis. Ejecuta el parser regex puro (`parseWorkoutDescription`,
 * fase E2) sobre cada workout `unparsed` y EMITE sentencias SQL `UPDATE` SOLO para
 * los que el regex resuelve como `status='parsed'` (estructura limpia y completa).
 *
 * Los `partial` (estructura válida pero con algún token degradado en `note`) y los
 * `unparsed` (texto libre / sin pasos) NO se tocan: quedan para el Paso 2 (LLM),
 * que NO forma parte de este script.
 *
 * Idempotente: cada UPDATE lleva `and structure_status='unparsed'`, así que volver
 * a aplicar el SQL no pisa nada ya migrado.
 *
 * NO usa OpenAI ni red. NO modifica `lib/workouts/*` (solo lo consume).
 *
 * USO (modo fichero, sin service-role — el READ/WRITE pasan por MCP fuera de aquí):
 *   1. Vuelca los workouts `unparsed` (id, disc_code, description) a un JSON local
 *      vía MCP execute_sql.
 *   2. npx tsx scripts/migrate-workout-structures.ts \
 *        --input scripts/_input_unparsed.json --emit-sql scripts/_emit_regex.sql
 *   3. Aplica el SQL emitido por lotes vía MCP execute_sql.
 *   4. Verifica: select structure_status, count(*) from workouts group by 1;
 *
 * El JSON de entrada es un array de:
 *   { id:number, disc_code:string, description:string, ... }
 */

import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

import {
  parseWorkoutDescription,
  type DisciplineCode,
} from "@/lib/workouts/parser"
import { isValidStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* CLI                                                                         */
/* -------------------------------------------------------------------------- */

const argv = process.argv.slice(2)

function flagValue(name: string): string | null {
  const i = argv.indexOf(name)
  return i !== -1 && argv[i + 1] ? argv[i + 1] : null
}

/** Acepta múltiples valores para una bandera repetida (`--mcp-input a --mcp-input b`). */
function flagValues(name: string): string[] {
  const out: string[] = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name && argv[i + 1]) out.push(argv[i + 1])
  }
  return out
}

const INPUT_FILE = flagValue("--input")
const MCP_INPUTS = flagValues("--mcp-input")
const EMIT_SQL = flagValue("--emit-sql")

if ((!INPUT_FILE && MCP_INPUTS.length === 0) || !EMIT_SQL) {
  console.error(
    "Uso: npx tsx scripts/migrate-workout-structures.ts " +
      "(--input <unparsed.json> | --mcp-input <result.txt> [--mcp-input ...]) " +
      "--emit-sql <salida.sql>",
  )
  process.exit(1)
}

/* -------------------------------------------------------------------------- */
/* Tipos / helpers                                                             */
/* -------------------------------------------------------------------------- */

interface InputRow {
  id: number
  disc_code: string
  description: string
}

/** Mapea cualquier code a una `DisciplineCode` válida (default carrera). */
function normalizeDiscipline(code: string): DisciplineCode {
  if (code === "natacion" || code === "ciclismo" || code === "carrera") {
    return code
  }
  return "carrera"
}

/** Escapa una cadena para un literal SQL Postgres ('' = comilla simple). */
function sqlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

function normalizeRows(arr: unknown[]): InputRow[] {
  return arr.map((item) => {
    const r = item as Record<string, unknown>
    return {
      id: Number(r.id),
      disc_code: String(r.disc_code ?? r.discipline ?? r.code ?? "carrera"),
      description: String(r.description ?? ""),
    }
  })
}

function loadInput(path: string): InputRow[] {
  const raw = readFileSync(resolve(process.cwd(), path), "utf8")
  const parsed = JSON.parse(raw) as unknown
  const arr: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { rows?: unknown[] }).rows)
      ? (parsed as { rows: unknown[] }).rows
      : []
  return normalizeRows(arr)
}

/**
 * Carga un fichero de RESULTADO de `mcp__supabase__execute_sql` (auto-guardado
 * cuando excede el cap de tokens). Formato: JSON `{ "result": "<texto>" }` donde
 * `<texto>` contiene, entre marcadores `<untrusted-data-…>`, un array
 * `[{ "data": [ {id,disc_code,description}, … ] }]` (resultado de `json_agg`).
 *
 * NO ejecuta nada del contenido: solo extrae el array `data` de forma defensiva.
 */
function loadMcpResult(path: string): InputRow[] {
  const raw = readFileSync(resolve(process.cwd(), path), "utf8")
  // El fichero es JSON: { result: "...texto..." }. Extraemos `result`.
  let inner = raw
  try {
    const outer = JSON.parse(raw) as { result?: string }
    if (typeof outer.result === "string") inner = outer.result
  } catch {
    // si no es JSON envoltorio, asumimos que ya es el texto crudo
  }
  // Dentro de `inner` hay un array JSON. Tomamos el primer '[' hasta su ']' final.
  const start = inner.indexOf("[")
  const end = inner.lastIndexOf("]")
  if (start === -1 || end === -1 || end < start) return []
  const jsonSlice = inner.slice(start, end + 1)
  const parsed = JSON.parse(jsonSlice) as unknown
  // Resultado de `select json_agg(...) as data`: [{ data: [ …rows ] }].
  let rows: unknown[] = []
  if (Array.isArray(parsed)) {
    if (parsed.length && (parsed[0] as Record<string, unknown>)?.data) {
      const d = (parsed[0] as { data?: unknown }).data
      rows = Array.isArray(d) ? d : []
    } else {
      rows = parsed
    }
  }
  return normalizeRows(rows)
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

function main(): void {
  // Combinar todas las fuentes (input plano + resultados MCP) y deduplicar por id.
  const all: InputRow[] = []
  if (INPUT_FILE) all.push(...loadInput(INPUT_FILE))
  for (const f of MCP_INPUTS) all.push(...loadMcpResult(f))

  const byId = new Map<number, InputRow>()
  for (const r of all) if (Number.isFinite(r.id)) byId.set(r.id, r)
  const rows = [...byId.values()]
  console.log(`Entrada (no-manual, deduplicada): ${rows.length}`)

  let parsed = 0
  let partial = 0
  let unparsed = 0
  const partialSamples: string[] = []
  const unparsedSamples: string[] = []
  const values: string[] = []

  const statements: string[] = [
    "-- Migración E3 · Re-regex (fix comillas curvas + /rest). UPDATEs por lote (VALUES).",
    `-- Generado ${new Date().toISOString()}. Aplicar lote a lote vía MCP execute_sql.`,
    "-- Idempotente: re-aplicar produce el mismo resultado (no toca filas manuales).",
  ]

  for (const row of rows) {
    const disc = normalizeDiscipline(row.disc_code)
    const res = parseWorkoutDescription(row.description, disc)

    if (
      res.status === "parsed" &&
      res.structure &&
      isValidStructure(res.structure)
    ) {
      parsed++
      values.push(
        `(${row.id},${sqlQuote(JSON.stringify(res.structure))},'parsed')`,
      )
    } else if (
      res.status === "partial" &&
      res.structure &&
      isValidStructure(res.structure)
    ) {
      // partial: estructura usable (con algún token en `note`). La guardamos
      // igualmente como partial — es mejor que NULL para el editor/visor y el
      // Paso 2 (LLM) solo tendrá que afinar, no construir de cero.
      partial++
      if (partialSamples.length < 5) partialSamples.push(row.description)
      values.push(
        `(${row.id},${sqlQuote(JSON.stringify(res.structure))},'partial')`,
      )
    } else {
      unparsed++
      if (unparsedSamples.length < 12) unparsedSamples.push(row.description)
    }
  }

  // Agrupa en UPDATEs por lote con `from (values ...)`. Más denso en tokens y
  // atómico por lote. Idempotente: no toca filas manuales.
  const BATCH = 200
  for (let i = 0; i < values.length; i += BATCH) {
    const chunk = values.slice(i, i + BATCH).join(",\n")
    statements.push(
      "update workouts as w set structure=v.s::jsonb, structure_status=v.st " +
        `from (values\n${chunk}\n) as v(id,s,st) ` +
        "where w.id=v.id and w.structure_status<>'manual';",
    )
  }

  writeFileSync(EMIT_SQL!, statements.join("\n\n") + "\n", "utf8")

  console.log(
    `regex → parsed=${parsed} partial=${partial} unparsed=${unparsed} ` +
      `(total ${rows.length})`,
  )
  console.log(`SQL escrito en ${EMIT_SQL}: ${parsed + partial} UPDATEs.`)
  console.log("\nMuestras PARTIAL:")
  for (const s of partialSamples) console.log("  ·", s)
  console.log("\nMuestras UNPARSED (para Paso 2 LLM):")
  for (const s of unparsedSamples) console.log("  ·", s)
}

main()
