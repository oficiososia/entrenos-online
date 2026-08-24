/**
 * ¿UNA PROGRESIÓN SUYA VIVE DENTRO DE UNA REJILLA (UN NIVEL) O CRUZA NIVELES?
 * SOLO LECTURA. Ni un UPDATE, ni un INSERT, ni una llamada a ningún modelo.
 *
 * Se le preguntó y no contestó. Así que se contesta MIDIENDO sobre lo que él
 * escribió de verdad, no sobre el catálogo ya ordenado (el catálogo no tiene
 * fechas: `workouts.created_at` es cuándo se importó, no cuándo lo escribió).
 *
 * La cadena de la medida:
 *   1. Su histórico crudo de TrainingPeaks (dos temporadas, con FECHA).
 *   2. Cada texto se casa con un peldaño del catálogo por texto normalizado.
 *      → de ahí sale su casilla: (disciplina, zona, objetivo, NIVEL) + peldaño.
 *   3. Se recorre en orden de fecha y se parten TRAMOS por carril
 *      (misma disciplina + misma zona) con un hueco máximo.
 *   4. Por cada tramo: ¿se queda en UN `workout_blocks` (un nivel), o cruza?
 *
 * PostgREST corta en 1.000 filas y `.limit()` no lo levanta: todo con `.range()`.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-cruza-niveles.ts
 */
import { readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

/** El hueco que rompe una secuencia. PARÁMETRO SUYO, no criterio mío: aquí se
 *  usa 21 días porque es el que ya se usó en `_progresion-nueva.md` §3.3, y se
 *  barren 14/21/35 para enseñar cuánto depende la respuesta de ese número. */
const HUECOS_DIAS = [14, 21, 35];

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

/* ---------------------------------------------------------------- CSV crudo */
function parseCsvLinea(linea: string): string[] {
  const out: string[] = [];
  let cur = "";
  let dentro = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (dentro) {
      if (c === '"') {
        if (linea[i + 1] === '"') { cur += '"'; i++; } else dentro = false;
      } else cur += c;
    } else if (c === '"') dentro = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

interface FilaCruda { fecha: string; tipo: string; texto: string; titulo: string; temporada: string }

function leerCsv(ruta: string, temporada: string): FilaCruda[] {
  const txt = readFileSync(ruta, "utf8").replace(/\r/g, "");
  const lineas = txt.split("\n").filter((l) => l.trim().length > 0);
  const cab = parseCsvLinea(lineas[0]);
  const iTit = cab.indexOf("Title");
  const iTipo = cab.indexOf("WorkoutType");
  const iDesc = cab.indexOf("WorkoutDescription");
  const iDia = cab.indexOf("WorkoutDay");
  if (iTipo < 0 || iDesc < 0 || iDia < 0) throw new Error(`cabecera inesperada en ${ruta}`);
  return lineas.slice(1).map((l) => {
    const c = parseCsvLinea(l);
    return { fecha: c[iDia] ?? "", tipo: c[iTipo] ?? "", texto: c[iDesc] ?? "", titulo: c[iTit] ?? "", temporada };
  });
}

const TIPO_A_DISC: Record<string, string> = { Swim: "natacion", Bike: "ciclismo", Run: "carrera" };

/* ------------------------------------------------- normalización para casar */
/** Une comillas tipográficas, minúsculas, y aplasta espacios. Nada más:
 *  cualquier normalización agresiva casaría textos que NO son el mismo entreno. */
function norm(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u2019\u2018\u00b4`]/g, "'")
    .replace(/[\u201d\u201c]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
/** Segunda vía, más laxa: fuera TODO lo que no sea alfanumérico. Se reporta
 *  aparte para que se vea cuánto añade y cuánto podría estar casando de más. */
function normDuro(s: string): string {
  return norm(s).replace(/[^a-z0-9]/g, "");
}

interface Peldano { id: number; block_id: number; variation_index: number | null; description: string | null }
interface Bloque { id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number; family_id: string | null }

async function main() {
  /* ---------------------------------------------------------- 1. el catálogo */
  const blocks = await pagina<Bloque>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,family_id").order("id").range(a, b),
  );
  const ws = await pagina<Peldano>((a, b) =>
    db.from("workouts").select("id,block_id,variation_index,description").order("id").range(a, b),
  );
  const { count: cBlocks } = await db.from("workout_blocks").select("*", { count: "exact", head: true });
  const { count: cWs } = await db.from("workouts").select("*", { count: "exact", head: true });
  if (blocks.length !== cBlocks || ws.length !== cWs) {
    throw new Error(`PAGINACIÓN CORTADA: blocks ${blocks.length}/${cBlocks}, workouts ${ws.length}/${cWs}`);
  }

  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const O = Object.fromEntries((await db.from("objectives").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const B = new Map(blocks.map((b) => [b.id, b]));

  // índice texto→peldaños. Un mismo texto puede estar en VARIAS casillas.
  const porTexto = new Map<string, Peldano[]>();
  const porTextoDuro = new Map<string, Peldano[]>();
  for (const w of ws) {
    if (!w.description) continue;
    const k1 = norm(w.description);
    if (k1) porTexto.set(k1, [...(porTexto.get(k1) ?? []), w]);
    const k2 = normDuro(w.description);
    if (k2) porTextoDuro.set(k2, [...(porTextoDuro.get(k2) ?? []), w]);
  }

  /* ------------------------------------------------------- 2. su texto crudo */
  const crudo = [
    ...leerCsv("C:/Users/migue/Desktop/historico-tp/y2425/workouts.csv", "y2425"),
    ...leerCsv("C:/Users/migue/Desktop/historico-tp/y2526/workouts.csv", "y2526"),
  ];
  const utiles = crudo.filter((r) => TIPO_A_DISC[r.tipo] && r.texto.trim().length > 0 && r.fecha);
  console.log("=== POBLACIÓN ===");
  console.log(`catálogo: ${blocks.length} casillas-nivel (count exacto ${cBlocks}) · ${ws.length} peldaños (count exacto ${cWs})`);
  console.log(`crudo:    ${crudo.length} filas → ${utiles.length} de nado/bici/carrera CON descripción y fecha`);
  const porTipo = new Map<string, number>();
  for (const r of utiles) porTipo.set(r.tipo, (porTipo.get(r.tipo) ?? 0) + 1);
  console.log(`          por disciplina: ${[...porTipo].map(([k, v]) => `${TIPO_A_DISC[k]} ${v}`).join(" · ")}`);

  /* ------------------------------------------------------------ 3. el casado */
  interface Casado { fecha: string; disc: string; texto: string; via: "exacto" | "duro"; ws: Peldano[]; ambiguoNivel: boolean }
  const casados: Casado[] = [];
  let sinCasar = 0;
  let ambiguos = 0;
  for (const r of utiles) {
    const k = norm(r.texto);
    let hit = porTexto.get(k);
    let via: "exacto" | "duro" = "exacto";
    if (!hit) { hit = porTextoDuro.get(normDuro(r.texto)); via = "duro"; }
    if (!hit || hit.length === 0) { sinCasar++; continue; }
    const nivelesDistintos = new Set(hit.map((w) => B.get(w.block_id)?.level_id));
    const casillasDistintas = new Set(hit.map((w) => w.block_id));
    if (casillasDistintas.size > 1) ambiguos++;
    casados.push({ fecha: r.fecha, disc: TIPO_A_DISC[r.tipo], texto: r.texto, via, ws: hit, ambiguoNivel: nivelesDistintos.size > 1 });
  }
  const exactos = casados.filter((c) => c.via === "exacto").length;
  console.log(`\n=== CASADO texto crudo -> peldaño del catálogo ===`);
  console.log(`casados:   ${casados.length}/${utiles.length} (${((100 * casados.length) / utiles.length).toFixed(1)}%)  ·  exacto ${exactos}, laxo ${casados.length - exactos}`);
  console.log(`sin casar: ${sinCasar}  (${((100 * sinCasar) / utiles.length).toFixed(1)}%)`);
  console.log(`casados a MÁS DE UNA casilla: ${ambiguos} (${((100 * ambiguos) / Math.max(1, casados.length)).toFixed(1)}%) — de ésos, con NIVELES distintos: ${casados.filter((c) => c.ambiguoNivel).length}`);

  /* --------------------------------- 4. tramos por carril y orden de fecha */
  interface Punto { fecha: string; disc: string; zona: string; obj: string; nivel: number; bloque: number; peldano: number | null; familia: string | null; texto: string; ambiguo: boolean }
  const puntos: Punto[] = [];
  for (const c of casados) {
    const cand = c.ws
      .map((w) => ({ w, b: B.get(w.block_id)! }))
      .filter((x) => x.b && D[x.b.discipline_id] === c.disc)
      .sort((a, b2) => a.b.level_id - b2.b.level_id);
    if (!cand.length) continue;
    const { w, b } = cand[0];
    puntos.push({
      fecha: c.fecha, disc: D[b.discipline_id], zona: Z[b.zone_id], obj: O[b.objective_id],
      nivel: b.level_id, bloque: b.id, peldano: w.variation_index, familia: b.family_id, texto: c.texto, ambiguo: c.ambiguoNivel,
    });
  }
  puntos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  console.log(`\npuntos con casilla resuelta y coherente en disciplina: ${puntos.length}  (ambiguos en nivel: ${puntos.filter((p) => p.ambiguo).length})`);

  const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const pc = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

  for (const HUECO of HUECOS_DIAS) {
    const carriles = new Map<string, Punto[]>();
    for (const p of puntos) {
      const k = `${p.disc}|${p.zona}`;
      carriles.set(k, [...(carriles.get(k) ?? []), p]);
    }
    interface Tramo { carril: string; ps: Punto[] }
    const tramos: Tramo[] = [];
    for (const [k, ps] of carriles) {
      let cur: Punto[] = [];
      for (const p of ps) {
        if (cur.length && dias(cur[cur.length - 1].fecha, p.fecha) > HUECO) { tramos.push({ carril: k, ps: cur }); cur = []; }
        cur.push(p);
      }
      if (cur.length) tramos.push({ carril: k, ps: cur });
    }
    const conDos = tramos.filter((t) => t.ps.length >= 2);
    const conTres = tramos.filter((t) => t.ps.length >= 3);

    let unNivel = 0, cruzaNivel = 0, cruzaObjetivo = 0;
    let transTotal = 0, transMismoBloque = 0, transMismoNivelOtroBloque = 0, transOtroNivel = 0, transOtroObjetivo = 0;
    const saltosNivel: number[] = [];
    for (const t of conDos) {
      const nivs = new Set(t.ps.map((p) => p.nivel));
      const objs = new Set(t.ps.map((p) => p.obj));
      if (objs.size > 1) cruzaObjetivo++;
      else if (nivs.size > 1) cruzaNivel++;
      else unNivel++;
      for (let i = 1; i < t.ps.length; i++) {
        const a = t.ps[i - 1], b2 = t.ps[i];
        transTotal++;
        if (a.obj !== b2.obj) transOtroObjetivo++;
        else if (a.nivel !== b2.nivel) { transOtroNivel++; saltosNivel.push(b2.nivel - a.nivel); }
        else if (a.bloque !== b2.bloque) transMismoNivelOtroBloque++;
        else transMismoBloque++;
      }
    }
    console.log(`\n=== HUECO ${HUECO} DÍAS ===`);
    console.log(`tramos: ${tramos.length} · con >=2 sesiones: ${conDos.length} · con >=3: ${conTres.length}`);
    console.log(`  tramos (>=2) en UN SOLO NIVEL:            ${unNivel} (${pc(unNivel, conDos.length)})`);
    console.log(`  tramos (>=2) que CRUZAN NIVEL (mismo obj):${cruzaNivel} (${pc(cruzaNivel, conDos.length)})`);
    console.log(`  tramos (>=2) que cruzan OBJETIVO:         ${cruzaObjetivo} (${pc(cruzaObjetivo, conDos.length)})`);
    console.log(`  transiciones ${transTotal}: mismo bloque ${transMismoBloque} (${pc(transMismoBloque, transTotal)}) · mismo nivel otro bloque ${transMismoNivelOtroBloque} (${pc(transMismoNivelOtroBloque, transTotal)}) · OTRO NIVEL ${transOtroNivel} (${pc(transOtroNivel, transTotal)}) · otro objetivo ${transOtroObjetivo} (${pc(transOtroObjetivo, transTotal)})`);
    if (saltosNivel.length) {
      const sub = saltosNivel.filter((s) => s > 0).length, baj = saltosNivel.filter((s) => s < 0).length;
      const abs = saltosNivel.map(Math.abs).sort((a, b2) => a - b2);
      console.log(`  saltos de nivel: ${saltosNivel.length} · suben ${sub} · bajan ${baj} · |salto| mediana ${abs[Math.floor(abs.length / 2)]} · =1 el ${pc(abs.filter((x) => x === 1).length, abs.length)}`);
    }
    if (HUECO === 21) {
      console.log(`\n  --- los 14 tramos más largos (hueco 21) ---`);
      for (const t of [...conDos].sort((a, b2) => b2.ps.length - a.ps.length).slice(0, 14)) {
        const s = t.ps.map((p) => `N${p.nivel}${p.peldano != null ? `v${p.peldano}` : ""}`).join(" -> ");
        console.log(`  ${t.carril} [${t.ps[0].fecha} -> ${t.ps[t.ps.length - 1].fecha}] ${t.ps.length} ses · objs {${[...new Set(t.ps.map((p) => p.obj))].join(",")}} · bloques {${[...new Set(t.ps.map((p) => p.bloque))].length}}`);
        console.log(`      ${s}`);
      }
    }
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
