/**
 * EL REPARTO: ¿cuántas progresiones suyas son COLUMNA (cruzan niveles) y
 * cuántas son FILA (viven en un nivel)? SOLO LECTURA.
 *
 * Definición usada, la que ya aguantó la medida en `_progresion-nueva.md` §3.3:
 * una progresión es una secuencia ordenada de >=3 peldaños en el mismo carril
 * donde AL MENOS UNA palanca se mueve siempre en el mismo sentido. Aquí las
 * palancas son las dos suyas del VOCABULARIO:
 *   - VOLUMEN: `zone_amount` (el volumen EN ZONA, ya medido y persistido)
 *   - TIEMPO : el reloj escrito (`C/45"`, `r=100Z1`, `R'=3'`) leído del texto,
 *              más `recovery_amount` como segunda vía.
 *
 * Y la prueba que de verdad importa para el diseño: ¿en cuál de los dos
 * recorridos se ven LOS DOS EJES moverse? Porque él dice que la progresión
 * avanza por los dos, y un contenedor que solo enseñe uno se queda corto.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-reparto.ts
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

interface W { id: number; block_id: number; variation_index: number | null; description: string | null; zone_amount: number | null; recovery_amount: number | null; density: number | null }
interface B { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }

const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

function marcasDeTiempo(t: string): string {
  const s = t.normalize("NFKC").replace(/[’‘´`]/g, "'").replace(/[”“]/g, '"');
  const out: string[] = [];
  const re = /(?:[cC]\s*\/\s*|[rR]'?\s*[:=]\s*)([0-9]+(?:\s*'\s*[0-9]*|\s*"|\s*[a-zA-Z]*[0-9]*)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[0].replace(/\s+/g, "").toLowerCase());
  return out.join("|");
}

/** Monótona no estricta con al menos un movimiento real. */
function monotona(xs: (number | null)[]): "sube" | "baja" | null {
  const v = xs.filter((x): x is number => x != null);
  if (v.length < 3) return null;
  let sube = true, baja = true, muevo = false;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    if (Math.abs(d) > 1e-6) muevo = true;
    if (d < -1e-6) sube = false;
    if (d > 1e-6) baja = false;
  }
  if (!muevo) return null;
  return sube ? "sube" : baja ? "baja" : null;
}

interface Sec { clase: "columna" | "fila"; carril: string; n: number; vol: (number | null)[]; reloj: string[]; rec: (number | null)[] }

async function main() {
  const blocks = await pagina<B>((a, b) => db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b));
  const ws = await pagina<W>((a, b) => db.from("workouts").select("id,block_id,variation_index,description,zone_amount,recovery_amount,density").order("id").range(a, b));
  const { count: cB } = await db.from("workout_blocks").select("*", { count: "exact", head: true });
  const { count: cW } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (blocks.length !== cB || ws.length !== cW) throw new Error(`PAGINACIÓN CORTADA ${blocks.length}/${cB} ${ws.length}/${cW}`);
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));

  const porBloque = new Map<number, W[]>();
  for (const w of ws) { if (w.variation_index != null) porBloque.set(w.block_id, [...(porBloque.get(w.block_id) ?? []), w]); }
  for (const a of porBloque.values()) a.sort((x, y) => x.variation_index! - y.variation_index!);

  const porCoord = new Map<string, B[]>();
  for (const b of blocks) { const k = `${D[b.discipline_id]}|${Z[b.zone_id]}|${O[b.objective_id]}`; porCoord.set(k, [...(porCoord.get(k) ?? []), b]); }
  for (const a of porCoord.values()) a.sort((x, y) => x.level_id - y.level_id);

  const secs: Sec[] = [];
  // COLUMNAS: mismo variation_index, niveles en orden.
  for (const [k, bs] of porCoord) {
    for (let v = 1; v <= 10; v++) {
      const ps = bs.map((b) => (porBloque.get(b.id) ?? []).find((w) => w.variation_index === v)).filter((w): w is W => !!w);
      if (ps.length >= 3) secs.push({ clase: "columna", carril: `${k}|v${v}`, n: ps.length, vol: ps.map((p) => p.zone_amount), reloj: ps.map((p) => marcasDeTiempo(p.description ?? "")), rec: ps.map((p) => p.recovery_amount) });
    }
  }
  // FILAS: mismo bloque, variation_index en orden.
  for (const [id, ps] of porBloque) {
    if (ps.length < 3) continue;
    const b = blocks.find((x) => x.id === id)!;
    secs.push({ clase: "fila", carril: `${D[b.discipline_id]}|${Z[b.zone_id]}|${O[b.objective_id]}|N${b.level_id}`, n: ps.length, vol: ps.map((p) => p.zone_amount), reloj: ps.map((p) => marcasDeTiempo(p.description ?? "")), rec: ps.map((p) => p.recovery_amount) });
  }

  for (const clase of ["columna", "fila"] as const) {
    const g = secs.filter((s) => s.clase === clase);
    let esProg = 0, volMon = 0, relojMueve = 0, los2Mueven = 0, relojMonRec = 0, planas = 0;
    for (const s of g) {
      const vm = monotona(s.vol);
      const rm = monotona(s.rec);
      const relojCambios = s.reloj.slice(1).filter((r, i) => r !== s.reloj[i]).length;
      const volCambios = s.vol.slice(1).filter((v, i) => v != null && s.vol[i] != null && Math.abs(v - s.vol[i]!) > 1e-6).length;
      if (vm) volMon++;
      if (rm) relojMonRec++;
      if (relojCambios > 0) relojMueve++;
      if (relojCambios > 0 && volCambios > 0) los2Mueven++;
      if (relojCambios === 0 && volCambios === 0) planas++;
      if (vm || rm || relojCambios >= 2) esProg++;
    }
    console.log(`\n=== ${clase.toUpperCase()}S con >=3 peldaños: ${g.length} ===`);
    console.log(`  volumen MONÓTONO (sube o baja siempre): ${volMon} (${pc(volMon, g.length)})`);
    console.log(`  descanso MONÓTONO:                      ${relojMonRec} (${pc(relojMonRec, g.length)})`);
    console.log(`  el reloj escrito cambia alguna vez:     ${relojMueve} (${pc(relojMueve, g.length)})`);
    console.log(`  SE MUEVEN LOS DOS EJES a lo largo:      ${los2Mueven} (${pc(los2Mueven, g.length)})  <- la maniobra que él describe`);
    console.log(`  planas del todo (ni volumen ni reloj):  ${planas} (${pc(planas, g.length)})`);
    console.log(`  pasan la definición de progresión:      ${esProg} (${pc(esProg, g.length)})`);
  }

  /* --- ¿cuántas COLUMNAS tienen contenido propio y no son copia del nivel de al lado? --- */
  let colsConCambio = 0, colsCopia = 0;
  for (const s of secs.filter((x) => x.clase === "columna")) {
    const cambios = s.vol.slice(1).filter((v, i) => v != null && s.vol[i] != null && Math.abs(v - s.vol[i]!) > 1e-6).length;
    if (cambios === 0) colsCopia++; else colsConCambio++;
  }
  console.log(`\n=== COLUMNAS: ¿progresan de verdad o son copia? ===`);
  console.log(`  columnas donde el volumen se mueve al menos una vez: ${colsConCambio} (${pc(colsConCambio, colsConCambio + colsCopia)})`);
  console.log(`  columnas con el volumen CLAVADO en los 10 niveles:   ${colsCopia} (${pc(colsCopia, colsConCambio + colsCopia)})`);

  /* --- las 10 columnas y las 10 filas con los dos ejes más vivos --- */
  const conAmbos = secs.filter((s) => {
    const rc = s.reloj.slice(1).filter((r, i) => r !== s.reloj[i]).length;
    const vc = s.vol.slice(1).filter((v, i) => v != null && s.vol[i] != null && Math.abs(v - s.vol[i]!) > 1e-6).length;
    return rc > 0 && vc > 0;
  });
  for (const clase of ["columna", "fila"] as const) {
    console.log(`\n--- 6 ${clase}s con los dos ejes vivos ---`);
    for (const s of conAmbos.filter((x) => x.clase === clase).slice(0, 6)) {
      console.log(`  ${s.carril} (${s.n})  vol ${s.vol.join("/")}`);
      console.log(`      reloj ${s.reloj.map((r) => r || "-").join("  ")}`);
    }
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
