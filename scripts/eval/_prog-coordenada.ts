/**
 * SOLO LECTURA. ¿Cuánto de la COORDENADA de celda (disciplina × zona × objetivo
 * × nivel) se puede recuperar del texto que él teclea, sin preguntarle nada?
 * Mide sobre los peldaños del catálogo, cuya celda real ya se conoce.
 * Cero llamadas al modelo.
 */
import { createClient } from "@supabase/supabase-js";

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

/** El árbol real: raíz con `steps`, repeticiones con `children`. */
function volumenPorZona(s: unknown): { porZona: Record<string, number>; total: number } {
  const acc: Record<string, number> = {};
  let total = 0;
  const walk = (node: unknown, mult: number) => {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (n.type === "repeat" || Array.isArray(n.children)) {
      const reps = typeof n.reps === "number" ? n.reps : 1;
      for (const c of (n.children as unknown[]) ?? []) walk(c, mult * reps);
      return;
    }
    if (n.type === "rest") return;
    const t = n.target as Record<string, unknown> | undefined;
    const z = typeof t?.zone === "string" ? (t.zone as string) : null;
    const cant = (typeof n.duration_s === "number" ? n.duration_s : null) ?? (typeof n.distance_m === "number" ? n.distance_m : null) ?? 0;
    if (cant <= 0) return;
    total += cant * mult;
    if (z) acc[z] = (acc[z] ?? 0) + cant * mult;
  };
  const root = s as Record<string, unknown> | null;
  for (const c of (root?.steps as unknown[]) ?? []) walk(c, 1);
  return { porZona: acc, total };
}

async function main() {
  const blocks = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id").order("id").range(a, b),
  );
  const ws = await pagina<Record<string, unknown>>((a, b) =>
    db.from("workouts").select("id,block_id,description,structure,structure_status,measure_unit,zone_amount").order("id").range(a, b),
  );
  const disc = (await db.from("disciplines").select("id,code")).data!;
  const zones = (await db.from("zones").select("id,code")).data!;
  const D = Object.fromEntries(disc.map((x) => [x.id, x.code]));
  const Z = Object.fromEntries(zones.map((x) => [x.id, x.code]));
  const B = Object.fromEntries(blocks.map((b) => [b.id as number, b]));

  let n = 0, sinZona = 0, dominanteOk = 0, dominanteMal = 0, unica = 0, unicaOk = 0, parcial = 0;
  let cubreMitad = 0, cubreMitadOk = 0;
  const fallos: string[] = [];
  const porDisc: Record<string, { n: number; sin: number; ok: number }> = {};

  for (const w of ws) {
    const b = B[w.block_id as number];
    if (!b) continue;
    n++;
    const dcode = D[b.discipline_id as number] as string;
    const zonaCelda = Z[b.zone_id as number] as string;
    porDisc[dcode] ??= { n: 0, sin: 0, ok: 0 };
    porDisc[dcode].n++;

    const { porZona, total } = volumenPorZona(w.structure);
    const pares = Object.entries(porZona).sort((a, c) => c[1] - a[1]);
    const marcado = pares.reduce((s, [, v]) => s + v, 0);
    if (pares.length === 0) { sinZona++; porDisc[dcode].sin++; continue; }
    if (total > 0 && marcado / total < 0.999) parcial++;
    if (pares.length === 1) { unica++; if (pares[0]![0] === zonaCelda) unicaOk++; }
    if (total > 0 && marcado / total >= 0.5) {
      cubreMitad++;
      if (pares[0]![0] === zonaCelda) cubreMitadOk++;
    }
    if (pares[0]![0] === zonaCelda) { dominanteOk++; porDisc[dcode].ok++; }
    else {
      dominanteMal++;
      if (fallos.length < 8) fallos.push(`celda=${zonaCelda} · texto=${pares.map(([z, v]) => z + ":" + Math.round(v)).join(" ")} · sin marca=${Math.round(total - marcado)} | ${String(w.description).slice(0, 68)}`);
    }
  }

  console.log("población:", n, "peldaños del catálogo");
  console.log();
  console.log("== ZONA: ¿se puede leer del entreno? (volumen por zona sobre la estructura guardada) ==");
  console.log(`  sin NINGUNA zona escrita:            ${sinZona}  (${((100 * sinZona) / n).toFixed(1)}%)  → la zona la pone la celda, no el texto`);
  const con = n - sinZona;
  console.log(`  con alguna zona escrita:             ${con}  (${((100 * con) / n).toFixed(1)}%)`);
  console.log(`     · la zona dominante = la de la celda: ${dominanteOk} (${((100 * dominanteOk) / con).toFixed(1)}% de los que la traen; ${((100 * dominanteOk) / n).toFixed(1)}% del total)`);
  console.log(`     · la zona dominante NO es la celda:   ${dominanteMal} (${((100 * dominanteMal) / con).toFixed(1)}%)`);
  console.log(`     · con parte del volumen SIN marcar:   ${parcial} (${((100 * parcial) / con).toFixed(1)}%)`);
  console.log(`     · una sola zona en todo el entreno:   ${unica} → acierta ${unicaOk} (${((100 * unicaOk) / Math.max(1, unica)).toFixed(1)}%)`);
  console.log(`     · zona marcada cubre >=50% del volumen: ${cubreMitad} → acierta ${cubreMitadOk} (${((100 * cubreMitadOk) / Math.max(1, cubreMitad)).toFixed(1)}%)`);
  console.log("  ejemplos de desacuerdo:");
  for (const f of fallos) console.log("   ", f);
  console.log();
  console.log("== lo mismo, por disciplina ==");
  for (const [k, v] of Object.entries(porDisc)) {
    const c = v.n - v.sin;
    console.log(`  ${k.padEnd(10)} n=${String(v.n).padStart(5)}  sin zona ${((100 * v.sin) / v.n).toFixed(0)}%  ·  acierta ${v.ok}/${c} (${c ? ((100 * v.ok) / c).toFixed(0) : 0}%)`);
  }
}
void main();
