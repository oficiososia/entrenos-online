/**
 * CHEQUEO DE LOS 44 TÍTULOS — AFIRMACIÓN POR AFIRMACIÓN. SOLO LECTURA.
 *
 * Cada título propuesto en
 * `supabase/migrations/PROPUESTA_NO_APLICADA_titulos_por_familia.sql` se parte
 * en las AFIRMACIONES CONCRETAS que hace («en cuesta», «de 40"», «al 100%»,
 * «con final en Z6»…) y cada una se cuenta contra la notación REAL de toda la
 * familia: los diez niveles × todos sus peldaños.
 *
 * Salida por afirmación: peldaños que la cumplen / total, y en qué NIVELES.
 * Un título es bueno si TODAS sus afirmaciones salen al 100% y en los 10
 * niveles. Si una afirmación solo se cumple en N10, el título vale para N10 y
 * miente en N1 — que es el fallo que este chequeo busca.
 *
 * OJO CON LAS REGEX (esta semana ya dieron 10 falsos positivos en este repo):
 *   · `\bP?Z\d` NO casa dentro de `1'30PZ2`. Aquí se usa /Z\d/ SIN \b.
 *   · El apóstrofo de su notación es U+2019 (’), no U+0027 ('). Se normaliza.
 *   · Normalizar los números BORRA la diferencia entre `10x2’Z4` y `11x5’Z4`,
 *     que es justo lo que un título que dice «de 5'» necesita distinguir.
 *     Por eso aquí se busca el literal, no la forma.
 *
 * Las filas etiquetadas «CONTRADICE» o «NO lo dice» son al revés: cualquier
 * acierto es una bandera, porque significa que en la notación hay algo que el
 * título no recoge o que lo desmiente.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_titulos-chequeo-afirmaciones.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function pageAll<T>(t: string, c: string, o = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(t).select(c).order(o).range(f, f + 999);
    if (error) throw new Error(`${t}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Apóstrofo tipográfico U+2019 y recto U+0027 son el mismo signo en su notación. */
const norm = (s: string) => s.replace(/’/g, "'").replace(/ /g, " ");

type Caso = [coord: string, titulo: string, afirmaciones: Array<[string, RegExp]>];

const CASOS: Caso[] = [
  ["ciclismo|Z1|desarrollo_activar", "Ciclismo recuperación",
    [["Z1", /Z1/], ["continuo", /continuo/i]]],
  ["ciclismo|Z2|desarrollo_generico", "Ciclismo rodaje aeróbico",
    [["Z2", /Z2/], ["continuo", /continuo/i]]],
  ["ciclismo|Z2|desarrollo_progresion", "Ciclismo largo",
    [["Z2", /Z2/], ["continuo", /continuo/i]]],
  ["ciclismo|Z3|desarrollo_progresion", "Tempo Z3 en bloques largos",
    [["Z3", /Z3/], ["tramo de 10' o mas", /(1[0-9]|2[0-9])' Z3/]]],
  ["ciclismo|Z4|desarrollo_activar", "Umbral subiendo puerto",
    [["PZ4", /PZ4/], ["subiendo puerto", /subiendo puerto/i]]],
  ["ciclismo|Z4|mantenimiento", "Minutos de umbral en llano",
    [["PZ4", /PZ4/], ["en llano", /llano/i], ["minutos: x1' o x2'", /x[12]'/]]],
  ["ciclismo|Z5|desarrollo_habilidad", "Puerto largo con final en Z6",
    [["puerto", /puerto/i], ["final en Z6", /Z6/]]],
  ["ciclismo|Z6|desarrollo_activar", "Series descendentes Z6 por bloques",
    [["descendente 60/40/20", /60"PZ6\/20"/], ["cuesta — NO lo dice el titulo", /cuesta/i]]],
  ["ciclismo|Z6|desarrollo_habilidad", "Repeticiones de 2' en cuesta Z6",
    [["cuesta", /cuesta/i], ["intervalo de 2'", /2'(?![0-9])/]]],
  ["ciclismo|Z6|mantenimiento", "Series descendentes Z6 en llano",
    [["descendente 60/40/20", /60"PZ6\/20"/], ["en llano", /llano/i],
     ["cuesta — CONTRADICE el titulo", /cuesta/i]]],
  ["ciclismo|Z7|desarrollo_generico", "Z6 con remate en Z7",
    [["Z6", /Z6/], ["Z7", /Z7/]]],
  ["ciclismo|Z7|mantenimiento", 'Repeticiones de 40" en Z7',
    [['40"', /40"/], ["Z7", /Z7/]]],
  ["ciclismo|Z8|desarrollo_generico", 'Sprints de 20" y 10" al 100%',
    [['20"', /20"/], ['10"', /10"/], ["al 100%", /100%/i],
     ['30" — NO lo dice el titulo', /30"/]]],
  ["ciclismo|Z8|mantenimiento", 'Sprints de 10" al 100%',
    [['10"', /10"/], ["al 100%", /100%/i], ['6" — CONTRADICE el titulo', /x6"/]]],

  ["natacion|Z1|desarrollo_activar", "Natación suave continua",
    [["continuo", /continuo/i], ["Z1", /Z1/]]],
  ["natacion|Z1|desarrollo_progresion", "Natación largo continuo",
    [["continuo", /continuo/i], ["Z1", /Z1/]]],
  ["natacion|Z2|desarrollo_generico", "Natación aeróbica base",
    [["continuo", /continuo/i], ["Z2", /Z2/]]],
  ["natacion|Z3|desarrollo_activar", "Series de 100 en Z3",
    [["x100", /x100/], ["Z3", /Z3/]]],
  ["natacion|Z4|desarrollo_habilidad", "Umbral nadado en tramos de 200",
    [["x200", /x200/], ["Z4", /Z4/], ["continuo — CONTRADICE 'tramos'", /continuo/i]]],
  ["natacion|Z4|desarrollo_progresion", "Umbral en escalera 100-200-50",
    [["100 y 200 y 50 en ese orden", /x100.*x200.*x50/], ["Z4", /Z4/],
     ["continuo — CONTRADICE 'escalera'", /continuo/i]]],
  ["natacion|Z5|desarrollo_habilidad", "Escalera 50-200-100 al 95%",
    [["al 95%", /95%/], ["50 y 200 y 100 en ese orden", /x50.*200.*100/],
     ["300 — NO lo dice el titulo", /300/]]],
  ["natacion|Z6|desarrollo_activar", "Series de 50 en Z6 por bloques",
    [["x50", /x50/], ["Z6", /Z6/i], ["agrupado Nx(", /\dx\(/],
     ["x100 — NO lo dice el titulo", /x100/], ["x25 — NO lo dice el titulo", /x25/]]],
  ["natacion|Z6|desarrollo_progresion", "50 en Z6 en serie única",
    [["x50 o /50", /50/], ["Z6", /Z6/i],
     ["agrupado Nx( — CONTRADICE 'serie unica'", /\dx\(/],
     ["150 — NO lo dice el titulo", /150/]]],
  ["natacion|Z6|mantenimiento", "50 y 25 en Z6 con cierre en Z5",
    [["50", /50/], ["25", /25/], ["cierre en Z5", /Z5/]]],
  ["natacion|Z7|desarrollo_generico", "Series de 50 en Z7 por bloques",
    [["50", /50/], ["Z7", /Z7/i], ["agrupado Nx(", /\dx\(/],
     ["75 — NO lo dice el titulo", /75/]]],
  ["natacion|Z7|mantenimiento", "Series cortas de 50 en Z7",
    [["50", /50/], ["Z7", /Z7/i], ["75 o 100 — NO lo dice el titulo", /75|100/]]],
  ["natacion|Z8|desarrollo_generico", "25 en Z8 con recuperación larga",
    [["25", /25/], ["Z8", /Z8/i], ["50 o 75 — NO lo dice el titulo", /50|75/]]],

  ["carrera|Z1|desarrollo_activar", "Carrera recuperación",
    [["Z1", /Z1/], ["continuo", /continuo/i]]],
  ["carrera|Z1|mantenimiento", "Rodaje Z1 con progresivos",
    [["progresivos", /progresivo/i], ["suaves", /suave/i]]],
  ["carrera|Z2|desarrollo_generico", "Carrera rodaje aeróbico",
    [["Z2", /Z2/], ["continuo", /continuo/i]]],
  ["carrera|Z2|desarrollo_progresion", "Carrera largo",
    [["Z2", /Z2/], ["continuo", /continuo/i]]],
  ["carrera|Z3|desarrollo_activar", "Minutos de Z3 alternados con Z1",
    [["minutos de Z3", /'\s*Z3|'\+/], ["alternado con Z1", /Z1/],
     ["metros — CONTRADICE 'minutos'", /\d{3,5}\s*Z3/]]],
  ["carrera|Z3|mantenimiento", "Minutos de Z3 alternados con Z1",
    [["minutos de Z3", /'\s*Z3|'\+/], ["alternado con Z1", /Z1/],
     ["metros — CONTRADICE 'minutos'", /\d{3,5}\s*Z3/]]],
  ["carrera|Z4|desarrollo_activar", "Series de 5' en umbral",
    [["de 5'", /x5'/], ["Z4", /Z4/], ["de 2' — CONTRADICE el titulo", /x2'/]]],
  ["carrera|Z4|desarrollo_habilidad", "Mil metros en umbral",
    [["1000", /1000/], ["Z4", /Z4/],
     ["otra distancia — NO lo dice el titulo", /x(200|300|400|500|600|800)/]]],
  ["carrera|Z4|mantenimiento", "Series de 2' en umbral por bloques",
    [["de 2'", /x2'/], ["Z4", /Z4/], ["agrupado Nx(", /\dx\(/]]],
  ["carrera|Z5|desarrollo_activar", "Quinientos en Z5 por bloques",
    [["500", /500/], ["Z5", /Z5/], ["agrupado Nx(", /\dx\(/]]],
  ["carrera|Z7|desarrollo_generico", "Minutos en Z7 por bloques",
    [["minutos en Z7", /'\s*Z7|'Z7/], ["agrupado Nx(", /\dx\(/],
     ["metros — NO lo dice el titulo", /\d{3,4}\s*Z7/]]],
  ["carrera|Z7|mantenimiento", 'Series de 30" en Z7 por bloques',
    [['30"', /30"/], ["Z7", /Z7/], ["agrupado Nx(", /\dx\(/]]],
  ["carrera|Z8|mantenimiento", 'Progresivos de 20" hasta Z8',
    [['20"', /20"/], ["prog", /prog/i], ["Z8", /Z8/]]],
];

async function main() {
  const discs = await pageAll<{ id: number; code: string }>("disciplines", "id,code");
  const zones = await pageAll<{ id: number; code: string }>("zones", "id,code");
  const objs = await pageAll<{ id: number; code: string }>("objectives", "id,code");
  const levels = await pageAll<{ id: number; n: number }>("athlete_levels", "id,n");
  const blocks = await pageAll<{
    id: number; discipline_id: number; zone_id: number; objective_id: number; level_id: number;
  }>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id");
  const workouts = await pageAll<{ id: number; block_id: number; description: string | null }>(
    "workouts", "id,block_id,description",
  );

  const dC = new Map(discs.map((d) => [d.id, d.code]));
  const zC = new Map(zones.map((z) => [z.id, z.code]));
  const oC = new Map(objs.map((o) => [o.id, o.code]));
  const lN = new Map(levels.map((l) => [l.id, l.n]));
  const bk = new Map(blocks.map((b) => [b.id, `${dC.get(b.discipline_id)}|${zC.get(b.zone_id)}|${oC.get(b.objective_id)}`]));
  const bl = new Map(blocks.map((b) => [b.id, lN.get(b.level_id) ?? 0]));

  const porCoord = new Map<string, Array<{ txt: string; n: number }>>();
  for (const w of workouts) {
    const t = norm((w.description ?? "").trim());
    if (!t) continue;
    const k = bk.get(w.block_id);
    if (!k) continue;
    const a = porCoord.get(k) ?? [];
    a.push({ txt: t, n: bl.get(w.block_id) ?? 0 });
    porCoord.set(k, a);
  }

  let ok = 0;
  let mal = 0;
  for (const [coord, titulo, afirmaciones] of CASOS) {
    const ws = porCoord.get(coord) ?? [];
    const nivelesFam = [...new Set(ws.map((w) => w.n))].sort((a, b) => a - b);
    const lineas: string[] = [];
    let falla = false;
    for (const [etiqueta, re] of afirmaciones) {
      const hit = ws.filter((w) => re.test(w.txt));
      const nivs = [...new Set(hit.map((h) => h.n))].sort((a, b) => a - b);
      const p = ws.length ? (100 * hit.length) / ws.length : 0;
      const contra = /CONTRADICE|NO lo dice/.test(etiqueta);
      const malo = contra ? hit.length > 0 : p < 100;
      if (malo) falla = true;
      lineas.push(
        `      ${malo ? "X" : "·"} ${etiqueta.padEnd(40)} ${String(hit.length).padStart(3)}/${String(ws.length).padEnd(3)} = ${p.toFixed(0).padStart(3)}%  N[${nivs.join(",")}]`,
      );
    }
    if (falla) mal++;
    else ok++;
    console.log(
      `\n${falla ? "X FALLA" : "· PASA "} ${coord}  ->  «${titulo}»   (${ws.length} peldaños, N[${nivelesFam.join(",")}])`,
    );
    lineas.forEach((l) => console.log(l));
  }
  console.log(`\n${"=".repeat(90)}`);
  console.log(`RESUMEN MECÁNICO: ${ok} sin bandera · ${mal} con bandera · ${CASOS.length} títulos con notación`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
