/**
 * SOLO LECTURA. ¿Cuántas casillas se retiran hoy por REPETIDAS, y qué significa
 * eso para el modo «nueva progresión»?
 *
 * Contexto: el commit 8c6eccf cambió lo que pinta la rejilla — la casilla
 * escribe SU salida en vez de una interpolada, y con eso muchas más casillas se
 * descubren idénticas entre sí y se retiran. Se dice que pasaron de 46 a 407.
 * Aquí se mide en vez de creerlo, porque el diseño depende de una consecuencia:
 * un hueco «repetido» NO es lo mismo que un hueco de geometría.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-repetidas.ts
 */
import { createClient } from "@supabase/supabase-js";

import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function pagina<T>(f: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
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
const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

async function main() {
  const blocks = await pagina<Record<string, number>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b));
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,structure,variation_index").order("id").range(a, b));
  const { count: cB } = await db.from("workout_blocks").select("*", { count: "exact", head: true });
  const { count: cW } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (blocks.length !== cB || ws.length !== cW) throw new Error(`PAGINACION CORTADA ${blocks.length}/${cB} ${ws.length}/${cW}`);

  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));

  const porBloque = new Map<number, Record<string, unknown>[]>();
  for (const w of ws) {
    if (w.variation_index == null) continue;
    const a = porBloque.get(w.block_id as number) ?? [];
    a.push(w);
    porBloque.set(w.block_id as number, a);
  }
  for (const a of porBloque.values()) a.sort((x, y) => (x.variation_index as number) - (y.variation_index as number));

  let medibles = 0, noMedibles = 0;
  let totalCasillas = 0, totalLlenas = 0, totalHuecos = 0, totalRepetidas = 0;
  let bloquesConRepetida = 0, conPuntero = 0;
  const porClase = new Map<string, number>();
  const porDisciplina = new Map<string, { rep: number; huec: number }>();

  for (const b of blocks) {
    const ps = porBloque.get(b.id) ?? [];
    if (!ps.length) continue;
    const peldanos: PeldanoDeCelda[] = ps.map((w) => ({
      id: w.id as number, texto: String(w.description), structure: w.structure, indice: w.variation_index as number | null,
    }));
    let m;
    try {
      m = construirMatrizCelda({
        disciplina: D[b.discipline_id] as DisciplineCode,
        zona: Z[b.zone_id],
        nivel: b.level_id,
        semilla: peldanos[0]!,
        peldanos,
      });
    } catch { noMedibles++; continue; }
    if (!m.medible) { noMedibles++; continue; }
    medibles++;

    for (const fila of m.esqueleto.rows) {
      for (const c of fila.cells) { totalCasillas++; if (c) totalLlenas++; }
    }
    // Los huecos vienen clasificados: `motivo` dice por qué está en blanco.
    let repEste = 0;
    for (const h of m.huecos) {
      totalHuecos++;
      // `motivo` es un objeto MotivoDeHueco, no una cadena: la clase es
      // `motivo.clase`, y solo en "repetida" viene `mismaQue` con la fila que
      // se queda la casilla. Leerlo como cadena daba un recuento falso.
      const clase = h.motivo?.clase;
      porClase.set(String(clase), (porClase.get(String(clase)) ?? 0) + 1);
      if (clase === "repetida") {
        totalRepetidas++; repEste++;
        if (h.motivo.mismaQue) conPuntero++;
      }
    }
    if (repEste > 0) bloquesConRepetida++;
    const d = D[b.discipline_id];
    const acc = porDisciplina.get(d) ?? { rep: 0, huec: 0 };
    acc.rep += repEste; acc.huec += m.huecos.length;
    porDisciplina.set(d, acc);
  }

  console.log(`=== REJILLAS CONSTRUIDAS (HEAD actual) ===`);
  console.log(`  casillas-nivel medibles ${medibles} · no medibles ${noMedibles} (de ${blocks.length})`);
  console.log(`\n=== CASILLAS DE LA REJILLA ===`);
  console.log(`  casillas dibujadas en total: ${totalCasillas}`);
  console.log(`  con contenido:               ${totalLlenas} (${pc(totalLlenas, totalCasillas)})`);
  console.log(`  EN BLANCO:                   ${totalHuecos} (${pc(totalHuecos, totalCasillas)})`);
  console.log(`     de ellas, RETIRADAS POR REPETIDAS: ${totalRepetidas} (${pc(totalRepetidas, totalHuecos)} de los blancos)`);
  console.log(`     de ellas, huecos de geometria:     ${totalHuecos - totalRepetidas}`);
  console.log(`  casillas-nivel con al menos una repetida: ${bloquesConRepetida} de ${medibles} (${pc(bloquesConRepetida, medibles)})`);
  console.log(`\n  por disciplina (repetidas / blancos):`);
  for (const [d, v] of porDisciplina) console.log(`     ${d}: ${v.rep} / ${v.huec}`);
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
