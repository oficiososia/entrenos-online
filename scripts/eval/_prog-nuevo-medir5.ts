/**
 * SOLO LECTURA. Quinta tanda: la rejilla de la celda puesta a prueba con
 * entrenos que ELLA NO HA VISTO.
 *
 *  M16. Cobertura de `ubicarPeldanos` sobre TODO el catálogo (la cifra que se
 *       cita como «96,4%», medida aquí de nuevo).
 *  M17. LA PRUEBA DE VERDAD: construir la rejilla con los k primeros peldaños
 *       de cada celda y colocar los que quedan como si fueran NUEVOS. Es lo
 *       que va a pasar cuando él pegue seis.
 *  M18. Lo mismo, pero colocando el peldaño en la CELDA EQUIVOCADA: ¿la
 *       rejilla lo rechaza, o se lo traga?
 */
import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await f(i, i + 999);
    if (error) throw error;
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

async function main() {
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b),
  );
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,structure,variation_index,source").order("id").range(a, b),
  );
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id, x.code as string]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  const porBloque = new Map<number, Record<string, unknown>[]>();
  for (const w of ws) {
    if (w.variation_index == null) continue;
    const a = porBloque.get(w.block_id as number) ?? [];
    a.push(w);
    porBloque.set(w.block_id as number, a);
  }
  for (const a of porBloque.values()) a.sort((x, y) => (x.variation_index as number) - (y.variation_index as number));

  const aPeldano = (w: Record<string, unknown>): PeldanoDeCelda => ({
    id: w.id as number,
    texto: String(w.description),
    structure: w.structure,
    indice: w.variation_index as number | null,
  });

  /* ------------------------------------------------------------------ M16 */
  console.log("=".repeat(78));
  console.log("M16 — COBERTURA de `ubicarPeldanos` con TODOS los peldaños de la celda dentro");
  console.log("=".repeat(78));
  let celdas = 0, noMedibles = 0, total = 0, conCasilla = 0;
  const motivos: Record<string, number> = {};
  const motivosNoMedible: Record<string, number> = {};
  for (const [bid, a] of porBloque) {
    const b = B[bid];
    if (!b || a.length === 0) continue;
    celdas++;
    const m = construirMatrizCelda({
      disciplina: D[b.discipline_id as number] as DisciplineCode,
      zona: Z[b.zone_id as number] as string,
      nivel: b.level_id as number,
      semilla: aPeldano(a[0]!),
      peldanos: a.map(aPeldano),
    });
    if (!m.medible) {
      noMedibles++;
      const k = String(m.motivo).slice(0, 46);
      motivosNoMedible[k] = (motivosNoMedible[k] ?? 0) + 1;
      continue;
    }
    for (const u of m.peldanosUbicados) {
      total++;
      if (u.casilla) conCasilla++;
      else motivos[u.codigo ?? "?"] = (motivos[u.codigo ?? "?"] ?? 0) + 1;
    }
  }
  console.log(`  celdas evaluadas: ${celdas}  ·  rejilla NO medible: ${noMedibles} (${pct(noMedibles, celdas)})`);
  console.log(`  peldaños ubicados: ${conCasilla} de ${total} (${pct(conCasilla, total)})`);
  console.log(`    motivos de los que no caben: ${Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  ") || "(ninguno)"}`);
  console.log(`    motivos de rejilla no medible: ${Object.entries(motivosNoMedible).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `«${k}»:${v}`).join("  ")}`);

  /* ------------------------------------------------------------------ M17 */
  console.log();
  console.log("=".repeat(78));
  console.log("M17 — LA PRUEBA DE VERDAD: rejilla hecha con los 3 primeros, los demás llegan NUEVOS");
  console.log("=".repeat(78));
  for (const semillasK of [1, 3, 5]) {
    let t = 0, ok = 0, celdasUsadas = 0, noMed = 0;
    const mot: Record<string, number> = {};
    for (const [bid, a] of porBloque) {
      const b = B[bid];
      if (!b || a.length <= semillasK) continue;
      celdasUsadas++;
      const conocidos = a.slice(0, semillasK);
      const nuevos = a.slice(semillasK);
      const m = construirMatrizCelda({
        disciplina: D[b.discipline_id as number] as DisciplineCode,
        zona: Z[b.zone_id as number] as string,
        nivel: b.level_id as number,
        semilla: aPeldano(conocidos[0]!),
        peldanos: [...conocidos.map(aPeldano), ...nuevos.map(aPeldano)],
      });
      if (!m.medible) { noMed++; continue; }
      const nuevosIds = new Set(nuevos.map((w) => w.id as number));
      for (const u of m.peldanosUbicados) {
        if (!nuevosIds.has(u.id)) continue;
        t++;
        if (u.casilla) ok++;
        else mot[u.codigo ?? "?"] = (mot[u.codigo ?? "?"] ?? 0) + 1;
      }
    }
    console.log(
      `  con ${semillasK} peldaño(s) conocido(s): ${celdasUsadas} celdas (${noMed} sin rejilla)  ·  peldaños NUEVOS colocados ${ok}/${t} (${pct(ok, t)})`,
    );
    console.log(`      no caben por: ${Object.entries(mot).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  ") || "(ninguno)"}`);
  }

  /* ------------------------------------------------------------------ M18 */
  console.log();
  console.log("=".repeat(78));
  console.log("M18 — ¿Y SI LA CELDA ES LA EQUIVOCADA? el mismo entreno metido en otra celda");
  console.log("=".repeat(78));
  // Para cada celda con >=4 peldaños, coger el v1 de OTRA celda de distinta
  // zona (misma disciplina) y ver si la rejilla lo acepta igualmente.
  const porDisc = new Map<string, number[]>();
  for (const [bid] of porBloque) {
    const b = B[bid];
    if (!b) continue;
    const d = D[b.discipline_id as number] as string;
    const a = porDisc.get(d) ?? [];
    a.push(bid);
    porDisc.set(d, a);
  }
  let pruebas = 0, aceptadosIntrusos = 0, rechazados = 0;
  const motInt: Record<string, number> = {};
  for (const [d, ids] of porDisc) {
    for (let i = 0; i < ids.length; i++) {
      const bid = ids[i]!;
      const b = B[bid]!;
      const a = porBloque.get(bid)!;
      if (a.length < 4) continue;
      // intruso: v1 de una celda de la misma disciplina y OTRA zona
      const otro = ids.find((x) => {
        const bx = B[x]!;
        return Z[bx.zone_id as number] !== Z[b.zone_id as number] && (porBloque.get(x)?.length ?? 0) > 0;
      });
      if (otro == null) continue;
      const intruso = porBloque.get(otro)![0]!;
      const m = construirMatrizCelda({
        disciplina: d as DisciplineCode,
        zona: Z[b.zone_id as number] as string,
        nivel: b.level_id as number,
        semilla: aPeldano(a[0]!),
        peldanos: [...a.map(aPeldano), { ...aPeldano(intruso), id: -1 }],
      });
      if (!m.medible) continue;
      pruebas++;
      const u = m.peldanosUbicados.find((x) => x.id === -1);
      if (u?.casilla) aceptadosIntrusos++;
      else { rechazados++; motInt[u?.codigo ?? "?"] = (motInt[u?.codigo ?? "?"] ?? 0) + 1; }
    }
  }
  console.log(`  pruebas: ${pruebas}  (un entreno de OTRA zona metido en la rejilla)`);
  console.log(`    la rejilla lo ACEPTA como si nada: ${aceptadosIntrusos} (${pct(aceptadosIntrusos, pruebas)})`);
  console.log(`    lo rechaza:                        ${rechazados} (${pct(rechazados, pruebas)})  → ${Object.entries(motInt).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join("  ")}`);
}

void main();
