/**
 * SOLO LECTURA — dónde vive de verdad la fuerza prescrita hoy, y con qué texto.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supa = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const PAGE = 1000;

async function page(table: string, select: string, mod?: (q: any) => any) {
  const all: any[] = [];
  for (let from = 0; ; from += PAGE) {
    let q: any = supa.from(table).select(select);
    if (mod) q = mod(q);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) return { rows: all, err: `${error.code ?? ""} ${error.message}` };
    const p = data ?? [];
    all.push(...p);
    if (p.length < PAGE) break;
  }
  return { rows: all, err: undefined as string | undefined };
}

async function main() {
  // 1. media_url — ¿de dónde salen las 36?
  const ex = await page("strength_exercises", "code, name, media_url, note");
  console.log("## MEDIA — muestra de 5 URLs");
  ex.rows.filter((r) => r.media_url).slice(0, 5).forEach((r) => console.log(`  ${r.code}: ${r.media_url}`));
  const sinMedia = ex.rows.filter((r) => !r.media_url);
  console.log(`  SIN media (${sinMedia.length}): ${sinMedia.map((r) => r.code).join(", ")}`);
  const exts = new Map<string, number>();
  for (const r of ex.rows) if (r.media_url) {
    const m = String(r.media_url).match(/\.([a-z0-9]+)(\?|$)/i);
    const e = m ? m[1].toLowerCase() : "?";
    exts.set(e, (exts.get(e) ?? 0) + 1);
  }
  console.log(`  extensiones: ${[...exts].map(([e, n]) => `${e}=${n}`).join("  ")}`);

  // 2. ¿dónde está la fuerza prescrita de verdad?
  console.log("\n## ASIGNACIONES DE FUERZA (plan_assignments / workouts de gimnasio)");
  for (const t of ["disciplines"]) {
    const d = await page(t, "*");
    if (d.err) console.log(`  ${t} ERROR ${d.err}`);
    else console.log(`  disciplines: ${d.rows.map((r: any) => `${r.id}=${r.code}`).join("  ")}`);
  }
  // plan_assignments con disciplina gimnasio
  for (const t of ["plan_assignments", "planned_workouts", "workout_assignments"]) {
    const c = await supa.from(t).select("*", { count: "exact", head: true });
    if (c.error) { console.log(`  ${t}: no existe (${c.error.code})`); continue; }
    console.log(`  ${t}: ${c.count} filas`);
    const s = await page(t, "*", (q: any) => q.limit(1));
    if (s.rows[0]) console.log(`    columnas: ${Object.keys(s.rows[0]).join(", ")}`);
  }
}
main().catch((e) => { console.error("ERROR:", e); process.exit(1); });
