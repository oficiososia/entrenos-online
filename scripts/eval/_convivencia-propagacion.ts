/**
 * CONVIVENCIA — ¿la PROPAGACIÓN de familia deja texto y estructura diciendo
 * cosas distintas? SOLO LECTURA.
 *
 * La sospecha, leída en el código (`lib/library/propagate-family.ts`, el
 * payload de la línea 791): al propagar el nivel canónico (N10) a los niveles
 * derivados (N1–N9) se escribe
 *
 *     description: cp.description        ← el TEXTO del canónico, SIN escalar
 *     structure:   resolved.structure    ← la ESTRUCTURA, YA escalada
 *
 * Si eso es así, cada peldaño derivado queda con la notación de un nivel y la
 * estructura de otro: divergencia garantizada por construcción, no por
 * accidente. Esto lo comprueba contra la BD real.
 *
 * Método: para cada familia, se empareja cada peldaño de cada nivel derivado
 * con el peldaño del MISMO `variation_index` del nivel ancla, y se mira si el
 * texto es idéntico mientras la estructura mide distinto.
 *
 * NO ESCRIBE NADA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-propagacion.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { medirEstructura } from "@/lib/workouts/structure-loss";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order("id").range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface WRow {
  id: number;
  block_id: number;
  variation_index: number | null;
  description: string;
  structure: unknown;
  source: string | null;
}
interface BRow {
  id: number;
  family_id: number | null;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
}

function st(v: unknown): WorkoutStructure | null {
  return v && Array.isArray((v as WorkoutStructure).steps) ? (v as WorkoutStructure) : null;
}
const norm = (x: string) =>
  x.replace(/[’‘′]/g, "'").replace(/[”“″]/g, '"').replace(/\s+/g, " ").trim();

async function main() {
  const [workouts, blocks, levels, discs, zones, objs] = await Promise.all([
    pageAll<WRow>("workouts", "id,block_id,variation_index,description,structure,source"),
    pageAll<BRow>("workout_blocks", "id,family_id,discipline_id,zone_id,objective_id,level_id"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; code: string }>("disciplines", "id,code"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string }>("objectives", "id,code"),
  ]);
  const lvlN = new Map(levels.map((l) => [l.id, l.n]));
  const discC = new Map(discs.map((d) => [d.id, d.code]));
  const zoneC = new Map(zones.map((z) => [z.id, z.code]));
  const objC = new Map(objs.map((o) => [o.id, o.code]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const L = "═".repeat(100);
  console.log(L);
  console.log("¿LA PROPAGACIÓN DE FAMILIA DEJA EL TEXTO DE UN NIVEL CON LA ESTRUCTURA DE OTRO?");
  console.log(L);

  const conFamilia = blocks.filter((b) => b.family_id != null);
  const familias = new Set(conFamilia.map((b) => b.family_id!));
  console.log(`bloques con \`family_id\`:  ${conFamilia.length} de ${blocks.length}`);
  console.log(`familias distintas:        ${familias.size}`);

  /* peldaños por block */
  const porBlock = new Map<number, WRow[]>();
  for (const w of workouts) {
    if (w.variation_index == null) continue;
    const l = porBlock.get(w.block_id) ?? [];
    l.push(w);
    porBlock.set(w.block_id, l);
  }

  let paresComparados = 0;
  let textoIgualEstructuraDistinta = 0;
  let textoIgualEstructuraIgual = 0;
  let textoDistinto = 0;
  const ejemplos: string[] = [];
  const familiasAfectadas = new Set<number>();
  const filasAfectadas = new Set<number>();

  for (const fam of familias) {
    const bloquesFam = conFamilia.filter((b) => b.family_id === fam);
    // ancla = el nivel más alto de la familia (habitualmente N10)
    const ancla = bloquesFam.reduce((a, b) => ((lvlN.get(b.level_id) ?? 0) > (lvlN.get(a.level_id) ?? 0) ? b : a));
    const anclaN = lvlN.get(ancla.level_id) ?? 0;
    const anclaPeldanos = new Map((porBlock.get(ancla.id) ?? []).map((w) => [w.variation_index!, w]));
    if (anclaPeldanos.size === 0) continue;

    for (const b of bloquesFam) {
      if (b.id === ancla.id) continue;
      const nDeriv = lvlN.get(b.level_id) ?? 0;
      for (const w of porBlock.get(b.id) ?? []) {
        const a = anclaPeldanos.get(w.variation_index!);
        if (!a) continue;
        paresComparados++;
        const mismaLetra = norm(w.description) === norm(a.description);
        if (!mismaLetra) {
          textoDistinto++;
          continue;
        }
        const ma = medirEstructura(st(a.structure));
        const md = medirEstructura(st(w.structure));
        const distinta =
          Math.abs(ma.metros - md.metros) > 0.5 ||
          Math.abs(ma.segundos - md.segundos) > 0.5 ||
          ma.series !== md.series ||
          ma.pasos !== md.pasos;
        if (distinta) {
          textoIgualEstructuraDistinta++;
          familiasAfectadas.add(fam);
          filasAfectadas.add(w.id);
          if (ejemplos.length < 14) {
            ejemplos.push(
              `  familia ${fam} · ${discC.get(b.discipline_id)} ${zoneC.get(b.zone_id)}·${objC.get(b.objective_id)} · peldaño ${w.variation_index}\n` +
                `     N${anclaN} (ancla)  #${a.id}  ${ma.metros} m / ${ma.segundos} s / ${ma.series} series   source=${a.source}\n` +
                `     N${nDeriv} (deriv)  #${w.id}  ${md.metros} m / ${md.segundos} s / ${md.series} series   source=${w.source}\n` +
                `     LOS DOS dicen, letra por letra:  ${norm(w.description).slice(0, 110)}`,
            );
          }
        } else textoIgualEstructuraIgual++;
      }
    }
  }

  console.log("");
  console.log(`pares (peldaño derivado ↔ mismo peldaño del ancla) comparados: ${paresComparados}`);
  console.log(`  · el texto derivado SÍ se escaló (dice otra cosa):          ${textoDistinto}`);
  console.log(`  · texto idéntico y estructura idéntica (nivel sin cambio):  ${textoIgualEstructuraIgual}`);
  console.log(`  · TEXTO IDÉNTICO pero ESTRUCTURA DISTINTA:                  ${textoIgualEstructuraDistinta}   ← el defecto`);
  console.log("");
  console.log(`filas afectadas:     ${filasAfectadas.size}`);
  console.log(`familias afectadas:  ${familiasAfectadas.size} de ${familias.size}`);
  console.log("");
  console.log("EJEMPLOS:");
  for (const e of ejemplos) console.log(e + "\n");

  /* Reparto por `source` de toda la espina, para situar la escala. */
  console.log(L);
  console.log("PROCEDENCIA DE LOS PELDAÑOS (`workouts.source`) — quién escribió cada fila");
  console.log(L);
  const porSource = new Map<string, number>();
  for (const w of workouts) {
    if (w.variation_index == null) continue;
    porSource.set(w.source ?? "(null)", (porSource.get(w.source ?? "(null)") ?? 0) + 1);
  }
  for (const [k, v] of [...porSource.entries()].sort((a, b) => b[1] - a[1]))
    console.log(`   ${String(v).padStart(5)}  ${k}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
