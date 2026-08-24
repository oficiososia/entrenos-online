/**
 * LOS DOS EJES DE LA PROGRESIÓN, MEDIDOS. SOLO LECTURA.
 *
 * La pregunta que decide la forma del diseño: ¿una progresión suya vive dentro
 * de UNA rejilla (un nivel) o cruza niveles?
 *
 * Su propia definición (docs/biblioteca/VOCABULARIO.md) dice que una progresión
 * avanza por DOS ejes a la vez: el VOLUMEN (cuánto se nada) y el TIEMPO (con
 * cuánto se sale, cuánto se descansa). Así que la pregunta se puede contestar
 * midiendo dónde se mueven esos dos ejes:
 *
 *   EJE A — dentro de un `workout_blocks` (UN nivel), de peldaño a peldaño
 *           (`variation_index` v1 -> v2 -> ...).
 *   EJE B — entre niveles, comparando el MISMO peldaño (mismo variation_index)
 *           de N contra N+1 en la misma coordenada.
 *
 * Si el eje del tiempo solo se mueve dentro del nivel, una progresión suya no
 * puede cruzar niveles sin perder la mitad de lo que él llama progresión.
 *
 * Y una comprobación aparte, decisiva porque es SU ejemplo: dónde viven en la
 * base los tres peldaños que él escribe en el VOCABULARIO (750 -> 900 -> 1.800 m).
 *
 * Columnas medidas ya persistidas (`metrics_computed_at`): `zone_amount` es el
 * volumen EN ZONA; `recovery_amount` el descanso; `density` y `continuity` las
 * dos medidas del motor. No se recalcula nada aquí.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-ejes.ts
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

interface W {
  id: number; block_id: number; variation_index: number | null; description: string | null;
  zone_amount: number | null; recovery_amount: number | null; density: number | null;
  continuity: number | null; hardness: number | null; longest_bout: number | null; pieces: number | null;
  metrics_computed_at: string | null;
}
interface B { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number; family_id: string | null }

const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
const norm = (s: string) => s.normalize("NFKC").replace(/[’‘´`]/g, "'").replace(/[”“]/g, '"').toLowerCase().replace(/\s+/g, " ").trim();
const soloAlnum = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");

/** Distinto de verdad, no ruido de coma flotante. */
const cambia = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) > 1e-6;

async function main() {
  const blocks = await pagina<B>((a, b) => db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,family_id").order("id").range(a, b));
  const ws = await pagina<W>((a, b) => db.from("workouts").select("id,block_id,variation_index,description,zone_amount,recovery_amount,density,continuity,hardness,longest_bout,pieces,metrics_computed_at").order("id").range(a, b));
  const { count: cB } = await db.from("workout_blocks").select("*", { count: "exact", head: true });
  const { count: cW } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (blocks.length !== cB || ws.length !== cW) throw new Error(`PAGINACIÓN CORTADA: ${blocks.length}/${cB} · ${ws.length}/${cW}`);

  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const BM = new Map(blocks.map((b) => [b.id, b]));

  console.log("=== POBLACIÓN ===");
  console.log(`${blocks.length} casillas-nivel (count ${cB}) · ${ws.length} peldaños (count ${cW})`);
  const medidos = ws.filter((w) => w.metrics_computed_at != null && w.zone_amount != null);
  console.log(`peldaños CON medidas persistidas: ${medidos.length} (${pc(medidos.length, ws.length)}) — el resto sale de toda cuenta que use medidas`);
  const conIndice = ws.filter((w) => w.variation_index != null);
  console.log(`peldaños con variation_index: ${conIndice.length} (${pc(conIndice.length, ws.length)})`);

  /* ------------------------------------------ EJE A — dentro de UN nivel */
  const porBloque = new Map<number, W[]>();
  for (const w of ws) {
    if (w.variation_index == null) continue;
    porBloque.set(w.block_id, [...(porBloque.get(w.block_id) ?? []), w]);
  }
  for (const a of porBloque.values()) a.sort((x, y) => (x.variation_index! - y.variation_index!));

  let aT = 0, aVol = 0, aTiempo = 0, aLos2 = 0, aNinguno = 0, aSaltados = 0;
  const aVolPct: number[] = [];
  for (const ps of porBloque.values()) {
    for (let i = 1; i < ps.length; i++) {
      const x = ps[i - 1], y = ps[i];
      if (x.zone_amount == null || y.zone_amount == null || x.density == null || y.density == null) { aSaltados++; continue; }
      aT++;
      const v = cambia(x.zone_amount, y.zone_amount);
      // El eje del TIEMPO: el descanso/salida. `recovery_amount` es el descanso
      // medido; `density` lo resume contra el trabajo. Se exige que se mueva
      // alguno de los dos para no depender de una sola columna.
      const t = cambia(x.recovery_amount, y.recovery_amount) || cambia(x.density, y.density);
      if (v && t) aLos2++; else if (v) aVol++; else if (t) aTiempo++; else aNinguno++;
      if (x.zone_amount > 0) aVolPct.push((100 * (y.zone_amount - x.zone_amount)) / x.zone_amount);
    }
  }
  console.log(`\n=== EJE A — DENTRO DE UN NIVEL (peldaño a peldaño, ${porBloque.size} casillas) ===`);
  console.log(`transiciones medibles ${aT} (saltadas por falta de medida: ${aSaltados})`);
  console.log(`  mueve LOS DOS ejes (volumen y tiempo): ${aLos2} (${pc(aLos2, aT)})`);
  console.log(`  mueve SOLO volumen:                    ${aVol} (${pc(aVol, aT)})`);
  console.log(`  mueve SOLO tiempo:                     ${aTiempo} (${pc(aTiempo, aT)})`);
  console.log(`  no mueve ninguno de los dos:           ${aNinguno} (${pc(aNinguno, aT)})`);
  console.log(`  -> alguna vez el TIEMPO se mueve: ${aLos2 + aTiempo} (${pc(aLos2 + aTiempo, aT)})`);
  {
    const s = [...aVolPct].sort((a, b) => a - b);
    console.log(`  salto de volumen: mediana ${s[Math.floor(s.length / 2)]?.toFixed(1)}% · iguales ${pc(aVolPct.filter((x) => Math.abs(x) < 1e-6).length, aVolPct.length)} · bajan ${pc(aVolPct.filter((x) => x < -1e-6).length, aVolPct.length)}`);
  }

  /* ------------------------------------------- EJE B — entre NIVELES */
  const porCoord = new Map<string, B[]>();
  for (const b of blocks) {
    const k = `${b.discipline_id}|${b.zone_id}|${b.objective_id}`;
    porCoord.set(k, [...(porCoord.get(k) ?? []), b]);
  }
  for (const a of porCoord.values()) a.sort((x, y) => x.level_id - y.level_id);

  let bT = 0, bVol = 0, bTiempo = 0, bLos2 = 0, bNinguno = 0, bTextoIgual = 0, bSaltados = 0;
  const bVolPct: number[] = [];
  for (const bs of porCoord.values()) {
    for (let i = 1; i < bs.length; i++) {
      const lo = porBloque.get(bs[i - 1].id) ?? [], hi = porBloque.get(bs[i].id) ?? [];
      const hiPorV = new Map(hi.map((w) => [w.variation_index!, w]));
      for (const x of lo) {
        const y = hiPorV.get(x.variation_index!);
        if (!y) continue;
        if (x.zone_amount == null || y.zone_amount == null || x.density == null || y.density == null) { bSaltados++; continue; }
        bT++;
        if (x.description && y.description && soloAlnum(x.description) === soloAlnum(y.description)) bTextoIgual++;
        const v = cambia(x.zone_amount, y.zone_amount);
        const t = cambia(x.recovery_amount, y.recovery_amount) || cambia(x.density, y.density);
        if (v && t) bLos2++; else if (v) bVol++; else if (t) bTiempo++; else bNinguno++;
        if (x.zone_amount > 0) bVolPct.push((100 * (y.zone_amount - x.zone_amount)) / x.zone_amount);
      }
    }
  }
  console.log(`\n=== EJE B — ENTRE NIVELES (mismo peldaño, N contra N+1) ===`);
  console.log(`pares medibles ${bT} (saltados: ${bSaltados})`);
  console.log(`  mueve LOS DOS ejes: ${bLos2} (${pc(bLos2, bT)})`);
  console.log(`  mueve SOLO volumen: ${bVol} (${pc(bVol, bT)})`);
  console.log(`  mueve SOLO tiempo:  ${bTiempo} (${pc(bTiempo, bT)})`);
  console.log(`  no mueve ninguno:   ${bNinguno} (${pc(bNinguno, bT)})`);
  console.log(`  TEXTO LITERALMENTE IDÉNTICO entre N y N+1: ${bTextoIgual} (${pc(bTextoIgual, bT)})`);
  {
    const s = [...bVolPct].sort((a, b) => a - b);
    console.log(`  salto de volumen: mediana ${s[Math.floor(s.length / 2)]?.toFixed(1)}% · iguales ${pc(bVolPct.filter((x) => Math.abs(x) < 1e-6).length, bVolPct.length)}`);
  }

  /* ---------------- ¿Cuánta rejilla hay de verdad? longitud de las espinas */
  const largos = [...porBloque.values()].map((a) => a.length).sort((a, b) => a - b);
  console.log(`\n=== LONGITUD DE LA ESPINA (peldaños por casilla-nivel) ===`);
  console.log(`  mediana ${largos[Math.floor(largos.length / 2)]} · máx ${largos[largos.length - 1]} · con >=3 peldaños: ${largos.filter((x) => x >= 3).length}/${largos.length} (${pc(largos.filter((x) => x >= 3).length, largos.length)}) · con >=6: ${pc(largos.filter((x) => x >= 6).length, largos.length)}`);

  /* --------------------------------------- SU EJEMPLO, los tres peldaños */
  console.log(`\n=== SUS TRES PELDAÑOS DEL VOCABULARIO, buscados literalmente ===`);
  const suyos = [
    { m: "750 m · salida 45\"", pat: '3x(100Z6 r=100Z1 + 6x25 Z6 C/45"' },
    { m: "900 m · salida 30\"", pat: '3x(150Z6 r=100Z1 + 6x25 Z6 C/30"' },
    { m: "1.800 m · salida 1'", pat: "3x(200Z6 r=100Z1 + 8x50 Z6 C/1'" },
  ];
  for (const s of suyos) {
    const k = soloAlnum(s.pat);
    const hits = ws.filter((w) => w.description && soloAlnum(w.description).includes(k));
    console.log(`\n  ${s.m}   "${s.pat}"  -> ${hits.length} peldaños`);
    for (const h of hits) {
      const b = BM.get(h.block_id)!;
      console.log(`     bloque ${b.id} · ${D[b.discipline_id]} ${Z[b.zone_id]} ${O[b.objective_id]} N${b.level_id} · v${h.variation_index} · zona ${h.zone_amount} · desc ${h.recovery_amount} · ${h.description}`);
    }
  }

  /* ------- y la casilla de la pantalla: natación · Z6 · mantenimiento · N10 */
  console.log(`\n=== LA CASILLA QUE SE MIRA EN PANTALLA: natación · Z6 · mantenimiento · N10 ===`);
  const objMant = Object.entries(O).find(([, c]) => c === "mantenimiento")?.[0];
  const discNat = Object.entries(D).find(([, c]) => c === "natacion")?.[0];
  const zonaZ6 = Object.entries(Z).find(([, c]) => c === "Z6")?.[0];
  const cands = blocks.filter((b) => String(b.discipline_id) === discNat && String(b.objective_id) === objMant && Z[b.zone_id] === "Z6");
  console.log(`  casillas-nivel de natación·Z6·mantenimiento: ${cands.length} (niveles ${cands.map((c) => c.level_id).join(",")})`);
  const n10 = cands.find((c) => c.level_id === 10);
  if (n10) {
    const ps = porBloque.get(n10.id) ?? [];
    console.log(`  bloque ${n10.id} (N10) · ${ps.length} peldaños:`);
    for (const p of ps) console.log(`     v${p.variation_index} · zona ${p.zone_amount} · desc ${p.recovery_amount} · dens ${p.density?.toFixed(3)} · cont ${p.continuity?.toFixed(3)} · ${p.description}`);
  } else console.log(`  NO HAY N10 en esa coordenada (zonaZ6 id=${zonaZ6})`);
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
