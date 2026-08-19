/**
 * ¿DE DÓNDE HA SALIDO ESTE BLOQUE?
 *
 * Su pregunta del 2026-08-19 al ver los entrenos con `(95%RZ6)`: *«esos son
 * entrenamientos, lo que describes, ¿de dónde ha salido el bloque 69?»*.
 *
 * Antes de decidir si `(95%RZ6)` es Z5 o Z6 hay que saber si esos peldaños los
 * escribió ÉL o los generó algo — porque si los generó un agente, la pregunta
 * no es de doctrina, es de si el generador se inventó una notación suya.
 *
 * Enseña, sin interpretar: quién es el dueño del bloque, de qué familia cuelga,
 * qué dice `source` de cada peldaño, cómo se marcó su estructura, y las fechas.
 *
 * SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_procedencia-bloque.ts 69 70 71 72
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function main() {
  const ids = process.argv.slice(2).map(Number).filter(Boolean);
  if (ids.length === 0) throw new Error("Pasa al menos un id de bloque.");

  for (const id of ids) {
    const { data: b, error } = await db
      .from("workout_blocks")
      .select(
        // `workout_blocks` NO tiene `created_at`/`updated_at`: la fecha de cada
        // peldaño sí existe, y es la que sirve para saber cuándo entró esto.
        "id, name, owner_user_id, family_id, derived_from_canonical_at, progression_proposal_source, level_locked, notes, disciplines(code), zones(code), objectives(code), athlete_levels(n)",
      )
      .eq("id", id)
      .single();
    if (error) throw error;

    const g = (k: string, f: string) =>
      ((b as never as Record<string, Record<string, string> | null>)[k] ?? {})[f] ?? "—";

    console.log(`\n${"=".repeat(74)}`);
    console.log(
      `BLOQUE ${b.id} · ${g("disciplines", "code")} · ${g("zones", "code")} · ${g("objectives", "code")} · N${g("athlete_levels", "n")}`,
    );
    console.log("=".repeat(74));
    console.log(`  nombre guardado : ${b.name ?? "(ninguno)"}`);
    console.log(
      `  dueño           : ${b.owner_user_id === null ? "NADIE → es del catálogo compartido (canónico)" : b.owner_user_id}`,
    );
    console.log(`  familia         : ${b.family_id ?? "(sin familia)"}`);
    console.log(`  progresión desde: ${b.progression_proposal_source ?? "(sin marcar)"}   ·   nivel fijado: ${b.level_locked}`);
    console.log(`  derivado del canónico el: ${b.derived_from_canonical_at ?? "(nunca)"}`);
    if (b.notes) console.log(`  notas           : ${String(b.notes).slice(0, 220)}`);

    const { data: ws, error: e2 } = await db
      .from("workouts")
      .select("id, variation_index, description, source, structure_status, created_at, parent_workout_id")
      .eq("block_id", id)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true });
    if (e2) throw e2;

    console.log(`\n  PELDAÑOS (${ws?.length ?? 0})`);
    const porSource = new Map<string, number>();
    for (const w of ws ?? []) {
      const s = w.source ?? "(sin marcar)";
      porSource.set(s, (porSource.get(s) ?? 0) + 1);
      console.log(
        `   ${String(w.variation_index).padStart(2)}  source=${String(s).padEnd(14)} estado=${String(w.structure_status).padEnd(9)} creado=${String(w.created_at).slice(0, 10)}  padre=${w.parent_workout_id ?? "—"}`,
      );
      console.log(`       ${(w.description ?? "").trim().slice(0, 88)}`);
    }
    console.log(`\n  RESUMEN DE PROCEDENCIA:`);
    for (const [s, n] of porSource) console.log(`    ${String(n).padStart(3)} × source=${s}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
