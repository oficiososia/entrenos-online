/**
 * SOLO LECTURA. ¿Por qué solo casa el 5%? Sonda del PUENTE entre su texto crudo
 * de TrainingPeaks y el texto ya limpiado del catálogo.
 *
 * Enseña, sin interpretar: 12 crudos con su mejor candidato del catálogo por
 * contención, y el reparto de cuántos crudos CONTIENEN literalmente un texto
 * del catálogo. Si el catálogo es "la serie principal extraída del crudo", la
 * contención tiene que salir alta; si no sale, el puente no es ése.
 */
import { readFileSync } from "node:fs";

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

function parseCsvLinea(linea: string): string[] {
  const out: string[] = [];
  let cur = "";
  let dentro = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (dentro) {
      if (c === '"') { if (linea[i + 1] === '"') { cur += '"'; i++; } else dentro = false; }
      else cur += c;
    } else if (c === '"') dentro = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

function norm(s: string): string {
  return s.normalize("NFKC")
    .replace(/[\u2019\u2018\u00b4`]/g, "'")
    .replace(/[\u201d\u201c]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .toLowerCase().replace(/\s+/g, " ").trim();
}
const soloAlnum = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");

const TIPO_A_DISC: Record<string, string> = { Swim: "natacion", Bike: "ciclismo", Run: "carrera" };

async function main() {
  const blocks = await pagina<{ id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number }>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b));
  const ws = await pagina<{ id: number; block_id: number; variation_index: number | null; description: string | null }>((a, b) =>
    db.from("workouts").select("id,block_id,variation_index,description").order("id").range(a, b));
  const D = Object.fromEntries((await db.from("disciplines").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const Z = Object.fromEntries((await db.from("zones").select("id,code")).data!.map((x) => [x.id as number, x.code as string]));
  const B = new Map(blocks.map((b) => [b.id, b]));

  const cat = ws.filter((w) => w.description && soloAlnum(w.description).length >= 8)
    .map((w) => ({ w, b: B.get(w.block_id)!, key: soloAlnum(w.description!) }))
    .filter((x) => x.b);

  const filas: { fecha: string; disc: string; texto: string }[] = [];
  for (const [ruta] of [["C:/Users/migue/Desktop/historico-tp/y2425/workouts.csv"], ["C:/Users/migue/Desktop/historico-tp/y2526/workouts.csv"]]) {
    const txt = readFileSync(ruta, "utf8").replace(/\r/g, "");
    const lineas = txt.split("\n").filter((l) => l.trim());
    const cab = parseCsvLinea(lineas[0]);
    const iTipo = cab.indexOf("WorkoutType"), iDesc = cab.indexOf("WorkoutDescription"), iDia = cab.indexOf("WorkoutDay");
    for (const l of lineas.slice(1)) {
      const c = parseCsvLinea(l);
      if (TIPO_A_DISC[c[iTipo]] && c[iDesc]?.trim() && c[iDia]) filas.push({ fecha: c[iDia], disc: TIPO_A_DISC[c[iTipo]], texto: c[iDesc] });
    }
  }

  let conContenido = 0, sinNada = 0;
  const ejemplos: string[] = [];
  const cobertura: number[] = [];
  for (const f of filas) {
    const k = soloAlnum(f.texto);
    const hits = cat.filter((x) => D[x.b.discipline_id] === f.disc && k.includes(x.key));
    if (hits.length) {
      conContenido++;
      const mejor = hits.sort((a, b) => b.key.length - a.key.length)[0];
      cobertura.push(mejor.key.length / Math.max(1, k.length));
      if (ejemplos.length < 12) {
        ejemplos.push(`CRUDO  [${f.fecha} ${f.disc}] ${f.texto.slice(0, 150)}\n  CAT  N${mejor.b.level_id} v${mejor.w.variation_index} ${Z[mejor.b.zone_id]} · ${mejor.w.description?.slice(0, 130)}\n  cubre ${(100 * mejor.key.length / Math.max(1, k.length)).toFixed(0)}% del crudo · candidatos ${hits.length}`);
      }
    } else sinNada++;
  }
  console.log(`filas crudas útiles: ${filas.length}`);
  console.log(`crudos que CONTIENEN literalmente algún texto del catálogo: ${conContenido} (${((100 * conContenido) / filas.length).toFixed(1)}%)`);
  console.log(`crudos sin ninguna contención: ${sinNada} (${((100 * sinNada) / filas.length).toFixed(1)}%)`);
  if (cobertura.length) {
    const s = [...cobertura].sort((a, b) => a - b);
    console.log(`cobertura del crudo por su mejor candidato: mediana ${(100 * s[Math.floor(s.length / 2)]).toFixed(0)}% · p25 ${(100 * s[Math.floor(s.length * 0.25)]).toFixed(0)}% · p75 ${(100 * s[Math.floor(s.length * 0.75)]).toFixed(0)}%`);
  }
  console.log(`\n--- 12 ejemplos ---`);
  for (const e of ejemplos) console.log(e + "\n");

  // Y la comprobación decisiva: SUS TRES PELDAÑOS del VOCABULARIO.
  console.log(`\n=== SUS TRES PELDAÑOS (750 -> 900 -> 1800 m de Z6) EN LA BASE ===`);
  for (const pat of ["3x(100Z6", "3x(150Z6", "3x(200Z6"]) {
    const k = soloAlnum(pat);
    const hits = ws.filter((w) => w.description && soloAlnum(w.description).includes(k));
    console.log(`\n"${pat}" -> ${hits.length} peldaños`);
    for (const h of hits.slice(0, 8)) {
      const b = B.get(h.block_id)!;
      console.log(`   bloque ${b.id} · ${D[b.discipline_id]} ${Z[b.zone_id]} obj${b.objective_id} N${b.level_id} · v${h.variation_index} · ${h.description}`);
    }
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
