/**
 * scripts/reparse-workout-structures.ts — re-deriva `workouts.structure` /
 * `structure_status` desde `description` con el parser actual.
 *
 * POR QUÉ OTRO SCRIPT Y NO `backfill-parse-structures.ts` (archivo 2026-10-11-scripts-versionados). Aquel re-parsea
 * TODAS las filas y escribe TODAS sin comparar, incluidas las 90 que el coach
 * editó a mano (`structure_status='manual'`): correrlo hoy borraría ese trabajo
 * y además recalcula los targets de bloque, que es otra cosa. Este solo hace
 * una: refrescar lo DERIVADO, con tres guardas.
 *
 *   1. `description` es la VERDAD y NO se toca jamás. Solo se escriben
 *      `structure` y `structure_status`, que se derivan de ella.
 *   2. Las filas `structure_status='manual'` se SALTAN — son estructuras
 *      escritas a mano, no derivadas de la notación.
 *   3. NUNCA DEGRADA. Medido antes de escribir nada: 409 filas del catálogo
 *      tienen en BD una `structure` que el parser determinista de hoy NO sabe
 *      reproducir — la completó la fase E3 (LLM) o una mano. Ejemplo real:
 *      `4x100/45"Z6 + 8x50/30" zZ6` está entera en BD (con la errata `zZ6`
 *      resuelta a Z6) y el parser solo saca la primera serie. Un re-parseo a
 *      ciegas BORRARÍA esas 409. Así que solo se escribe cuando el estado
 *      recalculado MEJORA (`partial`/`unparsed` → `parsed`) o cuando ambos son
 *      `parsed` y lo que cambia es la estructura (ahí el parser es la
 *      autoridad: las dos son derivaciones limpias de la misma notación).
 *      Todo lo demás se reporta y se deja intacto. `--allow-downgrade` fuerza
 *      el refresco completo, para cuando el coach decida que toca.
 *   4. IDEMPOTENTE: solo escribe las filas cuyo `structure`/`structure_status`
 *      recalculado DIFIERE de lo persistido. Una segunda pasada reporta 0.
 *
 * Copia de seguridad ANTES de escribir: con `--apply` vuelca a JSON todas las
 * columnas de las filas que va a tocar (`--backup=<ruta>`, obligatorio salvo
 * `--no-backup`).
 *
 * Tras aplicar hay que refrescar las columnas derivadas de dureza:
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/verify-hardness-metrics.ts
 *
 * USO (por defecto NO escribe):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/reparse-workout-structures.ts
 *   ... scripts/reparse-workout-structures.ts --apply --backup=<ruta.json>
 *
 * Flags:
 *   --apply             escribe de verdad. Sin él, dry-run que solo reporta.
 *   --backup=<ruta>     JSON con TODAS las columnas de las filas a tocar.
 *   --no-backup         permite `--apply` sin copia (solo si ya la tienes).
 *   --limit=<n>         tope de filas a escribir (para una prueba acotada).
 *   --allow-downgrade   desactiva la guarda 3 y refresca TODO. Peligroso.
 */
import { writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const PAGE_SIZE = 1000;
const WRITE_CONCURRENCY = 25;

const APPLY = process.argv.includes("--apply");
const NO_BACKUP = process.argv.includes("--no-backup");
const ALLOW_DOWNGRADE = process.argv.includes("--allow-downgrade");
const BACKUP_PATH = process.argv.find((a) => a.startsWith("--backup="))?.slice("--backup=".length);
const LIMIT = Number(process.argv.find((a) => a.startsWith("--limit="))?.slice("--limit=".length) ?? "0");

function buildSupabaseClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

async function mapWithConcurrency<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) || 1 }, worker));
}

/** Fila con TODAS las columnas — la copia de seguridad debe poder revertir. */
type FullRow = Record<string, unknown> & {
  id: number;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  workout_blocks?: { disciplines?: { code?: DisciplineCode } } | null;
};

async function fetchAll(supabase: Db): Promise<FullRow[]> {
  const all: FullRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("workouts")
      .select("*, workout_blocks!inner(disciplines!inner(code))")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`leyendo workouts: ${error.message}`);
    const page = (data ?? []) as unknown as FullRow[];
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

/** parsed > partial > unparsed. Lo que no conozcamos, lo más bajo. */
function statusRank(status: string | null | undefined): number {
  return status === "parsed" ? 2 : status === "partial" ? 1 : 0;
}

/**
 * ¿Se puede escribir esta fila sin perder información? Ver la guarda 3 de la
 * cabecera: mejora de estado, o `parsed`→`parsed` (dos derivaciones limpias de
 * la misma notación, manda el parser). Todo lo demás se deja como está.
 */
function isSafeToWrite(persisted: string | null | undefined, next: string): boolean {
  if (ALLOW_DOWNGRADE) return true;
  const from = statusRank(persisted);
  const to = statusRank(next);
  return to > from || (to === 2 && from === 2);
}

/**
 * Igualdad estructural estable frente al orden de claves de Postgres. Ignora
 * las claves con valor `undefined` igual que hace `JSON.stringify`: lo que se
 * persiste es JSON, así que una clave `undefined` no llega nunca a la BD y
 * contarla haría que el script se viera cambio a sí mismo en cada pasada.
 */
function stableStringify(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

async function main() {
  const supabase = buildSupabaseClient();

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log(`RE-PARSEO DE workouts.structure — modo: ${APPLY ? "APPLY" : "DRY RUN (no escribe nada)"}`);
  console.log("═══════════════════════════════════════════════════════════════════════");

  const rows = await fetchAll(supabase);
  console.log(`\nWorkouts leídos: ${rows.length}`);

  const stats = { parsed: 0, partial: 0, unparsed: 0 };
  const skippedManual: number[] = [];
  const skippedNoInput: number[] = [];
  /** Transición → n de filas que el parser degradaría y por eso NO se tocan. */
  const protectedRows = new Map<string, number>();
  const updates: Array<{
    row: FullRow;
    structure: WorkoutStructure | null;
    structure_status: string;
  }> = [];
  let inSync = 0;

  for (const row of rows) {
    if (row.structure_status === "manual") {
      skippedManual.push(row.id);
      continue;
    }
    const disc = row.workout_blocks?.disciplines?.code;
    const description = (row.description ?? "").trim();
    if (!disc || !description) {
      skippedNoInput.push(row.id);
      continue;
    }

    const res = parseWorkoutDescription(description, disc);
    const structure = res.structure && isValidStructure(res.structure) ? res.structure : null;
    stats[res.status]++;

    const sameStructure = stableStringify(row.structure) === stableStringify(structure);
    if (sameStructure && row.structure_status === res.status) {
      inSync++;
      continue;
    }
    if (!isSafeToWrite(row.structure_status, res.status)) {
      const key = `${row.structure_status ?? "null"} → ${res.status}`;
      protectedRows.set(key, (protectedRows.get(key) ?? 0) + 1);
      continue;
    }
    updates.push({ row, structure, structure_status: res.status });
  }

  console.log(`Saltados por 'manual' (estructura escrita a mano): ${skippedManual.length}`);
  console.log(`Saltados sin descripción o sin disciplina: ${skippedNoInput.length}`);
  console.log(`Parseo de los re-derivables:`, stats);
  console.log(`\nYa al día: ${inSync} · a actualizar: ${updates.length}`);

  const protectedTotal = [...protectedRows.values()].reduce((a, b) => a + b, 0);
  if (protectedTotal > 0) {
    console.log(
      `\nPROTEGIDAS (el parser de hoy daría PEOR que lo persistido — no se tocan): ${protectedTotal}`,
    );
    for (const [k, v] of [...protectedRows].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${String(v).padStart(4)}  ${k}`);
    }
    console.log("  (usa --allow-downgrade para forzarlas; ver la guarda 3 de la cabecera)");
  }

  // Desglose del cambio de estado, para saber QUÉ se está moviendo.
  const transitions = new Map<string, number>();
  for (const u of updates) {
    const key = `${u.row.structure_status ?? "null"} → ${u.structure_status}`;
    transitions.set(key, (transitions.get(key) ?? 0) + 1);
  }
  console.log("\nTransiciones de structure_status a escribir:");
  for (const [k, v] of [...transitions].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(v).padStart(4)}  ${k}`);
  }

  const toWrite = LIMIT > 0 ? updates.slice(0, LIMIT) : updates;

  if (!APPLY) {
    console.log("\nDRY RUN — nada se ha escrito. Relanza con --apply --backup=<ruta> para aplicar.");
    if (BACKUP_PATH) {
      writeFileSync(BACKUP_PATH, JSON.stringify(toWrite.map((u) => u.row), null, 1), "utf8");
      console.log(`Copia de seguridad (dry-run) escrita en ${BACKUP_PATH}`);
    }
    return;
  }

  if (!BACKUP_PATH && !NO_BACKUP) {
    console.error(
      "\nABORTADO: --apply exige --backup=<ruta.json> (o --no-backup si ya tienes copia).",
    );
    process.exitCode = 1;
    return;
  }
  if (BACKUP_PATH) {
    writeFileSync(BACKUP_PATH, JSON.stringify(toWrite.map((u) => u.row), null, 1), "utf8");
    console.log(`\nCopia de seguridad de ${toWrite.length} filas (todas las columnas) en ${BACKUP_PATH}`);
  }

  console.log(`Escribiendo ${toWrite.length} workouts (concurrencia ${WRITE_CONCURRENCY})...`);
  let written = 0;
  let failed = 0;
  await mapWithConcurrency(toWrite, WRITE_CONCURRENCY, async (u) => {
    // OJO: `description` NUNCA entra en el patch. Es la fuente, no lo derivado.
    const { error } = await supabase
      .from("workouts")
      .update({
        structure: u.structure as unknown as Database["public"]["Tables"]["workouts"]["Update"]["structure"],
        structure_status: u.structure_status,
      })
      .eq("id", u.row.id);
    if (error) {
      failed++;
      console.error(`  ✗ workout ${u.row.id}: ${error.message}`);
    } else {
      written++;
    }
  });
  console.log(`Workouts escritos: ${written} · fallidos: ${failed}`);

  console.log("\n═══════════════════════════════════════════════════════════════════════");
  console.log("HECHO. Ahora refresca las métricas de dureza:");
  console.log("  npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts");
  console.log("  npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/verify-hardness-metrics.ts");
  console.log("═══════════════════════════════════════════════════════════════════════\n");
}

main().catch((err) => {
  console.error("\nError fatal:", err);
  process.exit(1);
});
