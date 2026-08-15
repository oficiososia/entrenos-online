/**
 * Detector de DRIFT de la capa semántica. SOLO LECTURA — no escribe en BD.
 *
 * El contrato de `progression_semantics` preveía declarar con flags cuándo la
 * medida contradice lo que el entrenador describe (`mecanica_contradice`,
 * `dureza_ciega`, `senal_contradice_lectura`), pero comprobar que esos flags
 * estén puestos nunca se automatizó. Una escalera que se contradice y no lo
 * declara degrada al copiloto en silencio: le dice "esto sube la densidad"
 * cuando lo que hay es una rotación de formas.
 *
 * Esto es esa comprobación, pasada por todo el catálogo. NO corrige nada:
 * poner un flag es una decisión sobre la doctrina del entrenador.
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/detector-drift-semantica.ts
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

import { parseProgressionSemantics } from "@/lib/periodization/progression-semantics";
import { detectSemanticDrift } from "@/lib/periodization/semantics-drift";
import type { ProgressionMechanic } from "@/lib/workouts/hardness-metrics";

const OUT_DIR = join(process.cwd(), "docs", "ui-review");

interface BloqueCrudo {
  id: number;
  progression_semantics: unknown;
  progression_mechanic: string | null;
  hardness_span: number | string | null;
  disciplines?: { code?: string } | null;
  zones?: { code?: string } | null;
  objectives?: { code?: string } | null;
  athlete_levels?: { n?: number } | null;
}

async function main() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "id, progression_semantics, progression_mechanic, hardness_span, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    );
  if (error) throw new Error(error.message);
  const bloques = (data ?? []) as unknown as BloqueCrudo[];
  console.log(`Bloques leídos: ${bloques.length}`);

  let conSemantica = 0;
  let sinSemantica = 0;
  const conDrift: Array<{
    id: number;
    coord: string;
    flag: string;
    motivo: string;
    mecanica: string | null;
    span: number | null;
  }> = [];
  const conSobrantes: Array<{ id: number; coord: string; flags: string[] }> = [];
  const porFlag = new Map<string, number>();
  const porCoordenada = new Map<string, number>();

  for (const b of bloques) {
    const semantics = parseProgressionSemantics(b.progression_semantics);
    if (!semantics) {
      sinSemantica += 1;
      continue;
    }
    conSemantica += 1;

    const span = b.hardness_span == null ? null : Number(b.hardness_span);
    const r = detectSemanticDrift({
      semantics,
      mechanic: (b.progression_mechanic as ProgressionMechanic | null) ?? null,
      hardnessSpan: span,
    });

    const coord = `${b.disciplines?.code ?? "?"} ${b.zones?.code ?? "?"} ${b.objectives?.code ?? "?"} N${b.athlete_levels?.n ?? 0}`;

    for (const f of r.faltan) {
      conDrift.push({
        id: b.id,
        coord,
        flag: f.flag,
        motivo: f.motivo,
        mecanica: b.progression_mechanic,
        span,
      });
      porFlag.set(f.flag, (porFlag.get(f.flag) ?? 0) + 1);
      const clave = coord.replace(/ N\d+$/, "");
      porCoordenada.set(clave, (porCoordenada.get(clave) ?? 0) + 1);
    }
    if (r.sobran.length > 0) {
      conSobrantes.push({ id: b.id, coord, flags: [...r.sobran] });
    }
  }

  const L: string[] = [];
  L.push("# Drift de la capa semántica");
  L.push("");
  L.push(
    "Escaleras cuya MEDIDA contradice lo que el entrenador describió, y que no lo declaran con el flag correspondiente. El detector no corrige nada: poner un flag es una decisión de doctrina.",
  );
  L.push("");
  L.push(`- Bloques: **${bloques.length}**`);
  L.push(`- Con semántica: **${conSemantica}** · sin semántica: ${sinSemantica}`);
  L.push(`- **Contradicciones sin declarar: ${conDrift.length}**`);
  L.push(`- Flags declarados que la medida ya no sostiene: ${conSobrantes.length}`);
  L.push("");

  if (porFlag.size > 0) {
    L.push("## Por tipo");
    L.push("");
    L.push("| flag que falta | n |");
    L.push("|---|---|");
    for (const [f, n] of [...porFlag.entries()].sort((a, b) => b[1] - a[1])) {
      L.push(`| \`${f}\` | ${n} |`);
    }
    L.push("");
    L.push("## Dónde se concentra");
    L.push("");
    for (const [c, n] of [...porCoordenada.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
      L.push(`- ${c}: ${n}`);
    }
    L.push("");
    L.push("## Detalle");
    L.push("");
    L.push("| bloque | coordenada | flag | mecánica | dureza | motivo |");
    L.push("|---|---|---|---|---|---|");
    for (const d of conDrift.slice(0, 80)) {
      L.push(
        `| ${d.id} | ${d.coord} | \`${d.flag}\` | ${d.mecanica ?? "—"} | ${d.span ?? "—"} | ${d.motivo} |`,
      );
    }
    if (conDrift.length > 80) L.push(`| … | y ${conDrift.length - 80} más | | | | |`);
    L.push("");
  }

  if (conSobrantes.length > 0) {
    L.push("## Flags que la medida ya no sostiene");
    L.push("");
    L.push(
      "No son necesariamente errores — el entrenador ve cosas que la medida no —, pero conviene revisarlos cuando la escalera cambia.",
    );
    L.push("");
    for (const s of conSobrantes.slice(0, 40)) {
      L.push(`- ${s.id} · ${s.coord}: ${s.flags.map((f) => `\`${f}\``).join(", ")}`);
    }
    L.push("");
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const destino = join(OUT_DIR, "08-drift-semantica.md");
  writeFileSync(destino, L.join("\n"), "utf8");

  console.log(`\nGuardado: ${destino}`);
  console.log(`Con semántica: ${conSemantica} · sin: ${sinSemantica}`);
  console.log(`Contradicciones sin declarar: ${conDrift.length}`);
  for (const [f, n] of [...porFlag.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${f}: ${n}`);
  }
  console.log(`Flags sin sostén: ${conSobrantes.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
