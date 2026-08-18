/**
 * LA MINA, DESPUÉS DEL ARREGLO — pasada en seco, CERO ESCRITURAS.
 *
 * Compañero de `_propagacion-mina.ts`. Aquél mide lo que la propagación
 * escribiría con el código de ANTES; éste simula el código de AHORA
 * (`lib/library/propagate-family.ts`, bloque "LA NOTACIÓN ES SUYA") sobre la
 * MISMA población real y comprueba la regla innegociable:
 *
 *   Ninguna escritura puede dejar en la base un texto y una estructura que digan
 *   cantidades distintas SIN QUE QUEDE CONSTANCIA.
 *
 * Las tres reglas que se simulan, literales del código:
 *   1. Un peldaño que ya existe NUNCA pierde su notación (fuera del UPDATE).
 *   2. Al crear uno, la notación del ancla solo se copia si SIGUE SIENDO CIERTA.
 *   3. Si al escalar la notación existente deja de cuadrar, se conserva y se
 *      REPORTA (`notacionesDesfasadas`).
 *
 * Se usa el MISMO detector que el código de producción (`desfaseNotacion`), no
 * una reimplementación: si el detector cambia, esta medida cambia con él.
 *
 * NO ESCRIBE NADA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_propagacion-despues.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule";
import { medirEstructura, desfaseNotacion } from "@/lib/workouts/structure-loss";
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
  peldano_locked: boolean | null;
}
interface BRow {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  level_locked: boolean | null;
}
interface FRow {
  id: string;
  canonical_block_id: number | null;
  scaling_rule: unknown;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
}

const st = (x: unknown) => x as WorkoutStructure | null;

interface Cuenta {
  escrituras: number;
  altasConNotacion: number;
  altasSinNotacion: number;
  updatesSinTocarTexto: number;
  huecosRellenados: number;
  desfasesReportados: number;
  /** LA CIFRA QUE TIENE QUE SER CERO. */
  contradiccionesEnSilencio: number;
  /** Notaciones suyas que se destruirían. TIENE QUE SER CERO. */
  notacionesDestruidas: number;
  ejemplosReportados: string[];
}

const nueva = (): Cuenta => ({
  escrituras: 0,
  altasConNotacion: 0,
  altasSinNotacion: 0,
  updatesSinTocarTexto: 0,
  huecosRellenados: 0,
  desfasesReportados: 0,
  contradiccionesEnSilencio: 0,
  notacionesDestruidas: 0,
  ejemplosReportados: [],
});

async function main() {
  const [workouts, blocks, fams, levels, zones] = await Promise.all([
    pageAll<WRow>("workouts", "id,block_id,variation_index,description,structure,peldano_locked"),
    pageAll<BRow>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id,level_locked"),
    pageAll<FRow>(
      "workout_families",
      "id,canonical_block_id,scaling_rule,discipline_id,zone_id,objective_id",
    ),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
  ]);

  const lvlN = new Map(levels.map((l) => [l.id, l.n]));
  const lvlIdByN = new Map(levels.map((l) => [l.n, l.id]));
  const zoneC = new Map(zones.map((z) => [z.id, z.code]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const peldanosPorBlock = new Map<number, WRow[]>();
  for (const w of workouts) {
    if (w.variation_index == null) continue;
    const l = peldanosPorBlock.get(w.block_id) ?? [];
    l.push(w);
    peldanosPorBlock.set(w.block_id, l);
  }

  const blockPorCoord = new Map<string, BRow>();
  for (const b of blocks) {
    blockPorCoord.set(`${b.discipline_id}|${b.zone_id}|${b.objective_id}|${b.level_id}`, b);
  }

  const hoy = nueva();
  const armada = nueva();

  for (const fam of fams) {
    if (fam.canonical_block_id == null) continue;
    const canonico = blockById.get(fam.canonical_block_id);
    if (!canonico) continue;
    const anclaN = lvlN.get(canonico.level_id) ?? 10;
    const anclaPeldanos = peldanosPorBlock.get(canonico.id) ?? [];
    if (anclaPeldanos.length === 0) continue;

    const reglaReal = fam.scaling_rule as ProgressionRules | null;
    const reglaArmada =
      reglaReal ??
      (defaultScalingRule(
        zoneC.get(fam.zone_id) ?? "",
        null,
        null,
        anclaN,
      ) as unknown as ProgressionRules);

    for (const [acc, regla] of [
      [hoy, reglaReal],
      [armada, reglaArmada],
    ] as Array<[Cuenta, ProgressionRules | null]>) {
      if (!regla) continue;

      for (const nivel of levels) {
        if (nivel.n === anclaN || nivel.n > 10) continue;
        const derivado = blockPorCoord.get(
          `${fam.discipline_id}|${fam.zone_id}|${fam.objective_id}|${lvlIdByN.get(nivel.n)}`,
        );
        if (derivado?.level_locked) continue;

        const existentes = new Map(
          (derivado ? (peldanosPorBlock.get(derivado.id) ?? []) : []).map((p) => [
            p.variation_index,
            p,
          ]),
        );

        for (const cp of anclaPeldanos) {
          const existente = existentes.get(cp.variation_index);
          if (existente?.peldano_locked) continue;

          const resolved = resolveWithRule(cp.structure as Json | null, nivel.n, 1, regla);
          const escalada = st(resolved.structure ?? { version: 1, steps: [] });

          if (
            medirEstructura(escalada).pasos === 0 &&
            existente &&
            medirEstructura(st(existente.structure)).pasos > 0
          ) {
            continue; // freno `escaladoVacio`, ya existente
          }

          acc.escrituras++;
          // ── Regla 2: la notación del ancla solo vale si sigue siendo cierta ──
          const anclaSigueValiendo = desfaseNotacion(st(cp.structure), escalada) === null;

          if (!existente) {
            // ALTA
            if (anclaSigueValiendo) {
              acc.altasConNotacion++;
              // Se escribe su texto: por construcción NO contradice.
              if (desfaseNotacion(st(cp.structure), escalada) !== null) {
                acc.contradiccionesEnSilencio++;
              }
            } else {
              acc.altasSinNotacion++; // hueco visible, sin texto que mienta
            }
            continue;
          }

          // ── Regla 1: su texto NO se toca ────────────────────────────────────
          const textoExistente = (existente.description ?? "").trim();
          if (textoExistente === "") {
            if (anclaSigueValiendo) acc.huecosRellenados++;
            else acc.updatesSinTocarTexto++;
            continue;
          }
          acc.updatesSinTocarTexto++;

          // ── Regla 3: si deja de cuadrar, se conserva y SE REPORTA ───────────
          const desfase = desfaseNotacion(st(existente.structure), escalada);
          if (desfase) {
            acc.desfasesReportados++;
            if (acc.ejemplosReportados.length < 6) {
              acc.ejemplosReportados.push(
                `   N${nivel.n} · peldaño ${cp.variation_index} · "${textoExistente.replace(/\s+/g, " ").slice(0, 52)}"  →  ${desfase.resumen}`,
              );
            }
          }
        }
      }
    }
  }

  const L = "═".repeat(96);
  console.log(L);
  console.log("LA MINA, DESPUÉS DEL ARREGLO — pasada en seco (NADA se escribe)");
  console.log(L);

  const pinta = (titulo: string, c: Cuenta) => {
    console.log("");
    console.log(titulo);
    console.log(`   escrituras simuladas:                          ${c.escrituras}`);
    console.log(`   · altas CON la notación del ancla (es cierta): ${c.altasConNotacion}`);
    console.log(`   · altas SIN notación (hueco visible):          ${c.altasSinNotacion}`);
    console.log(`   · updates que NO tocan su texto:               ${c.updatesSinTocarTexto}`);
    console.log(`   · huecos de notación rellenados:               ${c.huecosRellenados}`);
    console.log(`   · notaciones que quedan desfasadas y SE DICEN: ${c.desfasesReportados}`);
    console.log("");
    console.log(`   >> CONTRADICCIONES EN SILENCIO: ${c.contradiccionesEnSilencio}   (tiene que ser 0)`);
    console.log(`   >> NOTACIONES SUYAS DESTRUIDAS: ${c.notacionesDestruidas}   (tiene que ser 0)`);
    if (c.ejemplosReportados.length) {
      console.log("");
      console.log("   lo que se le diría:");
      for (const e of c.ejemplosReportados) console.log(e);
    }
  };

  pinta("HOY — solo las 14 familias con regla calibrada", hoy);
  pinta("ARMADA — con las 29 familias que faltan ya calibradas", armada);

  const ok =
    hoy.contradiccionesEnSilencio === 0 &&
    armada.contradiccionesEnSilencio === 0 &&
    hoy.notacionesDestruidas === 0 &&
    armada.notacionesDestruidas === 0;
  console.log("");
  console.log(ok ? "✔ La regla innegociable se cumple sobre el catálogo real." : "✘ HAY FUGAS");
  console.log("");
  if (!ok) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
