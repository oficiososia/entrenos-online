/**
 * ¿QUÉ ES CADA ZONA, y cuáles son de verdad zonas de TRABAJO?
 *
 * Antes de decidir si un `6x50Z5` dentro de una celda Z6 es trabajo o
 * recuperación hace falta saber (a) qué dice la tabla de zonas, (b) qué zonas
 * son TITULARES de alguna celda de su catálogo (si una zona nunca titula, es
 * que no es una zona de trabajo para él) y (c) en qué papel aparece cada zona
 * ajena. SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { measureHardness, inferTargetZone } from "@/lib/workouts/hardness";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

function zoneRank(z: string): number | null {
  const m = /^Z(\d+)$/i.exec(z.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

async function main() {
  const { data: zonas } = await db.from("zones").select("id, code, name").order("id");
  console.log("── zones ──");
  for (const z of zonas ?? []) console.log(`  ${z.code}  ${z.name ?? ""}`);

  const { data: zdef } = await db
    .from("zone_definitions")
    .select("discipline_id, zone_code, pct_low, pct_high, disciplines!inner(code)")
    .order("zone_code");
  console.log("\n── zone_definitions ──");
  for (const z of (zdef ?? []) as unknown as Array<Record<string, never>>) {
    const d = (z["disciplines"] as never as { code: string }).code;
    console.log(`  ${d.padEnd(10)} ${String(z["zone_code"])}  ${String(z["pct_low"])}-${String(z["pct_high"])}`);
  }

  // ¿Qué zonas TITULAN celdas de su catálogo?
  const titulares = new Map<string, number>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, zones!inner(code)")
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>) {
      const c = (r["zones"] as never as { code: string }).code;
      titulares.set(c, (titulares.get(c) ?? 0) + 1);
    }
    if (!data || data.length < PAGINA) break;
  }
  console.log("\n── zonas TITULARES de celda (workout_blocks) ──");
  for (const [z, n] of [...titulares].sort()) console.log(`  ${z}  ${n} celdas`);

  // Los entrenos con trabajo fuera de zona, agrupados por ZONA AJENA, con su
  // texto: para poder leer en qué papel aparece cada una.
  const filas: Array<{ id: number; description: string | null; structure: unknown; block_id: number | null }> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("id, description, structure, block_id")
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as never as typeof filas));
    if (!data || data.length < PAGINA) break;
  }

  const bloqueZona = new Map<number, string>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, zones!inner(code)")
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Array<Record<string, never>>)
      bloqueZona.set(r["id"] as never as number, (r["zones"] as never as { code: string }).code);
    if (!data || data.length < PAGINA) break;
  }

  const porZona = new Map<string, Array<{ id: number; desc: string; target: string }>>();
  for (const f of filas) {
    const st = f.structure as WorkoutStructure | null;
    if (!st?.steps?.length) continue;
    const cellZone = f.block_id != null ? bloqueZona.get(f.block_id) : undefined;
    const m = measureHardness(st, cellZone ? { cellZone } : undefined);
    if (!m.measurable) continue;
    const target = inferTargetZone(st) ?? cellZone ?? "";
    const tRank = zoneRank(target);
    if (tRank === null) continue;
    const unidad = m.unit ?? "m";
    const vistas = new Set<string>();
    const visit = (list: readonly Step[]) => {
      for (const s of list) {
        if (s.children?.length) {
          visit(s.children);
          continue;
        }
        if (s.type === "rest") continue;
        const z = s.target?.zone;
        if (typeof z !== "string") continue;
        const r = zoneRank(z);
        if (r === null || r === tRank) continue;
        if (((unidad === "s" ? s.duration_s : s.distance_m) ?? 0) <= 0) continue;
        vistas.add(z);
      }
    };
    visit(st.steps);
    for (const z of vistas) {
      if (!porZona.has(z)) porZona.set(z, []);
      porZona.get(z)!.push({ id: f.id, desc: (f.description ?? "").trim().slice(0, 100), target });
    }
  }

  console.log("\n── CADA ZONA AJENA, en qué papel aparece (texto suyo) ──");
  for (const [z, lista] of [...porZona].sort()) {
    console.log(`\n  ${z} — ${lista.length} entrenos`);
    const textos = new Map<string, number>();
    for (const l of lista) textos.set(`[obj ${l.target}] ${l.desc}`, (textos.get(`[obj ${l.target}] ${l.desc}`) ?? 0) + 1);
    for (const [t, n] of [...textos].sort((a, b) => b[1] - a[1]).slice(0, 12))
      console.log(`     x${String(n).padStart(2)}  ${t}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
