/**
 * ¿ESCRIBE ÉL COMPUESTAS? Solo lectura.
 * Una «compuesta» es un peldaño con DOS O MÁS tamaños de pieza distintos
 * (`2x400 + 4x300`). Si él casi no las escribe, proponerlas para cuadrar los
 * metros es inventarse una forma que no es suya.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

/** Tamaños de pieza distintos que aparecen en el texto: `NxM` y `+ NxM`. */
function tamanos(txt: string): number[] {
  const out: number[] = [];
  for (const m of txt.matchAll(/(\d+)\s*x\s*(\d+)(?!\s*[’'"])/gi)) out.push(Number(m[2]));
  return out;
}
async function main() {
  const filas: { d: string; z: string; o: string; txt: string }[] = [];
  const paso = 1000;
  for (let i = 0; ; i += paso) {
    const { data, error } = await db.from("workout_blocks")
      .select("disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(description)")
      .range(i, i + paso - 1);
    if (error) { console.error(error.message); process.exit(1); }
    if (!data?.length) break;
    for (const b of data as any[]) for (const w of b.workouts ?? [])
      if (w.description) filas.push({ d: b.disciplines.code, z: b.zones.code, o: b.objectives.code, txt: w.description });
    if (data.length < paso) break;
  }
  let uni = 0, comp = 0, sinLeer = 0;
  const porCelda = new Map<string, { u: number; c: number }>();
  for (const f of filas) {
    const t = tamanos(f.txt);
    if (t.length === 0) { sinLeer++; continue; }
    const distintos = new Set(t).size;
    const k = `${f.d}|${f.z}|${f.o}`;
    if (!porCelda.has(k)) porCelda.set(k, { u: 0, c: 0 });
    if (distintos > 1) { comp++; porCelda.get(k)!.c++; } else { uni++; porCelda.get(k)!.u++; }
  }
  const total = uni + comp;
  console.log(`peldaños con tamaños legibles: ${total}   (sin leer: ${sinLeer})`);
  console.log(`  UNIFORMES (un solo tamaño):  ${uni}  (${(uni*100/total).toFixed(1)}%)`);
  console.log(`  COMPUESTAS (dos o más):      ${comp}  (${(comp*100/total).toFixed(1)}%)`);
  console.log("");
  const conComp = [...porCelda.entries()].filter(([,v]) => v.c > 0).sort((a,b) => b[1].c - a[1].c);
  console.log(`coordenadas donde SÍ escribe compuestas: ${conComp.length} de ${porCelda.size}`);
  for (const [k, v] of conComp.slice(0, 10)) console.log(`   ${k.padEnd(46)} ${v.c} compuestas de ${v.c + v.u}`);
}
void main();
