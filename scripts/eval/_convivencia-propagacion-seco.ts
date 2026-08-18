/**
 * CONVIVENCIA — PASADA EN SECO de la propagación de familia. SOLO LECTURA.
 *
 * `lib/library/propagate-family.ts` (payload de la línea 791) escribe, en cada
 * peldaño de cada nivel derivado:
 *
 *     description: cp.description        ← el TEXTO del nivel ancla, SIN escalar
 *     structure:   resolved.structure    ← la ESTRUCTURA, YA escalada por la regla
 *
 * El módulo no importa nada que reescriba la notación (`rescale-notation.ts`
 * solo lo usa `escalado-nivel.ts`, que es otro camino). Así que si la regla de
 * escalado cambia algo, el peldaño derivado queda con el texto de un nivel y la
 * estructura de otro.
 *
 * Esto lo COMPRUEBA sin escribir: recorre las familias reales, aplica
 * `resolveWithRule` exactamente como lo haría la propagación, y cuenta en
 * cuántos peldaños la estructura escalada deja de coincidir con el texto que se
 * escribiría al lado.
 *
 * NO ESCRIBE NADA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-propagacion-seco.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule";
import { medirEstructura } from "@/lib/workouts/structure-loss";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { Json } from "@/lib/database.types";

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
}
interface BRow {
  id: number;
  family_id: number | null;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  level_locked: boolean | null;
}
interface FRow { id: number; scaling_rule: unknown; discipline_id: number | null }

async function main() {
  const [workouts, blocks, fams, levels, discs, zones, objs] = await Promise.all([
    pageAll<WRow>("workouts", "id,block_id,variation_index,description,structure"),
    pageAll<BRow>("workout_blocks", "id,family_id,discipline_id,zone_id,objective_id,level_id,level_locked"),
    pageAll<FRow>("workout_families", "id,scaling_rule,discipline_id"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; code: string }>("disciplines", "id,code"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string }>("objectives", "id,code"),
  ]);
  const lvlN = new Map(levels.map((l) => [l.id, l.n]));
  const discC = new Map(discs.map((d) => [d.id, d.code]));
  const zoneC = new Map(zones.map((z) => [z.id, z.code]));
  const objC = new Map(objs.map((o) => [o.id, o.code]));
  const famById = new Map(fams.map((f) => [f.id, f]));

  const porBlock = new Map<number, WRow[]>();
  for (const w of workouts) {
    if (w.variation_index == null) continue;
    const l = porBlock.get(w.block_id) ?? [];
    l.push(w);
    porBlock.set(w.block_id, l);
  }

  const L = "═".repeat(100);
  console.log(L);
  console.log("PASADA EN SECO — ¿qué escribiría HOY la propagación de familia? (nada se escribe)");
  console.log(L);

  const conFam = blocks.filter((b) => b.family_id != null);
  const familias = [...new Set(conFam.map((b) => b.family_id!))];
  console.log(`familias: ${familias.length}   ·   bloques en familia: ${conFam.length}`);

  let peldanosSimulados = 0;
  let quedarianDivergentes = 0;
  let quedarianIguales = 0;
  let sinRegla = 0;
  const familiasConDano = new Set<number>();
  const ejemplos: string[] = [];

  for (const famId of familias) {
    const bloquesFam = conFam.filter((b) => b.family_id === famId);
    const ancla = bloquesFam.reduce((a, b) => ((lvlN.get(b.level_id) ?? 0) > (lvlN.get(a.level_id) ?? 0) ? b : a));
    const anclaPeldanos = porBlock.get(ancla.id) ?? [];
    if (anclaPeldanos.length === 0) continue;

    const f = famById.get(famId);
    const rule = (f?.scaling_rule ?? null) as ProgressionRules | null;
    const efectiva = rule ?? (defaultScalingRule() as unknown as ProgressionRules);
    if (!rule) sinRegla++;

    for (const b of bloquesFam) {
      if (b.id === ancla.id) continue;
      if (b.level_locked) continue;
      const nDeriv = lvlN.get(b.level_id) ?? 0;
      for (const cp of anclaPeldanos) {
        peldanosSimulados++;
        const resolved = resolveWithRule(cp.structure as Json | null, nDeriv, 1, efectiva);
        const mCanon = medirEstructura(cp.structure as WorkoutStructure | null);
        const mEsc = medirEstructura(resolved.structure as unknown as WorkoutStructure | null);
        // El texto que se escribiría es `cp.description` (el del ANCLA). Si la
        // estructura escalada mide distinto que la del ancla, texto y
        // estructura dejan de decir lo mismo.
        const divergiria =
          Math.abs(mCanon.metros - mEsc.metros) > 0.5 ||
          Math.abs(mCanon.segundos - mEsc.segundos) > 0.5 ||
          mCanon.series !== mEsc.series ||
          mCanon.pasos !== mEsc.pasos;
        if (divergiria) {
          quedarianDivergentes++;
          familiasConDano.add(famId);
          if (ejemplos.length < 12) {
            ejemplos.push(
              `  familia ${famId} · ${discC.get(b.discipline_id)} ${zoneC.get(b.zone_id)}·${objC.get(b.objective_id)} · N${nDeriv} · peldaño ${cp.variation_index}\n` +
                `     se escribiría este TEXTO (el de N${lvlN.get(ancla.level_id)}):  ${cp.description.replace(/\s+/g, " ").slice(0, 105)}\n` +
                `     …y al lado esta ESTRUCTURA:  ${mEsc.metros} m / ${mEsc.segundos} s / ${mEsc.series} series\n` +
                `     el texto dice:               ${mCanon.metros} m / ${mCanon.segundos} s / ${mCanon.series} series`,
            );
          }
        } else quedarianIguales++;
      }
    }
  }

  console.log("");
  console.log(`peldaños que la propagación tocaría:            ${peldanosSimulados}`);
  console.log(`  · texto y estructura seguirían coincidiendo:  ${quedarianIguales}`);
  console.log(`  · QUEDARÍAN DIVERGIENDO:                      ${quedarianDivergentes}   (${((quedarianDivergentes / Math.max(1, peldanosSimulados)) * 100).toFixed(1)}%)`);
  console.log(`familias que quedarían con peldaños divergentes: ${familiasConDano.size} de ${familias.length}`);
  console.log(`familias sin regla propia (usarían la de por defecto): ${sinRegla}`);
  console.log("");
  console.log("EJEMPLOS DE LO QUE SE ESCRIBIRÍA:");
  for (const e of ejemplos) console.log(e + "\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
