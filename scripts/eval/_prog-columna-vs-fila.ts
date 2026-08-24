/**
 * LA REJILLA ENTERA DE SU EJEMPLO, PUESTA EN CRUZ. SOLO LECTURA.
 *
 * Sus tres peldaños del VOCABULARIO (750 -> 900 -> 1.800 m de Z6) salen los tres
 * con `variation_index = 1` y en NIVELES distintos (N1, N5, N10). Si eso es así,
 * su progresión NO es una fila de una rejilla: es una COLUMNA recorrida hacia
 * abajo por los niveles. Aquí se imprime la coordenada entera para verlo, y se
 * mide sobre TODO el catálogo cuál de los dos recorridos reproduce mejor su
 * maniobra de dos ejes (volumen sube / tiempo se devuelve).
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-columna-vs-fila.ts
 */
import { createClient } from "@supabase/supabase-js";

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

interface W { id: number; block_id: number; variation_index: number | null; description: string | null; zone_amount: number | null; recovery_amount: number | null; density: number | null; hardness: number | null }
interface B { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }

const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

/** La salida/descanso escrita, sacada del texto tal cual él la escribe:
 *  `C/45"`, `c/1'30`, `r=100Z1`, `R=200Z1`, `R'=3'`. Se devuelve la lista de
 *  marcas literales para poder decir «cambió el reloj» sin depender de una
 *  columna derivada. NO se reinterpreta ninguna: se comparan como cadenas. */
function marcasDeTiempo(t: string): string[] {
  const s = t.normalize("NFKC").replace(/[’‘´`]/g, "'").replace(/[”“]/g, '"');
  const out: string[] = [];
  const re = /(?:[cC]\s*\/\s*|[rR]'?\s*[:=]\s*)([0-9]+(?:\s*'\s*[0-9]*|\s*"|\s*[a-zA-Z]*[0-9]*)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[0].replace(/\s+/g, "").toLowerCase());
  return out;
}

async function main() {
  const blocks = await pagina<B>((a, b) => db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b));
  const ws = await pagina<W>((a, b) => db.from("workouts").select("id,block_id,variation_index,description,zone_amount,recovery_amount,density,hardness").order("id").range(a, b));
  const { count: cB } = await db.from("workout_blocks").select("*", { count: "exact", head: true });
  const { count: cW } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (blocks.length !== cB || ws.length !== cW) throw new Error(`PAGINACIÓN CORTADA ${blocks.length}/${cB} ${ws.length}/${cW}`);
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const BM = new Map(blocks.map((b) => [b.id, b]));

  const porBloque = new Map<number, W[]>();
  for (const w of ws) { if (w.variation_index != null) porBloque.set(w.block_id, [...(porBloque.get(w.block_id) ?? []), w]); }

  /* ---- 1. su coordenada, entera: natación · Z6 · desarrollo_habilidad ---- */
  const coord = blocks.filter((b) => D[b.discipline_id] === "natacion" && Z[b.zone_id] === "Z6" && O[b.objective_id] === "desarrollo_habilidad").sort((a, b) => a.level_id - b.level_id);
  console.log(`=== natación · Z6 · desarrollo_habilidad — ${coord.length} niveles ===`);
  console.log(`\n--- LA COLUMNA v1, RECORRIDA POR NIVELES (lo que él escribe en el VOCABULARIO) ---`);
  for (const b of coord) {
    const v1 = (porBloque.get(b.id) ?? []).find((w) => w.variation_index === 1);
    if (!v1) { console.log(`  N${b.level_id} · (sin v1)`); continue; }
    console.log(`  N${String(b.level_id).padStart(2)} · zona ${String(v1.zone_amount).padStart(5)} · desc ${String(v1.recovery_amount).padStart(4)} · reloj ${marcasDeTiempo(v1.description ?? "").join(" ")}`);
    console.log(`        ${v1.description}`);
  }
  console.log(`\n--- LA FILA N1, RECORRIDA POR PELDAÑOS (v1..v10) ---`);
  for (const w of (porBloque.get(coord[0].id) ?? []).sort((a, b) => a.variation_index! - b.variation_index!)) {
    console.log(`  v${String(w.variation_index).padStart(2)} · zona ${String(w.zone_amount).padStart(5)} · desc ${String(w.recovery_amount).padStart(4)} · reloj ${marcasDeTiempo(w.description ?? "").join(" ")}`);
    console.log(`        ${w.description}`);
  }

  /* ---- 2. sobre TODO el catálogo: ¿cuál de los dos recorridos sube volumen? --- */
  const porCoord = new Map<string, B[]>();
  for (const b of blocks) { const k = `${b.discipline_id}|${b.zone_id}|${b.objective_id}`; porCoord.set(k, [...(porCoord.get(k) ?? []), b]); }
  for (const a of porCoord.values()) a.sort((x, y) => x.level_id - y.level_id);

  // COLUMNA: mismo variation_index, niveles consecutivos.
  // FILA: mismo bloque, variation_index consecutivo.
  interface Rec { volSube: number; volBaja: number; volIgual: number; relojCambia: number; total: number; los2: number }
  const vacia = (): Rec => ({ volSube: 0, volBaja: 0, volIgual: 0, relojCambia: 0, total: 0, los2: 0 });
  const col = vacia(), fila = vacia();

  const acumula = (r: Rec, x: W, y: W) => {
    if (x.zone_amount == null || y.zone_amount == null) return;
    r.total++;
    const d = y.zone_amount - x.zone_amount;
    if (Math.abs(d) < 1e-6) r.volIgual++; else if (d > 0) r.volSube++; else r.volBaja++;
    const rel = JSON.stringify(marcasDeTiempo(x.description ?? "")) !== JSON.stringify(marcasDeTiempo(y.description ?? ""));
    if (rel) r.relojCambia++;
    if (rel && Math.abs(d) > 1e-6) r.los2++;
  };

  for (const bs of porCoord.values()) {
    for (let i = 1; i < bs.length; i++) {
      const lo = porBloque.get(bs[i - 1].id) ?? [], hi = new Map((porBloque.get(bs[i].id) ?? []).map((w) => [w.variation_index!, w]));
      for (const x of lo) { const y = hi.get(x.variation_index!); if (y) acumula(col, x, y); }
    }
  }
  for (const ps of porBloque.values()) {
    const s = [...ps].sort((a, b) => a.variation_index! - b.variation_index!);
    for (let i = 1; i < s.length; i++) acumula(fila, s[i - 1], s[i]);
  }

  const linea = (n: string, r: Rec) => {
    console.log(`\n  ${n} — ${r.total} transiciones`);
    console.log(`     volumen sube ${pc(r.volSube, r.total)} · igual ${pc(r.volIgual, r.total)} · baja ${pc(r.volBaja, r.total)}`);
    console.log(`     el RELOJ escrito cambia: ${pc(r.relojCambia, r.total)}`);
    console.log(`     LOS DOS a la vez (volumen y reloj): ${pc(r.los2, r.total)}`);
  };
  console.log(`\n=== TODO EL CATÁLOGO: los dos recorridos, con el reloj leído del TEXTO ===`);
  linea("COLUMNA (mismo peldaño, nivel a nivel)", col);
  linea("FILA (mismo nivel, peldaño a peldaño)", fila);

  /* ---- 3. ¿cuántas COLUMNAS completas existen? ---- */
  let colsPosibles = 0, colsCon3 = 0, colsCon6 = 0;
  const largosCol: number[] = [];
  for (const bs of porCoord.values()) {
    if (bs.length < 2) continue;
    for (let v = 1; v <= 10; v++) {
      const n = bs.filter((b) => (porBloque.get(b.id) ?? []).some((w) => w.variation_index === v)).length;
      if (n >= 2) { colsPosibles++; largosCol.push(n); if (n >= 3) colsCon3++; if (n >= 6) colsCon6++; }
    }
  }
  console.log(`\n=== CUÁNTAS COLUMNAS HAY ===`);
  console.log(`  columnas con >=2 niveles: ${colsPosibles} · con >=3: ${colsCon3} · con >=6: ${colsCon6}`);
  console.log(`  coordenadas (disc x zona x obj) con >=2 niveles: ${[...porCoord.values()].filter((b) => b.length >= 2).length} de ${porCoord.size}`);
  console.log(`  casillas-nivel con >=2 peldaños: ${[...porBloque.values()].filter((a) => a.length >= 2).length} de ${porBloque.size}`);
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
