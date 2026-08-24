/**
 * EL EJE DE NIVEL: ¿es coherente el salto N1 → N5 → N10, y frena el techo donde
 * dice que frena?
 *
 * Lee el JSON que deja `_rejilla-3d-medir.ts` (una fila por celda, con el
 * volumen MEDIDO de su peldaño y el techo que leyó la server action) y lo cruza
 * con las columnas `zone_volume_meters` / `zone_volume_seconds` de la base, que
 * son **la única fuente del techo** (`techoDeNivelSiguiente`).
 *
 * Tres preguntas, tres medidas:
 *
 *   1. ¿SUBE el volumen con el nivel? Se mide sobre la ESTRUCTURA del peldaño
 *      (`measureHardness`, vía el arnés), no sobre la columna declarada.
 *   2. ¿COINCIDE lo declarado con lo medido? El techo de N sale de
 *      `zone_volume_*` de N+1, un dato ESTÁTICO de la importación que nadie
 *      recalcula al propagar. Si diverge, el techo frena en un sitio que no es.
 *   3. ¿FRENA el techo donde dice? Se comprueba contra `topeDeNivel` y contra
 *      cuántas columnas llegó a generar el eje.
 *
 * SOLO LEE.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json scripts/eval/_rejilla-3d-niveles.ts
 */

import * as dotenv from "dotenv";
import * as path from "node:path";
import { readFileSync } from "node:fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const JSON_PATH = process.env.JSON ?? "scripts/eval/_rejilla-3d-datos.json";

interface Fila {
  blockId: number;
  disciplina: string;
  zona: string;
  objetivo: string;
  nivel: number;
  seedTexto: string;
  medible: boolean;
  motivo?: string;
  unidad?: "m" | "s";
  base?: number;
  columnas?: number;
  filas?: number;
  techo?: number | null;
  techoProcedencia?: string;
  ejeParadoEnTecho?: boolean;
}

function sb(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

async function main() {
  const filas: Fila[] = JSON.parse(readFileSync(path.resolve(process.cwd(), JSON_PATH), "utf-8"));
  const supabase = sb();

  // Lo DECLARADO, que es de donde sale el techo.
  const { data: bloques, error } = await supabase
    .from("workout_blocks")
    .select("id, zone_volume_meters, zone_volume_seconds");
  if (error) throw error;
  const declarado = new Map(
    (bloques ?? []).map((b) => [b.id, { m: b.zone_volume_meters, s: b.zone_volume_seconds }]),
  );

  const familias = new Map<string, Fila[]>();
  for (const f of filas) {
    const k = `${f.disciplina}|${f.zona}|${f.objetivo}`;
    (familias.get(k) ?? familias.set(k, []).get(k)!).push(f);
  }

  const L: string[] = [];
  const stats = {
    familias: 0,
    familiasCompletas: 0,
    monotonas: 0,
    noMonotonas: 0,
    declaradoDivergente: 0,
    declaradoComparado: 0,
    techoPorDebajoDeLaBase: 0,
    ejeDeUnaSolaColumna: 0,
    conTecho: 0,
    sinTecho: 0,
  };
  const desviosDeclarado: number[] = [];

  for (const [k, xs] of [...familias].sort()) {
    const ok = xs.filter((x) => x.medible).sort((a, b) => a.nivel - b.nivel);
    if (ok.length < 2) continue;
    stats.familias += 1;
    if (ok.length === 10) stats.familiasCompletas += 1;

    const unidad = ok[0]!.unidad!;
    let monotona = true;
    for (let i = 1; i < ok.length; i++) {
      if ((ok[i]!.base ?? 0) < (ok[i - 1]!.base ?? 0)) monotona = false;
    }
    monotona ? (stats.monotonas += 1) : (stats.noMonotonas += 1);

    const n1 = ok.find((x) => x.nivel === 1);
    const n5 = ok.find((x) => x.nivel === 5);
    const n10 = ok.find((x) => x.nivel === 10);

    L.push(`\n### ${k}  (${ok.length} niveles medibles, unidad ${unidad})`);
    L.push(`| N | bloque | volumen MEDIDO del peldaño | \`zone_volume_*\` DECLARADO | desvío | salto vs N-1 | techo leído | col. | ¿parado? |`);
    L.push(`|---|---|---|---|---|---|---|---|---|`);
    for (let i = 0; i < ok.length; i++) {
      const f = ok[i]!;
      const dec = declarado.get(f.blockId);
      const decV = unidad === "m" ? dec?.m : dec?.s;
      let desvio = "—";
      if (decV != null && decV > 0 && f.base) {
        const d = (f.base - decV) / decV;
        desvio = `${d >= 0 ? "+" : ""}${(d * 100).toFixed(1)}%`;
        stats.declaradoComparado += 1;
        desviosDeclarado.push(Math.abs(d));
        if (Math.abs(d) > 0.03) stats.declaradoDivergente += 1;
      }
      const prev = i > 0 ? ok[i - 1]!.base : undefined;
      const salto = prev && f.base ? `${(((f.base - prev) / prev) * 100).toFixed(1)}%` : "—";
      if (f.techo != null) stats.conTecho += 1;
      else stats.sinTecho += 1;
      if (f.techo != null && f.base != null && f.techo <= f.base) stats.techoPorDebajoDeLaBase += 1;
      if ((f.columnas ?? 0) <= 1) stats.ejeDeUnaSolaColumna += 1;
      L.push(
        `| ${f.nivel} | ${f.blockId} | ${f.base} | ${decV ?? "—"} | ${desvio} | ${salto} | ${f.techo ?? "—"} | ` +
          `${f.columnas} | ${f.ejeParadoEnTecho ? "⛔" : ""} |`,
      );
    }
    if (n1?.base && n10?.base) {
      L.push(
        `\nN1→N10: **×${(n10.base / n1.base).toFixed(2)}**` +
          (n5?.base ? ` · N1→N5 ×${(n5.base / n1.base).toFixed(2)} · N5→N10 ×${(n10.base / n5.base).toFixed(2)}` : "") +
          (monotona ? "" : " — ⚠ **NO monótono**"),
      );
    } else if (!monotona) {
      L.push(`\n⚠ **NO monótono**`);
    }
  }

  const media = (xs: number[]) => (xs.length ? xs.reduce((a, c) => a + c, 0) / xs.length : 0);
  const resumen = [
    `\n## Resumen del eje de nivel`,
    `- familias con ≥2 niveles medibles: **${stats.familias}** (completas de 10: ${stats.familiasCompletas})`,
    `- volumen medido MONÓTONO con el nivel: **${stats.monotonas}** · no monótono: **${stats.noMonotonas}**`,
    `- celdas con techo leído: **${stats.conTecho}** · sin techo: **${stats.sinTecho}**`,
    `- celdas cuyo TECHO queda por debajo (o igual) de su propio volumen base: **${stats.techoPorDebajoDeLaBase}**`,
    `- celdas cuyo eje de volumen se quedó en UNA sola columna: **${stats.ejeDeUnaSolaColumna}**`,
    `- comparaciones medido-vs-declarado: **${stats.declaradoComparado}** · divergentes >3%: **${stats.declaradoDivergente}** ` +
      `(${((stats.declaradoDivergente / Math.max(1, stats.declaradoComparado)) * 100).toFixed(1)}%) · desvío medio ${(media(desviosDeclarado) * 100).toFixed(1)}%`,
  ];

  console.log(L.join("\n"));
  console.log(resumen.join("\n"));
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
