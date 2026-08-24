/**
 * SOLO LECTURA — censo del catálogo de gimnasio contra la BD real.
 * Pagina con .range() siempre: PostgREST corta en 1.000 sin avisar.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_gym-censo.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supa = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGE = 1000;

async function page<T = Record<string, unknown>>(
  table: string,
  select: string,
  order = "id",
): Promise<{ rows: T[]; err?: string }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from(table)
      .select(select)
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) return { rows: all, err: `${error.code ?? ""} ${error.message}` };
    const p = (data ?? []) as unknown as T[];
    all.push(...p);
    if (p.length < PAGE) break;
  }
  return { rows: all };
}

async function count(table: string, mod?: (q: any) => any): Promise<number | string> {
  let q: any = supa.from(table).select("*", { count: "exact", head: true });
  if (mod) q = mod(q);
  const { count: c, error } = await q;
  if (error) return `ERROR ${error.code ?? ""} ${error.message}`;
  return c ?? 0;
}

async function main() {
  console.log("=".repeat(70));
  console.log("CENSO GIMNASIO — " + new Date().toISOString());
  console.log("=".repeat(70));

  // --- strength_exercises ---
  const ex = await page<any>("strength_exercises", "*");
  if (ex.err) console.log("strength_exercises ERROR:", ex.err);
  console.log(`\n## strength_exercises: ${ex.rows.length} filas`);
  if (ex.rows[0]) console.log("columnas:", Object.keys(ex.rows[0]).join(", "));

  const by = (k: string) => {
    const m = new Map<string, number>();
    for (const r of ex.rows) {
      const v = Array.isArray(r[k]) ? r[k].join("+") : String(r[k]);
      m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  for (const k of ["pattern", "priority", "equipment", "regimen"]) {
    console.log(`  por ${k}: ${by(k).map(([v, n]) => `${v}=${n}`).join("  ")}`);
  }
  const conMedia = ex.rows.filter((r) => r.media_url).length;
  const conNota = ex.rows.filter((r) => r.note && String(r.note).trim()).length;
  console.log(`  con media_url: ${conMedia}/${ex.rows.length}`);
  console.log(`  con note: ${conNota}/${ex.rows.length}`);
  // fases
  const fases = new Map<string, number>();
  for (const r of ex.rows) for (const f of (r.phases ?? [])) fases.set(f, (fases.get(f) ?? 0) + 1);
  console.log(`  ejercicios por fase: ${[...fases].map(([f, n]) => `${f}=${n}`).join("  ")}`);
  const sinFase = ex.rows.filter((r) => !r.phases || r.phases.length === 0).length;
  console.log(`  sin ninguna fase: ${sinFase}`);
  // updated_at != created_at -> tocados por el coach
  const tocados = ex.rows.filter(
    (r) => r.updated_at && r.created_at && r.updated_at !== r.created_at,
  ).length;
  console.log(`  updated_at != created_at (editados alguna vez): ${tocados}`);

  // --- uso real ---
  for (const t of ["strength_session_items", "strength_sessions"]) {
    const c = await count(t);
    console.log(`\n## ${t}: ${c}`);
    const r = await page<any>(t, "*");
    if (r.err) console.log(`  ERROR: ${r.err}`);
    else if (r.rows[0]) console.log("  columnas:", Object.keys(r.rows[0]).join(", "));
  }

  // --- qué ejercicios están usados de verdad ---
  const items = await page<any>("strength_session_items", "id, exercise_id");
  if (!items.err) {
    const used = new Set(items.rows.map((r) => r.exercise_id));
    console.log(`\n## ejercicios REFERENCIADOS en strength_session_items: ${used.size}/${ex.rows.length}`);
  }

  console.log("\n" + "=".repeat(70));
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
