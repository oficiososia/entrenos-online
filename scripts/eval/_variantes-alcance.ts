/**
 * LAS TRES VARIANTES SOBRE LOS BLOQUES REALES — SOLO LECTURA.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_variantes-alcance.ts
 *
 * CERO escrituras: solo `select`. Ni una fila tocada, tampoco durante la
 * verificación.
 *
 * Contesta tres preguntas sobre las filas de verdad, no sobre ejemplos:
 *   1. ¿A cuántos bloques se les pueden ofrecer las tres variantes, y a cuántos
 *      no (y por qué)?
 *   2. ¿Cuántas de esas variantes se salen de la banda por defecto? Es la cifra
 *      que dice si el arreglo de «la banda deja de ser verja» cambia algo o es
 *      cosmético.
 *   3. ¿Cuánto separa de verdad la corta de la larga? Tres tamaños que se
 *      diferencian en 50 m no son tres variantes.
 *
 * ⚠️ PAGINA CON `.range()`. PostgREST corta en `db_max_rows` = 1.000 y
 * `.limit(20000)` NO lo levanta: devuelve las mil primeras sin avisar. Son 3.419
 * entrenos y 502 bloques; un `select` desnudo daría cifras falsas.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { mainAmountForScaling } from "@/lib/library/catalog-volume";
import {
  scalingConfigForDiscipline,
  type DisciplinaConDoctrina,
} from "@/lib/library/warmup-doctrine";
import { variantesDeCalentamiento } from "@/lib/library/warmup-variants";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

interface FilaBloque {
  id: number;
  zone_volume_meters: number | null;
  zone_volume_seconds: number | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
  disciplines: { code: string } | null;
  zones: { code: string } | null;
  athlete_levels: { n: number } | null;
}

async function leerBloques(): Promise<FilaBloque[]> {
  const out: FilaBloque[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select(
        "id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds, disciplines(code), zones(code), athlete_levels(n)",
      )
      .order("id")
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(`La consulta de bloques falló: ${error.message}`);
    const filas = (data ?? []) as unknown as FilaBloque[];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

const DISCIPLINAS: readonly string[] = ["natacion", "ciclismo", "carrera"];

async function main() {
  const bloques = await leerBloques();
  console.log(`POBLACIÓN: ${bloques.length} bloques leídos (paginado con .range()).`);

  const porDisciplina = new Map<
    string,
    {
      total: number;
      conTres: number;
      sinBanda: number;
      fueraPorDebajo: number;
      fueraPorEncima: number;
      colapsan: number;
      separaciones: number[];
      ejemplo: string | null;
      ejemploColapso: string | null;
    }
  >();

  let otraDisciplina = 0;

  for (const b of bloques) {
    const code = b.disciplines?.code ?? "";
    if (!DISCIPLINAS.includes(code)) {
      otraDisciplina += 1;
      continue;
    }
    const disciplineCode = code as DisciplinaConDoctrina;
    const { measure } = scalingConfigForDiscipline(disciplineCode);
    const acc = porDisciplina.get(code) ?? {
      total: 0,
      conTres: 0,
      sinBanda: 0,
      fueraPorDebajo: 0,
      fueraPorEncima: 0,
      colapsan: 0,
      separaciones: [],
      ejemplo: null,
      ejemploColapso: null,
    };
    acc.total += 1;

    const v = variantesDeCalentamiento(
      { disciplineCode, mainZone: b.zones?.code ?? null },
      {
        mainAmount: mainAmountForScaling(b, measure),
        levelN: b.athlete_levels?.n ?? null,
      },
    );

    if (v.status !== "ok") {
      acc.sinBanda += 1;
      porDisciplina.set(code, acc);
      continue;
    }
    acc.conTres += 1;
    for (const x of v.variantes) {
      if (x.bandaSuperada?.direccion === "por_debajo") acc.fueraPorDebajo += 1;
      if (x.bandaSuperada?.direccion === "por_encima") acc.fueraPorEncima += 1;
    }
    const corta = v.variantes.find((x) => x.tamano === "corta")!;
    const larga = v.variantes.find((x) => x.tamano === "larga")!;
    acc.separaciones.push(larga.objetivo - corta.objetivo);
    const u = measure === "meters" ? "m" : "s";
    const resumen =
      `#${b.id} ${b.zones?.code ?? "sin zona"} N${b.athlete_levels?.n ?? "?"} → ` +
      v.variantes.map((x) => `${x.etiqueta} ${x.objetivo}${u}`).join(" · ");
    // Un bloque donde las tres salen iguales NO tiene tres variantes. Se cuenta
    // aparte: es la diferencia entre «hay tres» y «hay tres de verdad».
    if (new Set(v.variantes.map((x) => x.objetivo)).size < v.variantes.length) {
      acc.colapsan += 1;
      if (!acc.ejemploColapso) acc.ejemploColapso = resumen;
    }
    if (!acc.ejemplo) acc.ejemplo = resumen;
    porDisciplina.set(code, acc);
  }

  console.log(`  (${otraDisciplina} bloques de otra disciplina, sin doctrina de calentamiento)\n`);

  for (const code of DISCIPLINAS) {
    const a = porDisciplina.get(code);
    if (!a) continue;
    const sep = [...a.separaciones].sort((x, y) => x - y);
    const mediana = sep.length ? sep[Math.floor(sep.length / 2)] : null;
    console.log(`=== ${code.toUpperCase()} — ${a.total} bloques`);
    console.log(`  con las tres variantes : ${a.conTres}`);
    console.log(`  sin banda (no se inventa tamaño): ${a.sinBanda}`);
    console.log(
      `  variantes fuera de la banda por defecto: ${a.fueraPorDebajo} por debajo, ${a.fueraPorEncima} por encima ` +
        `(de ${a.conTres * 3} variantes)`,
    );
    console.log(
      `  separación larga − corta: mediana ${mediana ?? "—"}, rango [${sep[0] ?? "—"}, ${sep[sep.length - 1] ?? "—"}]`,
    );
    console.log(
      `  ⚠️ bloques donde las TRES salen IGUALES (los topes duros las aplastan): ${a.colapsan}` +
        (a.ejemploColapso ? ` — p.ej. ${a.ejemploColapso}` : ""),
    );
    console.log(`  ejemplo: ${a.ejemplo ?? "—"}\n`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
