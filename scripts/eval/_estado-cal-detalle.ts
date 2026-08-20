/**
 * SOLO LECTURA — el detalle que el censo deja abierto:
 *  · ¿de verdad los 340 bloques de bici+carrera apuntan a la MISMA pieza?
 *  · nado: warmup vs preparation vs activation, cruzado con nº de series
 *  · los outliers de volumen y las piezas sin medir
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_estado-cal-detalle.ts <censo.json>
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const PAGE = 1000;
async function traerTodo<T>(
  supa: SupabaseClient<Database>,
  tabla: string,
  columnas: string,
  orden: string,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from(tabla as never)
      .select(columnas)
      .order(orden as never)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

interface Ficha {
  id: string;
  nombre: string;
  familia: string;
  piece_kind: string | null;
  disc: string;
  nSeries: number;
  volumenM: number | null;
  duracionS: number | null;
  proc: string;
  veces: number | null;
  creado: string;
  notes: string | null;
  usadaPorBloques: number;
  series: Array<{ pos: number; kind: string; txt: string | null; m: number | null; s: number | null }>;
}

async function main() {
  const fichas: Ficha[] = JSON.parse(readFileSync(process.argv[2]!, "utf-8"));
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const bloques = await traerTodo<{
    id: number;
    discipline_id: number | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
  }>(
    supa,
    "workout_blocks",
    "id, discipline_id, default_warmup_session_id, default_cooldown_session_id",
    "id",
  );
  const discs = await traerTodo<{ id: number; code: string }>(supa, "disciplines", "id, code", "id");
  const dName = new Map(discs.map((d) => [d.id, d.code]));
  const fById = new Map(fichas.map((f) => [f.id, f]));

  console.log(`### ¿A QUÉ APUNTA CADA BLOQUE? — ${bloques.length} bloques del catálogo`);
  const porDisc = new Map<string, { total: number; conCal: number; piezas: Map<string, number> }>();
  for (const b of bloques) {
    const d = b.discipline_id == null ? "(sin disciplina)" : (dName.get(b.discipline_id) ?? `?${b.discipline_id}`);
    let e = porDisc.get(d);
    if (!e) { e = { total: 0, conCal: 0, piezas: new Map() }; porDisc.set(d, e); }
    e.total++;
    if (b.default_warmup_session_id) {
      e.conCal++;
      e.piezas.set(b.default_warmup_session_id, (e.piezas.get(b.default_warmup_session_id) ?? 0) + 1);
    }
  }
  for (const [d, e] of [...porDisc].sort()) {
    console.log(`\n  ${d}: ${e.total} bloques · ${e.conCal} con calentamiento · ${e.piezas.size} pieza(s) distinta(s)`);
    for (const [pid, n] of [...e.piezas].sort((a, b) => b[1] - a[1])) {
      const f = fById.get(pid);
      console.log(`     ${String(n).padStart(4)} → [${f?.disc ?? "?"}/${f?.nSeries ?? "?"}s] ${f?.nombre ?? pid}`);
    }
  }

  console.log(`\n\n### NADO: piece_kind × nº de series × procedencia`);
  const nado = fichas.filter((f) => f.disc === "natacion" && f.familia === "calentamiento");
  for (const pk of ["warmup", "preparation", "activation"]) {
    const g = nado.filter((f) => f.piece_kind === pk);
    if (!g.length) continue;
    const dist = new Map<number, number>();
    for (const f of g) dist.set(f.nSeries, (dist.get(f.nSeries) ?? 0) + 1);
    const proc = new Map<string, number>();
    for (const f of g) proc.set(f.proc, (proc.get(f.proc) ?? 0) + 1);
    const vols = g.map((f) => f.volumenM).filter((v): v is number => v != null).sort((a, b) => a - b);
    console.log(
      `  ${pk.padEnd(12)} n=${String(g.length).padStart(3)}  series[${[...dist].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}s:${v}`).join(" ")}]  proc[${[...proc].map(([k, v]) => `${k}:${v}`).join(" ")}]  vol[min=${vols[0]} med=${vols[Math.floor(vols.length / 2)]} max=${vols[vols.length - 1]}]`,
    );
  }

  console.log(`\n\n### LOS 46 "recompuestos del histórico" (nado) — volumen y series`);
  const rec = nado.filter((f) => f.proc === "historico").sort((a, b) => (a.volumenM ?? 0) - (b.volumenM ?? 0));
  console.log(`  n=${rec.length}`);
  for (const f of rec) {
    const banda = f.volumenM != null && f.volumenM >= 1300 && f.volumenM <= 2100 ? "EN BANDA" : "        ";
    console.log(`  ${String(f.volumenM ?? "—").padStart(5)}m  ${f.nSeries}s  ${banda}  ${f.nombre}`);
  }

  console.log(`\n\n### LOS "escritos" de UNA SOLA SERIE — ¿fragmentos o calentamientos?`);
  const sueltas = fichas.filter((f) => f.proc === "escrito" && f.nSeries <= 1);
  console.log(`  n=${sueltas.length}  ·  por disciplina/rol:`);
  const cuadro = new Map<string, number>();
  for (const f of sueltas) {
    const k = `${f.disc}/${f.piece_kind}`;
    cuadro.set(k, (cuadro.get(k) ?? 0) + 1);
  }
  for (const [k, n] of [...cuadro].sort()) console.log(`    ${k.padEnd(28)} ${n}`);
  console.log(`\n  veces que las escribió (historical_uses / "Escrito N veces"):`);
  const veces = sueltas.map((f) => f.veces).filter((v): v is number => v != null).sort((a, b) => b - a);
  console.log(`    n con recuento=${veces.length}  max=${veces[0]}  mediana=${veces[Math.floor(veces.length / 2)]}  min=${veces[veces.length - 1]}`);
  console.log(`    una sola vez: ${veces.filter((v) => v === 1).length}  ·  2 veces: ${veces.filter((v) => v === 2).length}  ·  3+: ${veces.filter((v) => v >= 3).length}`);

  console.log(`\n\n### VOLUMEN DE LAS PIEZAS DE UNA SERIE, por disciplina (¿150-600 m?)`);
  for (const d of ["natacion", "ciclismo", "carrera"]) {
    const g = fichas.filter((f) => f.disc === d && f.nSeries <= 1 && f.familia === "calentamiento");
    const vols = g.map((f) => f.volumenM).filter((v): v is number => v != null).sort((a, b) => a - b);
    const durs = g.map((f) => f.duracionS).filter((v): v is number => v != null).sort((a, b) => a - b);
    console.log(`  ${d.padEnd(10)} n=${g.length}  vol=[${vols.join(", ")}]  dur(')=[${durs.map((x) => Math.round(x / 60)).join(", ")}]  sin medida=${g.filter((f) => f.volumenM == null && f.duracionS == null).length}`);
  }

  console.log(`\n\n### SIN NINGUNA MEDIDA (ni metros ni minutos) — se listan todas`);
  for (const f of fichas.filter((x) => x.volumenM == null && x.duracionS == null))
    console.log(`  [${f.disc}/${f.piece_kind}] ${f.nombre}  ·  proc=${f.proc}`);

  console.log(`\n\n### OUTLIERS DE VOLUMEN EN NADO (>2100 m o <400 m), calentamientos`);
  for (const f of nado.filter((x) => x.volumenM != null && (x.volumenM > 2100 || x.volumenM < 400)).sort((a, b) => (b.volumenM ?? 0) - (a.volumenM ?? 0))) {
    console.log(`  ${String(f.volumenM).padStart(5)}m  ${f.nSeries}s  ${f.proc.padEnd(10)} ${f.nombre}`);
    for (const s of f.series) console.log(`         · ${s.m ?? "—"}m  ${s.txt}`);
  }

  console.log(`\n\n### LAS 5 COMPUESTAS (las que él NO escribió como conjunto)`);
  for (const f of fichas.filter((x) => x.proc === "compuesto")) {
    console.log(`  ${f.nombre}  (${f.nSeries}s, ${f.volumenM}m)`);
    console.log(`     notes: ${f.notes?.slice(0, 220)}`);
    for (const s of f.series) console.log(`     · ${s.m ?? "—"}m  ${s.txt}`);
  }

  console.log(`\n\n### LAS 13 VUELTAS A LA CALMA, una a una`);
  for (const f of fichas.filter((x) => x.familia === "vuelta").sort((a, b) => a.disc.localeCompare(b.disc))) {
    console.log(`  [${f.disc}] ${f.nombre}  ·  ${f.nSeries}s  ${f.volumenM ?? "—"}m  ${f.duracionS ? Math.round(f.duracionS / 60) + "'" : "—"}  proc=${f.proc}  usada por ${f.usadaPorBloques} bloques`);
    for (const s of f.series) console.log(`        · ${s.txt}`);
  }

  console.log(`\n\n### CALENTAMIENTOS DE BICI Y CARRERA, uno a uno (${fichas.filter((f) => ["ciclismo", "carrera", "multidisciplina"].includes(f.disc) && f.familia === "calentamiento").length})`);
  for (const f of fichas.filter((x) => ["ciclismo", "carrera", "multidisciplina"].includes(x.disc) && x.familia === "calentamiento").sort((a, b) => a.disc.localeCompare(b.disc) || (a.piece_kind ?? "").localeCompare(b.piece_kind ?? ""))) {
    console.log(`  [${f.disc}/${f.piece_kind}] ${f.nombre}  ·  ${f.duracionS ? Math.round(f.duracionS / 60) + "'" : "SIN MEDIDA"}  proc=${f.proc} veces=${f.veces ?? "—"}  bloques=${f.usadaPorBloques}`);
  }
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
