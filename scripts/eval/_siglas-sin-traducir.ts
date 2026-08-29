/**
 * SOLO LECTURA — las siglas SUYAS que la app todavía no sabe traducir.
 *
 * ── DE DÓNDE SALE ESTE SCRIPT ───────────────────────────────────────────────
 * Él lo pidió desde la pantalla (2026-08-28), viendo un diálogo que decía no
 * entender siglas que el parser SÍ traducía desde el 12 de agosto:
 *   *«no entiendo por qué dice que no entiendes las siglas: `AL` de aletas,
 *    `ESP` de espalda, `PMD` de punto muerto doble y `PL` que son pies»*.
 *
 * El defecto era duplicación, no ignorancia, y está cerrado en
 * `lib/workouts/vocabulario-natacion.ts`. Lo que queda es la pregunta honesta:
 * **¿qué siglas suyas siguen SIN traducir, y cuántas veces las escribe?**
 * Con la frecuencia delante decide él por dónde empezar.
 *
 * ── LO QUE CUENTA COMO «SIN TRADUCIR» ───────────────────────────────────────
 * No se juzga a ojo: se pregunta a los módulos que de verdad traducen, y se
 * IMPORTAN. Si mañana alguien añade una sigla al glosario, este script deja de
 * listarla solo. Los tres sitios que hoy saben traducir algo:
 *   · `vocabulario-natacion.ts` — el glosario único (material, estilo, modo) y
 *     las marcas de ejercicio (`SWIM_MARK_PATTERNS`).
 *   · `warmup-understanding.ts` — la jerga que no es de natación pura (`RT`,
 *     `CL`, `PROG`, `DESC`…).
 *   · El propio parser, para las zonas y las medidas.
 *
 * ── DOS CORPUS, Y NO SON EL MISMO ───────────────────────────────────────────
 * El catálogo (`workouts`) viene NORMALIZADO por la importación; el histórico
 * crudo de TrainingPeaks no ha pasado por nada. Se barren los dos por separado
 * y se dan las dos cifras, porque una sigla que solo aparece en el crudo puede
 * ser suya de verdad y estar perdiéndose al importar.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_siglas-sin-traducir.ts
 */
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  SIGLAS_TRADUCIDAS,
  SWIM_MARK_PATTERNS,
  SWIM_PHRASES,
} from "@/lib/workouts/vocabulario-natacion";
import {
  MATERIAL_TOKENS,
  ESTILO_TOKENS,
  OTROS_TOKENS,
  partirEnSiglas,
} from "@/lib/ai/swim/warmup-understanding";

const PAGE = 1000;
const HISTORICO = "C:/Users/migue/Desktop/historico-tp";

/** PostgREST corta en 1.000 filas y `.limit()` NO lo levanta: se pagina. */
async function traerTodo<T>(
  supa: SupabaseClient<Database>,
  tabla: string,
  columnas: string,
  orden: string,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from(tabla as never)
      .select(columnas)
      .order(orden as never)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

/* ========================================================================== */
/* Qué SÍ está traducido                                                      */
/* ========================================================================== */

/**
 * Las marcas de `SWIM_MARK_PATTERNS` son regex, no siglas: para saber si una
 * sigla suelta está cubierta se le pregunta a la regex directamente.
 */
function laCubreUnaMarca(sigla: string): boolean {
  return SWIM_MARK_PATTERNS.some((re) => re.test(sigla));
}

const YA_TRADUCIDAS = new Set<string>([
  ...SIGLAS_TRADUCIDAS,
  ...Object.keys(MATERIAL_TOKENS),
  ...Object.keys(ESTILO_TOKENS),
  ...Object.keys(OTROS_TOKENS),
]);

/**
 * RUIDO QUE NO ES SUYO. Se declara aquí y se declara en voz alta, porque cada
 * exclusión es una decisión mía que él tiene derecho a discutir:
 *  · unidades y marcas de medida (`M`, `KM`, `MIN`, `H`) — no son jerga;
 *  · las zonas `Z1`…`Z8` y las potencias `PZ1`… — el parser ya las lee;
 *  · palabras castellanas que él escribe en mayúsculas por énfasis.
 * Nada más se excluye: en la duda, la sigla SALE en la lista y la mira él.
 */
const UNIDADES = new Set(["M", "KM", "MIN", "H", "S", "MTS", "SEG", "HR", "KG", "W"]);
const ES_ZONA = /^P?Z\d$/;

/**
 * LETRAS DE NOTACIÓN, no siglas de contenido. El parser las lee como ESTRUCTURA
 * y por eso no aparecen en ningún glosario — pero sin declararlas aquí se comen
 * la lista: `Z` sale 7.079 veces y taparía todo lo demás.
 *
 *   Z / PZ / RZ  la zona (`50Z6`, `60"PZ6`, `95%RZ6`)
 *   R            el descanso entre series (`R=100Z1`)
 *   C            la salida (`C/1'30`) y los ciclos (`5CL` lo parte `partirEnSiglas`)
 *   X            el multiplicador (`8X25`), que él escribe indistintamente `x`/`X`
 */
const NOTACION = new Set(["Z", "PZ", "RZ", "R", "C", "X"]);

/** Palabras castellanas suyas en mayúsculas: son texto, no siglas. */
const CASTELLANO =
  /^(SERIE|SERIES|DESCANSO|CALENTAMIENTO|VUELTA|CALMA|TOTAL|LIBRE|SUAVE|FUERTE|MEDIO|LARGO|CORTO|CADA|CON|SIN|POR|DEL|LOS|LAS|UNA|UNO|DOS|TRES|MAS|MENOS|ENTRE|HASTA|DESDE|PARA|COMO|QUE|NO|SI|Y|O|A|DE|EN|EL|LA|AL)$/;

function esCandidata(t: string): boolean {
  if (t.length < 1 || t.length > 6) return false;
  if (UNIDADES.has(t)) return false;
  if (ES_ZONA.test(t)) return false;
  if (NOTACION.has(t)) return false;
  if (CASTELLANO.test(t)) return false;
  if (YA_TRADUCIDAS.has(t)) return false;
  if (laCubreUnaMarca(t)) return false;
  // Su notación PEGA las siglas entre sí (`5CLPROG`, `5CLZ1`). Si la tira se
  // parte ENTERA en siglas conocidas, está traducida: lo que no se entendía era
  // el pegado, no el contenido. Es la misma función que usa el agente.
  const trozos = partirEnSiglas(t.replace(/Z$/, ""));
  if (trozos && trozos.length > 1) return false;
  return true;
}

/**
 * Saca las tiras de LETRAS de un texto. Su notación las PEGA a los números
 * (`25PN`, `5CL`), así que no se puede partir por espacios: se cogen las tiras
 * de letras estén donde estén, y se filtra después.
 *
 * Solo cuentan las que él escribió EN MAYÚSCULAS: una sigla suya siempre lo
 * está, y bajar todo a mayúsculas convertiría cada palabra en candidata.
 */
function tirasDeLetras(texto: string): string[] {
  const out: string[] = [];
  for (const m of texto.matchAll(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g)) {
    const t = m[0]!;
    if (t !== t.toUpperCase()) continue; // tenía minúsculas: es una palabra
    out.push(t.toUpperCase());
  }
  return out;
}

interface Cuenta {
  catalogo: number;
  piezas: number;
  historico: number;
  ejemplos: Set<string>;
}

type Corpus = "catalogo" | "piezas" | "historico";

/**
 * Borra del texto TODO lo que la app ya reconoce como bloque —las marcas
 * (`RESP C3/C5`, `C6 PAT`, `4 POS`) y las frases de varias palabras (`MAT
 * CRUZ`)— antes de buscar siglas sueltas. Sin esto, `MAT` y `CRUZ` salían en la
 * lista como si nadie las entendiera, cuando `MAT CRUZ` está traducido entero
 * desde el 12 de agosto: lo que no se entendía era la palabra suelta, y suelta
 * él no la escribe nunca.
 */
const GLOBALES = [...SWIM_MARK_PATTERNS, ...SWIM_PHRASES.map((f) => f.re)].map(
  (re) => new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`),
);

function quitaLoReconocido(texto: string): string {
  let t = texto;
  for (const re of GLOBALES) t = t.replace(re, " ");
  return t;
}

function anota(mapa: Map<string, Cuenta>, texto: string, donde: Corpus) {
  if (!texto) return;
  for (const t of tirasDeLetras(quitaLoReconocido(texto))) {
    if (!esCandidata(t)) continue;
    const c =
      mapa.get(t) ?? { catalogo: 0, piezas: 0, historico: 0, ejemplos: new Set<string>() };
    c[donde] += 1;
    if (c.ejemplos.size < 3) c.ejemplos.add(texto.trim().slice(0, 90));
    mapa.set(t, c);
  }
}

/* ========================================================================== */

async function main() {
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );

  const mapa = new Map<string, Cuenta>();

  /* ── Corpus 1: el catálogo, normalizado ── */
  const ws = await traerTodo<{
    id: string;
    description: string | null;
    execution_notes: string | null;
  }>(supa, "workouts", "id, description, execution_notes", "id");
  let conTextoCat = 0;
  for (const w of ws) {
    const texto = [w.description ?? "", w.execution_notes ?? ""].join(" ").trim();
    if (texto) conTextoCat += 1;
    anota(mapa, texto, "catalogo");
  }

  /* ── Corpus 2: las PIEZAS de calentamiento ──
     Es el corpus de ESTE diálogo: `session_segments.custom_description` es
     justo el texto del que se compone el título. Sin él el barrido respondería
     a la pregunta equivocada — `workouts.description` está normalizado y no
     conserva casi ninguna sigla (`ESP`, `PMD`, `PL`: cero apariciones). */
  const segs = await traerTodo<{ session_id: string; custom_description: string | null }>(
    supa,
    "session_segments",
    "session_id, custom_description",
    "session_id",
  );
  let conTextoPiezas = 0;
  for (const s of segs) {
    const texto = (s.custom_description ?? "").trim();
    if (texto) conTextoPiezas += 1;
    anota(mapa, texto, "piezas");
  }

  /* ── Corpus 3: el histórico CRUDO de TrainingPeaks ── */
  let filasHist = 0;
  let conTextoHist = 0;
  for (const anio of ["y2425", "y2526"]) {
    const ruta = `${HISTORICO}/${anio}/workouts.csv`;
    if (!existsSync(ruta)) {
      console.log(`  (no está ${ruta} — ese año no entra en el barrido)`);
      continue;
    }
    for (const fila of parseCsv(readFileSync(ruta, "utf8"))) {
      filasHist += 1;
      const texto = [fila.WorkoutDescription ?? "", fila.CoachComments ?? ""]
        .join(" ")
        .trim();
      if (texto) conTextoHist += 1;
      anota(mapa, texto, "historico");
    }
  }

  /* ── El informe ── */
  const filas = [...mapa.entries()]
    .map(([sigla, c]) => ({ sigla, ...c, total: c.catalogo + c.piezas + c.historico }))
    .sort((a, b) => b.total - a.total || a.sigla.localeCompare(b.sigla, "es"));

  console.log("\n=== POBLACIÓN BARRIDA ===");
  console.log(`  catálogo (workouts):        ${ws.length} filas, ${conTextoCat} con texto`);
  console.log(`  piezas (session_segments):  ${segs.length} filas, ${conTextoPiezas} con texto`);
  console.log(`  histórico crudo (2 CSV):    ${filasHist} filas, ${conTextoHist} con texto`);
  console.log(`  siglas que la app YA traduce: ${YA_TRADUCIDAS.size}`);

  console.log("\n=== SIGLAS SUYAS SIN TRADUCIR (por frecuencia) ===");
  console.log("  sigla | catálogo | piezas | histórico | total | ejemplo suyo");
  for (const f of filas) {
    if (f.total < 2) continue; // una sola aparición es casi siempre una errata
    const ej = [...f.ejemplos][0] ?? "";
    console.log(
      `  ${f.sigla.padEnd(6)} | ${String(f.catalogo).padStart(8)} | ${String(f.piezas).padStart(6)} | ${String(f.historico).padStart(9)} | ${String(f.total).padStart(5)} | ${ej}`,
    );
  }
  const unaVez = filas.filter((f) => f.total === 1);
  console.log(`\n  (+ ${unaVez.length} que aparecen UNA sola vez: ${unaVez.map((f) => f.sigla).join(", ")})`);
}

/** CSV mínimo con comillas dobles, que es lo que exporta TrainingPeaks. */
function parseCsv(texto: string): Array<Record<string, string>> {
  const filas: string[][] = [];
  let campo = "";
  let fila: string[] = [];
  let enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else enComillas = false;
      } else campo += c;
      continue;
    }
    if (c === '"') enComillas = true;
    else if (c === ",") {
      fila.push(campo);
      campo = "";
    } else if (c === "\n") {
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else if (c !== "\r") campo += c;
  }
  if (campo || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  const cab = filas.shift() ?? [];
  return filas
    .filter((f) => f.length > 1)
    .map((f) => Object.fromEntries(cab.map((k, i) => [k, f[i] ?? ""])));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
