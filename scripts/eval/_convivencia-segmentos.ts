/**
 * CONVIVENCIA — la TERCERA representación: `session_segments`. SOLO LECTURA.
 *
 * Un segmento de sesión (calentamiento, principal, vuelta a la calma) puede:
 *   a) APUNTAR a un entreno del catálogo (`workout_id`), y entonces hereda su
 *      texto Y su estructura; o
 *   b) llevar `workout_id = NULL` y solo `custom_description`: texto suelto, sin
 *      `structure` y sin `structure_status`. La tabla no tiene esas columnas.
 *
 * El caso (b) importa mucho ahora mismo: si mañana se añade una caja donde el
 * entrenador escribe la descripción de un calentamiento, es aquí donde caería.
 * Este script mide cuántos segmentos son de cada tipo HOY.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-segmentos.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order("id").range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface S {
  id: number;
  session_id: number;
  segment_kind: string | null;
  workout_id: number | null;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
}

async function main() {
  const segs = await pageAll<S>(
    "session_segments",
    "id,session_id,segment_kind,workout_id,custom_description,duration_seconds,volume_meters",
  );
  console.log("═".repeat(90));
  console.log("`session_segments` — ¿cuánto entreno vive solo como texto suelto?");
  console.log("═".repeat(90));
  console.log(`segmentos totales: ${segs.length}`);

  const conWorkout = segs.filter((s) => s.workout_id != null);
  const sinWorkout = segs.filter((s) => s.workout_id == null);
  console.log(`  · apuntan a un entreno (\`workout_id\`): ${conWorkout.length}  → heredan texto Y estructura`);
  console.log(`  · SOLO \`custom_description\`:            ${sinWorkout.length}  → texto sin estructura, sin status`);

  const porKind = new Map<string, { n: number; sin: number; sinMedida: number }>();
  for (const s of segs) {
    const k = s.segment_kind ?? "(null)";
    const e = porKind.get(k) ?? { n: 0, sin: 0, sinMedida: 0 };
    e.n++;
    if (s.workout_id == null) {
      e.sin++;
      if (s.duration_seconds == null && s.volume_meters == null) e.sinMedida++;
    }
    porKind.set(k, e);
  }
  console.log("");
  console.log("por tipo de segmento:");
  for (const [k, v] of [...porKind.entries()].sort((a, b) => b[1].n - a[1].n))
    console.log(
      `   ${k.padEnd(12)} total=${String(v.n).padStart(4)}  solo texto=${String(v.sin).padStart(4)}  …y sin medida ninguna=${String(v.sinMedida).padStart(4)}`,
    );

  console.log("");
  console.log("ejemplos de segmentos que hoy son SOLO texto:");
  for (const s of sinWorkout.slice(0, 12))
    console.log(
      `   #${s.id} [${s.segment_kind}]  dur=${s.duration_seconds ?? "—"}  vol=${s.volume_meters ?? "—"}  «${(s.custom_description ?? "").replace(/\s+/g, " ").slice(0, 90)}»`,
    );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
