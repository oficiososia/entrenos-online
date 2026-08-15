/**
 * MAPA del catálogo contra el parser. SOLO LECTURA — no escribe nada en BD.
 *
 * Responde a tres preguntas que no se ven desde la UI:
 *   1. ¿Qué entiende hoy el parser de los 3.368 entrenos sembrados?
 *   2. ¿Qué celdas son MINAS? — las que tienen una estructura buena guardada
 *      (`structure_status='manual'`, o una medida correcta) pero cuyo texto, al
 *      re-parsearse, da una medida PEOR. El upsert del catálogo re-parsea al
 *      guardar, así que abrir esa celda y pulsar Guardar sin tocar nada
 *      destruye el dato. Ésta es la pregunta importante.
 *   3. ¿Qué patrones de notación le siguen faltando al parser, por disciplina?
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/mapa-parser-catalogo.ts
 */

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

const OUT_DIR = join(process.cwd(), "docs", "ui-review");

interface EntrenoCrudo {
  id: number;
  block_id: number;
  description: string | null;
  structure_status: string | null;
  measure_unit: string | null;
  zone_amount: number | string | null;
}

interface Fila {
  id: number;
  description: string | null;
  structure_status: string | null;
  measure_unit: string | null;
  zone_amount: number | null;
  disciplina: string;
  zona: string;
  objetivo: string;
  nivel: number;
}

/** Patrón de un texto: los números a N, para agrupar formas de notación. */
function patron(texto: string): string {
  return texto.replace(/\d+([.,]\d+)?/g, "N").replace(/\s+/g, " ").trim();
}

async function main() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  /* El join anidado de 4 tablas sobre 3.400 filas se come el statement
     timeout. Se traen por separado — los bloques son 502 — y se cruzan en
     memoria, que además hace el script trivialmente repetible. */
  const { data: bloques, error: errBloques } = await supabase
    .from("workout_blocks")
    .select(
      "id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    );
  if (errBloques) throw new Error(errBloques.message);

  const coordDeBloque = new Map<
    number,
    { disciplina: string; zona: string; objetivo: string; nivel: number }
  >();
  interface BloqueCrudo {
    id: number;
    disciplines?: { code?: string } | null;
    zones?: { code?: string } | null;
    objectives?: { code?: string } | null;
    athlete_levels?: { n?: number } | null;
  }
  for (const b of (bloques ?? []) as unknown as BloqueCrudo[]) {
    coordDeBloque.set(b.id, {
      disciplina: b.disciplines?.code ?? "?",
      zona: b.zones?.code ?? "?",
      objetivo: b.objectives?.code ?? "?",
      nivel: b.athlete_levels?.n ?? 0,
    });
  }
  console.log(`Bloques leídos: ${coordDeBloque.size}`);

  /* Páginas cortas y con reintento: el proyecto viene sufriendo `statement
     timeout` bajo carga, y una página de 1000 lo dispara. Mejor 20 consultas
     baratas que una cara que no vuelve. */
  const filas: Fila[] = [];
  const PAGE = 250;
  for (let desde = 0; ; desde += PAGE) {
    let data: Array<Record<string, unknown>> | null = null;
    for (let intento = 1; intento <= 4; intento++) {
      const res = await supabase
        .from("workouts")
        .select("id, block_id, description, structure_status, measure_unit, zone_amount")
        .order("id")
        .range(desde, desde + PAGE - 1);
      if (!res.error) {
        data = res.data as unknown as Array<Record<string, unknown>>;
        break;
      }
      if (intento === 4) throw new Error(res.error.message);
      console.log(`  reintento ${intento} en offset ${desde}: ${res.error.message}`);
      await new Promise((r) => setTimeout(r, 1500 * intento));
    }
    if (!data || data.length === 0) break;
    for (const r of data as unknown as EntrenoCrudo[]) {
      const coord = coordDeBloque.get(r.block_id);
      filas.push({
        id: r.id,
        description: r.description,
        structure_status: r.structure_status,
        measure_unit: r.measure_unit,
        zone_amount: r.zone_amount == null ? null : Number(r.zone_amount),
        disciplina: coord?.disciplina ?? "?",
        zona: coord?.zona ?? "?",
        objetivo: coord?.objetivo ?? "?",
        nivel: coord?.nivel ?? 0,
      });
    }
    if (data.length < PAGE) break;
  }

  console.log(`Entrenos leídos: ${filas.length}`);

  const antes = new Map<string, number>();
  const ahora = new Map<string, number>();
  const mejoran: Fila[] = [];
  const minas: Array<Fila & { medidaParser: number | null }> = [];
  const fallosPorPatron = new Map<string, { n: number; disc: string; ejemplo: string }>();

  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

  for (const f of filas) {
    inc(antes, f.structure_status ?? "null");
    const texto = (f.description ?? "").trim();
    if (!texto) {
      inc(ahora, "vacío");
      continue;
    }

    const r = parseWorkoutDescription(texto, f.disciplina as DisciplineCode);
    inc(ahora, r.status);

    const w = r.structure ? summarizeWorkload(r.structure) : null;
    const medida =
      f.measure_unit === "m"
        ? (w?.total_distance_m ?? null)
        : (w?.total_duration_s ?? null);

    if (r.status === "parsed" && f.structure_status !== "parsed") mejoran.push(f);

    /* MINA: hay una medida guardada de referencia y el parser da bastante
       menos. El umbral es generoso a propósito — no busco discrepancias de
       redondeo, busco el placeholder de 1 m y los ceros. */
    if (
      f.zone_amount != null &&
      f.zone_amount > 0 &&
      (medida == null || medida < f.zone_amount * 0.5)
    ) {
      minas.push({ ...f, medidaParser: medida });
    }

    if (r.status !== "parsed") {
      const k = `${f.disciplina} · ${patron(texto)}`;
      const prev = fallosPorPatron.get(k);
      if (prev) prev.n += 1;
      else fallosPorPatron.set(k, { n: 1, disc: f.disciplina, ejemplo: texto });
    }
  }

  const orden = (m: Map<string, number>) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(" · ");

  const topFallos = [...fallosPorPatron.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 30);

  const minasPorCoord = new Map<string, number>();
  for (const m of minas) inc(minasPorCoord, `${m.disciplina} ${m.zona} ${m.objetivo}`);

  const lineas: string[] = [];
  lineas.push("# Mapa del catálogo contra el parser");
  lineas.push("");
  lineas.push(`Entrenos analizados: **${filas.length}**`);
  lineas.push("");
  lineas.push("## Estado guardado en BD vs re-parseo de hoy");
  lineas.push("");
  lineas.push(`- Guardado: ${orden(antes)}`);
  lineas.push(`- Re-parseado ahora: ${orden(ahora)}`);
  lineas.push(`- Pasan a \`parsed\` y hoy no lo están: **${mejoran.length}**`);
  lineas.push("");
  lineas.push("## Minas: medida guardada que el parser NO reproduce");
  lineas.push("");
  lineas.push(
    "Celdas con una medida buena en BD cuyo texto, re-parseado, da menos de la mitad.",
  );
  lineas.push(
    "Guardar esa celda desde la UI (que re-parsea) machacaría el dato bueno.",
  );
  lineas.push("");
  lineas.push(`Total: **${minas.length}**`);
  lineas.push("");
  if (minas.length > 0) {
    lineas.push("| coordenada | guardado | parser | texto |");
    lineas.push("|---|---|---|---|");
    for (const m of minas.slice(0, 40)) {
      lineas.push(
        `| ${m.disciplina} ${m.zona} ${m.objetivo} N${m.nivel} | ${m.zone_amount} ${m.measure_unit ?? ""} | ${m.medidaParser ?? "—"} | \`${(m.description ?? "").slice(0, 60)}\` |`,
      );
    }
    lineas.push("");
    lineas.push("Concentración por coordenada:");
    lineas.push("");
    for (const [k, v] of [...minasPorCoord.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
      lineas.push(`- ${k}: ${v}`);
    }
  } else {
    lineas.push("Ninguna. El parser reproduce todas las medidas guardadas.");
  }
  lineas.push("");
  lineas.push("## Lo que al parser le sigue faltando");
  lineas.push("");
  lineas.push("| n | disciplina | patrón | ejemplo |");
  lineas.push("|---|---|---|---|");
  for (const [k, v] of topFallos) {
    const pat = k.slice(v.disc.length + 3);
    lineas.push(`| ${v.n} | ${v.disc} | \`${pat.slice(0, 70)}\` | \`${v.ejemplo.slice(0, 60)}\` |`);
  }
  lineas.push("");

  mkdirSync(OUT_DIR, { recursive: true });
  const destino = join(OUT_DIR, "06-parser-catalogo.md");
  writeFileSync(destino, lineas.join("\n"), "utf8");

  console.log(`\nGuardado: ${destino}`);
  console.log(`Guardado en BD:   ${orden(antes)}`);
  console.log(`Re-parseado hoy:  ${orden(ahora)}`);
  console.log(`Mejoran a parsed: ${mejoran.length}`);
  console.log(`MINAS:            ${minas.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
