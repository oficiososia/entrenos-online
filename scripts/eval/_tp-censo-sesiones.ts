/**
 * ¿SESIÓN COMPLETA O BLOQUE SUELTO? — censo sobre el corpus REAL del entrenador.
 *
 * La pregunta: cuando él escribe un entreno, ¿escribe la SESIÓN entera
 * (calentamiento + principal + vuelta a la calma) o solo la SERIE PRINCIPAL?
 * De la respuesta depende si el modelo de la app —que guarda calentamiento y
 * vuelta a la calma APARTE del peldaño (`default_warmup_session_id` /
 * `default_cooldown_session_id`)— encaja con cómo trabaja él o le pelea.
 *
 * DOS POBLACIONES, medidas por separado y nunca mezcladas:
 *
 *   A. SU CORPUS CRUDO DE TRAININGPEAKS — su calendario de 2 años exportado
 *      con el botón oficial "Export Data". Ficheros FUERA del repo:
 *        C:/Users/migue/Desktop/historico-tp/y2425/workouts.csv
 *        C:/Users/migue/Desktop/historico-tp/y2526/workouts.csv
 *      Es lo que él escribió, sin pasar por ningún importador nuestro.
 *
 *   B. EL CATÁLOGO DE LA BIBLIOTECA EN SUPABASE — `workouts.description` de
 *      los peldaños (`variation_index IS NOT NULL`). Es lo que la app guarda
 *      HOY. Va como CONTRASTE: si A tiene mucha sesión completa y B ninguna,
 *      la diferencia la produjo la importación, no él.
 *
 * PRIVACIDAD — regla dura heredada de `scripts/analisis-historico-tp.ts` y de
 * `TP_ALLOWED_COLUMNS` (lib/workouts/import-trainingpeaks.ts): del CSV solo se
 * leen `Title`, `WorkoutType`, `WorkoutDescription`, `WorkoutDay`,
 * `PlannedDuration`, `PlannedDistanceInMeters`. Ninguna columna de ejecución ni
 * de salud (FC, potencia, TSS, IF, zonas, comentarios…) se lee NUNCA: ni
 * siquiera se resuelve su índice.
 *
 * SOLO LECTURA. No escribe en base de datos ni toca ningún fichero.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_tp-censo-sesiones.ts
 *
 * Sin credenciales solo mide la población A (y lo dice).
 */
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import {
  parseWorkoutDescription,
  normalizeNotation,
  type DisciplineCode,
} from "@/lib/workouts/parser";
import { sportToDiscipline } from "@/lib/workouts/import-trainingpeaks";

/* ========================================================================== */
/* 0-bis. El segmentador del corpus (FUERA del repo)                           */
/* ========================================================================== */

/**
 * `historico-tp/extraccion/_script/segmenta.mjs` — el segmentador que se
 * construyó PARA ESTE corpus: parte una descripción aplanada en "islas" y les
 * asigna rol (preparación / activación / principal / vuelta a la calma)
 * anclando a los bordes. Es la única medida honesta de "sesión completa" sobre
 * un corpus sin saltos de línea. Se importa TAL CUAL, sin copiarlo.
 */
const RUTA_SEGMENTA =
  "C:/Users/migue/Desktop/historico-tp/extraccion/_script/segmenta.mjs";

interface Sesion {
  islands: Array<{ text: string }>;
  roles: Array<string | null>;
  mainText: string;
  forma: string;
  emitible?: boolean;
  nPrep: number;
  nAct: number;
  nCool: number;
}
type ClassifySession = (desc: string, disc: DisciplineCode) => Sesion;

async function cargarSegmentador(): Promise<{ fn: ClassifySession | null; fallo: string | null }> {
  if (!existsSync(RUTA_SEGMENTA))
    return { fn: null, fallo: `FALLO: no existe ${RUTA_SEGMENTA} — la MEDIDA 2 (estructural) no se ha podido calcular` };
  try {
    const mod = (await import(`file:///${RUTA_SEGMENTA}`)) as { classifySession?: ClassifySession };
    if (typeof mod.classifySession !== "function")
      return { fn: null, fallo: `FALLO: ${RUTA_SEGMENTA} no exporta classifySession` };
    return { fn: mod.classifySession, fallo: null };
  } catch (e) {
    return { fn: null, fallo: `FALLO al importar ${RUTA_SEGMENTA}: ${(e as Error).message}` };
  }
}

/* ========================================================================== */
/* 0. Léxico y troceo — COPIADOS de lib/workouts/import-trainingpeaks.ts       */
/* ========================================================================== */

/**
 * `ACCESSORY_HINTS`, literal de `lib/workouts/import-trainingpeaks.ts:158`.
 * No está exportado allí; se copia para medir EXACTAMENTE con el mismo lente
 * que usa el importador de producción. Si cambia allí, cambiar aquí.
 */
const ACCESSORY_HINTS =
  /\b(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b|vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar|aflojar|t[eé]cnica|drills?|educativos?|estiramientos?)\b/i;

/** Solo la mitad "antes" del entreno. Subconjunto de ACCESSORY_HINTS. */
const HINTS_CALENTAMIENTO =
  /\b(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b)\b/i;

/** Solo la mitad "después". Subconjunto de ACCESSORY_HINTS. */
const HINTS_VUELTA_CALMA =
  /\b(vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar|aflojar)\b/i;

/** `splitDescriptionLines`, literal de `lib/workouts/import-trainingpeaks.ts:161`. */
function splitDescriptionLines(description: string): string[] {
  return description
    .split(/\r?\n|(?<=[.;])\s{2,}/)
    .map((l) => l.replace(/^\s*[-*•·–—]\s*/, "").trim())
    .filter((l) => l.length > 0);
}

/* ========================================================================== */
/* 1. Etiquetas de rol                                                         */
/* ========================================================================== */

/**
 * El regex de ETIQUETA pedido: hasta 40 caracteres sin dos puntos y sin
 * dígitos, seguidos de `:`. Caza `Calentamiento:`, `Principal:`, `WU:`,
 * `Vuelta a la calma:`… y NO caza `4x100 C/1:45` (lleva dígitos antes del `:`).
 */
const RE_ETIQUETA = /^[^:\d]{0,40}:\s*/;

/** Léxico de la etiqueta que nombra el BLOQUE PRINCIPAL. */
const HINTS_PRINCIPAL =
  /\b(principal|main\s*set|\bmain\b|serie\s+principal|cuerpo|parte\s+principal|core\s*set|\bms\b)\b/i;

interface Etiqueta {
  /** Texto de la etiqueta sin los dos puntos, ya recortado. */
  texto: string;
  /** Lo que queda de la línea DESPUÉS de quitar la etiqueta. */
  resto: string;
  rol: "calentamiento" | "vuelta_calma" | "principal" | "otra";
}

/** Devuelve la etiqueta de una línea, o null si no la lleva. */
function etiquetaDe(linea: string): Etiqueta | null {
  const m = RE_ETIQUETA.exec(linea);
  if (!m) return null;
  const texto = m[0].replace(/:\s*$/, "").trim();
  // Una etiqueta vacía (`: algo`) no nombra nada.
  if (texto.length === 0) return null;
  const resto = linea.slice(m[0].length).trim();
  let rol: Etiqueta["rol"] = "otra";
  if (HINTS_CALENTAMIENTO.test(texto)) rol = "calentamiento";
  else if (HINTS_VUELTA_CALMA.test(texto)) rol = "vuelta_calma";
  else if (HINTS_PRINCIPAL.test(texto)) rol = "principal";
  else if (ACCESSORY_HINTS.test(texto)) rol = "calentamiento"; // técnica/drills/educativos
  return { texto, resto, rol };
}

/* ========================================================================== */
/* 2. Clasificación de un entreno                                              */
/* ========================================================================== */

interface Clasificacion {
  lineas: string[];
  multilinea: boolean;
  /** Alguna línea empieza por etiqueta (cualquiera, incluida "otra"). */
  conEtiqueta: boolean;
  /** Alguna etiqueta nombra un ROL conocido (calentamiento/vuelta/principal). */
  conEtiquetaRol: boolean;
  conEtiquetaCalentamiento: boolean;
  conEtiquetaVueltaCalma: boolean;
  conEtiquetaPrincipal: boolean;
  /** Alguna línea lleva léxico de accesorio, con o sin etiqueta. */
  conLexicoAccesorio: boolean;
  conLexicoCalentamiento: boolean;
  conLexicoVueltaCalma: boolean;
  /** El criterio pedido: multilínea + léxico accesorio. */
  sesionCompleta: boolean;
  /** Criterio estricto: multilínea + accesorio + alguna línea SIN accesorio (el principal). */
  sesionCompletaEstricta: boolean;
}

function clasificar(descripcion: string): Clasificacion {
  const lineas = splitDescriptionLines(descripcion);
  const etiquetas = lineas.map(etiquetaDe);
  const conLexicoAccesorio = lineas.some((l) => ACCESSORY_HINTS.test(l));
  const multilinea = lineas.length > 1;
  return {
    lineas,
    multilinea,
    conEtiqueta: etiquetas.some((e) => e !== null),
    conEtiquetaRol: etiquetas.some((e) => e !== null && e.rol !== "otra"),
    conEtiquetaCalentamiento: etiquetas.some((e) => e?.rol === "calentamiento"),
    conEtiquetaVueltaCalma: etiquetas.some((e) => e?.rol === "vuelta_calma"),
    conEtiquetaPrincipal: etiquetas.some((e) => e?.rol === "principal"),
    conLexicoAccesorio,
    conLexicoCalentamiento: lineas.some((l) => HINTS_CALENTAMIENTO.test(l)),
    conLexicoVueltaCalma: lineas.some((l) => HINTS_VUELTA_CALMA.test(l)),
    sesionCompleta: multilinea && conLexicoAccesorio,
    sesionCompletaEstricta:
      multilinea && conLexicoAccesorio && lineas.some((l) => !ACCESSORY_HINTS.test(l)),
  };
}

/* ========================================================================== */
/* 3. Acumulador                                                               */
/* ========================================================================== */

interface Acc {
  n: number;
  lineasTotales: number;
  multilinea: number;
  tresOMas: number;
  conEtiqueta: number;
  conEtiquetaRol: number;
  conEtiquetaCal: number;
  conEtiquetaVc: number;
  conEtiquetaPrin: number;
  conLexico: number;
  conLexicoCal: number;
  conLexicoVc: number;
  sesionCompleta: number;
  sesionCompletaEstricta: number;
  /** Bloque suelto = ni multilínea ni léxico accesorio. */
  bloqueSuelto: number;
}
const nuevoAcc = (): Acc => ({
  n: 0,
  lineasTotales: 0,
  multilinea: 0,
  tresOMas: 0,
  conEtiqueta: 0,
  conEtiquetaRol: 0,
  conEtiquetaCal: 0,
  conEtiquetaVc: 0,
  conEtiquetaPrin: 0,
  conLexico: 0,
  conLexicoCal: 0,
  conLexicoVc: 0,
  sesionCompleta: 0,
  sesionCompletaEstricta: 0,
  bloqueSuelto: 0,
});

function acumular(a: Acc, c: Clasificacion): void {
  a.n++;
  a.lineasTotales += c.lineas.length;
  if (c.multilinea) a.multilinea++;
  if (c.lineas.length >= 3) a.tresOMas++;
  if (c.conEtiqueta) a.conEtiqueta++;
  if (c.conEtiquetaRol) a.conEtiquetaRol++;
  if (c.conEtiquetaCalentamiento) a.conEtiquetaCal++;
  if (c.conEtiquetaVueltaCalma) a.conEtiquetaVc++;
  if (c.conEtiquetaPrincipal) a.conEtiquetaPrin++;
  if (c.conLexicoAccesorio) a.conLexico++;
  if (c.conLexicoCalentamiento) a.conLexicoCal++;
  if (c.conLexicoVueltaCalma) a.conLexicoVc++;
  if (c.sesionCompleta) a.sesionCompleta++;
  if (c.sesionCompletaEstricta) a.sesionCompletaEstricta++;
  if (!c.multilinea && !c.conLexicoAccesorio) a.bloqueSuelto++;
}

const pct = (x: number, n: number): string =>
  n === 0 ? "  n/d" : `${((100 * x) / n).toFixed(1).padStart(5)}%`;

function pinta(etiqueta: string, a: Acc): void {
  if (a.n === 0) {
    console.log(`${etiqueta.padEnd(26)} n=0`);
    return;
  }
  console.log(
    `${etiqueta.padEnd(26)} n=${String(a.n).padStart(5)}  ` +
      `líneas/entreno ${(a.lineasTotales / a.n).toFixed(2).padStart(5)}  ` +
      `multilínea ${pct(a.multilinea, a.n)}  ` +
      `≥3 líneas ${pct(a.tresOMas, a.n)}  ` +
      `etiq.rol ${pct(a.conEtiquetaRol, a.n)}  ` +
      `léx.acces ${pct(a.conLexico, a.n)}  ` +
      `SESIÓN COMPLETA ${pct(a.sesionCompleta, a.n)}  ` +
      `bloque suelto ${pct(a.bloqueSuelto, a.n)}`,
  );
}

function cab(t: string): void {
  console.log(`\n${"═".repeat(118)}\n${t}\n${"═".repeat(118)}`);
}

/* ========================================================================== */
/* 3-bis. MEDIDA 2 — estructural, por islas y roles (no depende de \n)         */
/* ========================================================================== */

interface AccEstr {
  n: number;
  islasTotales: number;
  /** Una sola isla = literalmente un bloque suelto. */
  unaIsla: number;
  dosOMasIslas: number;
  tresOMasIslas: number;
  conPrep: number;
  conAct: number;
  conCool: number;
  /** El criterio de verdad: trae calentamiento y/o vuelta a la calma. */
  sesionCompleta: number;
  /** Los tres actos: preparación (o activación) + principal + vuelta a la calma. */
  tresActos: number;
  /** Ni preparación ni activación ni vuelta a la calma: solo el principal. */
  bloqueSuelto: number;
  porForma: Map<string, number>;
}
const nuevoEstr = (): AccEstr => ({
  n: 0,
  islasTotales: 0,
  unaIsla: 0,
  dosOMasIslas: 0,
  tresOMasIslas: 0,
  conPrep: 0,
  conAct: 0,
  conCool: 0,
  sesionCompleta: 0,
  tresActos: 0,
  bloqueSuelto: 0,
  porForma: new Map(),
});

function acumularEstr(a: AccEstr, s: Sesion): void {
  a.n++;
  a.islasTotales += s.islands.length;
  if (s.islands.length === 1) a.unaIsla++;
  if (s.islands.length >= 2) a.dosOMasIslas++;
  if (s.islands.length >= 3) a.tresOMasIslas++;
  const prep = s.nPrep > 0;
  const act = s.nAct > 0;
  const cool = s.nCool > 0;
  const hayMain = s.roles.some((r) => r === "main");
  if (prep) a.conPrep++;
  if (act) a.conAct++;
  if (cool) a.conCool++;
  if (prep || act || cool) a.sesionCompleta++;
  if ((prep || act) && hayMain && cool) a.tresActos++;
  if (!prep && !act && !cool) a.bloqueSuelto++;
  a.porForma.set(s.forma, (a.porForma.get(s.forma) ?? 0) + 1);
}

function pintaEstr(etiqueta: string, a: AccEstr): void {
  if (a.n === 0) {
    console.log(`${etiqueta.padEnd(26)} n=0`);
    return;
  }
  console.log(
    `${etiqueta.padEnd(26)} n=${String(a.n).padStart(5)}  ` +
      `islas/sesión ${(a.islasTotales / a.n).toFixed(2).padStart(5)}  ` +
      `1 isla ${pct(a.unaIsla, a.n)}  ` +
      `calent. ${pct(a.conPrep, a.n)}  ` +
      `activ. ${pct(a.conAct, a.n)}  ` +
      `v.calma ${pct(a.conCool, a.n)}  ` +
      `SESIÓN COMPLETA ${pct(a.sesionCompleta, a.n)}  ` +
      `3 actos ${pct(a.tresActos, a.n)}  ` +
      `bloque suelto ${pct(a.bloqueSuelto, a.n)}`,
  );
}

/* ========================================================================== */
/* 4. CSV mínimo (comillas dobles escapadas, saltos de línea dentro de campo)   */
/* ========================================================================== */

function parseCsv(txt: string): string[][] {
  const filas: string[][] = [];
  let campo = "";
  let fila: string[] = [];
  let dentro = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i]!;
    if (dentro) {
      if (c === '"') {
        if (txt[i + 1] === '"') {
          campo += '"';
          i++;
        } else dentro = false;
      } else campo += c;
    } else if (c === '"') dentro = true;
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
  return filas;
}

/* ========================================================================== */
/* 5. El daño: ¿la etiqueta rompe el parser?                                   */
/* ========================================================================== */

type Estado = "parsed" | "partial" | "unparsed";

function estadoDe(texto: string, disc: DisciplineCode): Estado {
  try {
    return parseWorkoutDescription(normalizeNotation(texto).trim(), disc).status;
  } catch {
    return "unparsed";
  }
}

interface Dano {
  /** Líneas que llevan etiqueta (de cualquier rol) y tienen resto no vacío. */
  conEtiqueta: number;
  /** De esas, cuántas están `unparsed` CON la etiqueta puesta. */
  rotasConEtiqueta: number;
  /** De las rotas, cuántas se arreglan al quitar la etiqueta. */
  rescatadas: number;
  rescatadasAParsed: number;
  rescatadasAPartial: number;
  /** Empeoran al quitarla (no debería pasar; se cuenta para no mentir). */
  empeoradas: number;
  /** Muestras para poder mirarlas. */
  muestras: Array<{ linea: string; antes: Estado; despues: Estado; disc: string }>;
}
const nuevoDano = (): Dano => ({
  conEtiqueta: 0,
  rotasConEtiqueta: 0,
  rescatadas: 0,
  rescatadasAParsed: 0,
  rescatadasAPartial: 0,
  empeoradas: 0,
  muestras: [],
});

const ORDEN: Record<Estado, number> = { unparsed: 0, partial: 1, parsed: 2 };

function medirDano(d: Dano, lineas: string[], disc: DisciplineCode, soloRol: boolean): void {
  for (const linea of lineas) {
    const e = etiquetaDe(linea);
    if (!e) continue;
    if (soloRol && e.rol === "otra") continue;
    if (e.resto.length === 0) continue; // etiqueta sola, sin contenido que parsear
    d.conEtiqueta++;
    const antes = estadoDe(linea, disc);
    const despues = estadoDe(e.resto, disc);
    if (antes === "unparsed") {
      d.rotasConEtiqueta++;
      if (despues !== "unparsed") {
        d.rescatadas++;
        if (despues === "parsed") d.rescatadasAParsed++;
        else d.rescatadasAPartial++;
        if (d.muestras.length < 12)
          d.muestras.push({ linea, antes, despues, disc });
      }
    } else if (ORDEN[despues] < ORDEN[antes]) {
      d.empeoradas++;
    }
  }
}

function pintaDano(titulo: string, d: Dano): void {
  console.log(`\n${titulo}`);
  if (d.conEtiqueta === 0) {
    console.log("  (ninguna línea con etiqueta y contenido)");
    return;
  }
  console.log(`  líneas con etiqueta + contenido:            ${d.conEtiqueta}`);
  console.log(
    `  de esas, 'unparsed' CON la etiqueta:        ${d.rotasConEtiqueta}  (${pct(d.rotasConEtiqueta, d.conEtiqueta).trim()})`,
  );
  console.log(
    `  RESCATADAS al quitar la etiqueta:           ${d.rescatadas}  (${pct(d.rescatadas, d.rotasConEtiqueta).trim()} de las rotas · ${pct(d.rescatadas, d.conEtiqueta).trim()} del total con etiqueta)`,
  );
  console.log(`      → parsed:                               ${d.rescatadasAParsed}`);
  console.log(`      → partial:                              ${d.rescatadasAPartial}`);
  console.log(`  empeoran al quitarla:                       ${d.empeoradas}`);
  if (d.muestras.length > 0) {
    console.log("  muestras (línea cruda → estado antes/después):");
    for (const m of d.muestras) {
      const corta = m.linea.length > 96 ? `${m.linea.slice(0, 93)}…` : m.linea;
      console.log(`    [${m.disc}] ${m.antes} → ${m.despues}  «${corta}»`);
    }
  }
}

/* ========================================================================== */
/* 6. Población A — el CSV crudo de TrainingPeaks                              */
/* ========================================================================== */

const BASE_TP = "C:/Users/migue/Desktop/historico-tp";
const ANIOS = ["y2425", "y2526"];

interface FilaTP {
  tipo: string;
  desc: string;
  dia: string;
}

const sinDescPorTipo = new Map<string, number>();

function leerCorpusTP(): { filas: FilaTP[]; fallos: string[]; filasCsv: number; sinDesc: number } {
  const filas: FilaTP[] = [];
  const fallos: string[] = [];
  let filasCsv = 0;
  let sinDesc = 0;
  for (const y of ANIOS) {
    const ruta = `${BASE_TP}/${y}/workouts.csv`;
    if (!existsSync(ruta)) {
      fallos.push(`FALLO: no existe ${ruta} — la población A queda incompleta`);
      continue;
    }
    let csv: string[][];
    try {
      csv = parseCsv(readFileSync(ruta, "utf8"));
    } catch (e) {
      fallos.push(`FALLO al leer ${ruta}: ${(e as Error).message}`);
      continue;
    }
    const cab = csv[0];
    if (!cab) {
      fallos.push(`FALLO: ${ruta} sin cabecera`);
      continue;
    }
    // PRIVACIDAD: solo se resuelven los índices de la lista blanca.
    const iTipo = cab.indexOf("WorkoutType");
    const iDesc = cab.indexOf("WorkoutDescription");
    const iDia = cab.indexOf("WorkoutDay");
    if (iTipo < 0 || iDesc < 0) {
      fallos.push(`FALLO: ${ruta} no trae WorkoutType/WorkoutDescription`);
      continue;
    }
    for (const f of csv.slice(1)) {
      if (f.length < 3) continue;
      filasCsv++;
      const desc = (f[iDesc] ?? "").trim();
      if (!desc) {
        sinDesc++;
        sinDescPorTipo.set(
          (f[iTipo] ?? "?").trim() || "?",
          (sinDescPorTipo.get((f[iTipo] ?? "?").trim() || "?") ?? 0) + 1,
        );
        continue;
      }
      filas.push({ tipo: (f[iTipo] ?? "?").trim() || "?", desc, dia: iDia >= 0 ? (f[iDia] ?? "") : "" });
    }
  }
  return { filas, fallos, filasCsv, sinDesc };
}

/* ========================================================================== */
/* 7. Población B — el catálogo en Supabase                                    */
/* ========================================================================== */

interface FilaCat {
  description: string;
  workout_blocks: { disciplines: { code: string } };
}

const PAGINA = 1000;

/**
 * Paginado OBLIGATORIO: PostgREST corta en 1.000 filas sin avisar y `.limit()`
 * NO lo levanta. Se pagina con `.range()` hasta agotar.
 */
type Db = ReturnType<typeof createClient>;

async function leerCatalogo(db: Db): Promise<{ filas: FilaCat[]; paginas: number }> {
  const out: FilaCat[] = [];
  let paginas = 0;
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("description, workout_blocks!inner(disciplines!inner(code))")
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(`workouts: ${error.message}`);
    paginas++;
    const lote = (data ?? []) as unknown as FilaCat[];
    out.push(...lote);
    // Corte de PostgREST: si el lote viene lleno puede haber más. `.limit()` NO
    // levanta el tope de 1.000 — solo `.range()` en bucle hasta lote incompleto.
    if (lote.length < PAGINA) break;
  }
  return { filas: out, paginas };
}

/* ========================================================================== */
/* 8. main                                                                     */
/* ========================================================================== */

async function main(): Promise<void> {
  const fallosGlobales: string[] = [];

  /* ---------------------------- POBLACIÓN A ------------------------------ */
  cab("POBLACIÓN A — SU CORPUS CRUDO DE TRAININGPEAKS (lo que él escribió)");
  const { filas: tp, fallos, filasCsv, sinDesc } = leerCorpusTP();
  fallosGlobales.push(...fallos);
  for (const f of fallos) console.log(f);
  console.log(`ficheros:            ${ANIOS.map((y) => `${BASE_TP}/${y}/workouts.csv`).join("  ·  ")}`);
  console.log(`columnas leídas:     Title, WorkoutType, WorkoutDescription, WorkoutDay, PlannedDuration, PlannedDistanceInMeters (lista blanca; nada de ejecución ni salud)`);
  console.log(`filas del CSV:       ${filasCsv}`);
  console.log(`  · sin descripción: ${sinDesc}   (excluidas: no hay nada que clasificar)`);
  console.log(
    `      por WorkoutType:  ${[...sinDescPorTipo].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t}=${n}`).join("  ")}`,
  );
  console.log(`  · MEDIDAS:         ${tp.length}`);

  const accA = nuevoAcc();
  const porTipo = new Map<string, Acc>();
  const danoA = nuevoDano();
  const danoARol = nuevoDano();

  for (const f of tp) {
    const c = clasificar(f.desc);
    acumular(accA, c);
    let a = porTipo.get(f.tipo);
    if (!a) porTipo.set(f.tipo, (a = nuevoAcc()));
    acumular(a, c);
    const disc = sportToDiscipline(f.tipo);
    if (disc) {
      medirDano(danoA, c.lineas, disc, false);
      medirDano(danoARol, c.lineas, disc, true);
    }
  }

  console.log("");
  pinta("TODO (A)", accA);
  console.log("\nPor WorkoutType (el dato de disciplina SÍ existe en el CSV):");
  for (const [t, a] of [...porTipo].sort((x, y) => y[1].n - x[1].n)) pinta(`  ${t}`, a);

  console.log("\nDesglose fino de A:");
  console.log(`  multilínea (>1 línea lógica):               ${accA.multilinea}/${accA.n}  ${pct(accA.multilinea, accA.n)}`);
  console.log(`  ≥3 líneas lógicas:                          ${accA.tresOMas}/${accA.n}  ${pct(accA.tresOMas, accA.n)}`);
  console.log(`  alguna etiqueta (cualquiera):               ${accA.conEtiqueta}/${accA.n}  ${pct(accA.conEtiqueta, accA.n)}`);
  console.log(`  alguna ETIQUETA DE ROL:                     ${accA.conEtiquetaRol}/${accA.n}  ${pct(accA.conEtiquetaRol, accA.n)}`);
  console.log(`      · etiqueta de calentamiento:            ${accA.conEtiquetaCal}/${accA.n}  ${pct(accA.conEtiquetaCal, accA.n)}`);
  console.log(`      · etiqueta de vuelta a la calma:        ${accA.conEtiquetaVc}/${accA.n}  ${pct(accA.conEtiquetaVc, accA.n)}`);
  console.log(`      · etiqueta de principal/main:           ${accA.conEtiquetaPrin}/${accA.n}  ${pct(accA.conEtiquetaPrin, accA.n)}`);
  console.log(`  léxico ACCESORIO en alguna línea:           ${accA.conLexico}/${accA.n}  ${pct(accA.conLexico, accA.n)}`);
  console.log(`      · léxico de calentamiento:              ${accA.conLexicoCal}/${accA.n}  ${pct(accA.conLexicoCal, accA.n)}`);
  console.log(`      · léxico de vuelta a la calma:          ${accA.conLexicoVc}/${accA.n}  ${pct(accA.conLexicoVc, accA.n)}`);
  console.log(`  SESIÓN COMPLETA (multilínea + accesorio):   ${accA.sesionCompleta}/${accA.n}  ${pct(accA.sesionCompleta, accA.n)}`);
  console.log(`      · estricta (+ alguna línea principal):  ${accA.sesionCompletaEstricta}/${accA.n}  ${pct(accA.sesionCompletaEstricta, accA.n)}`);
  console.log(`  BLOQUE SUELTO (1 línea y sin accesorio):    ${accA.bloqueSuelto}/${accA.n}  ${pct(accA.bloqueSuelto, accA.n)}`);

  /* ------------- ¿es real ese 0% multilínea, o lo aplanó el export? -------- */
  cab("AVISO DE LENTE — ¿el 0% de multilínea es del ENTRENADOR o del EXPORT de TrainingPeaks?");
  const conSaltoReal = tp.filter((f) => /\r?\n/.test(f.desc)).length;
  const conSaltoEscapado = tp.filter((f) => f.desc.includes("\\n")).length;
  const conDobleEspacio = tp.filter((f) => /\s{2,}/.test(f.desc)).length;
  console.log(`descripciones con salto de línea REAL (\\n o \\r\\n):   ${conSaltoReal}/${tp.length}  ${pct(conSaltoReal, tp.length)}`);
  console.log(`descripciones con "\\n" escapado como texto:           ${conSaltoEscapado}/${tp.length}  ${pct(conSaltoEscapado, tp.length)}`);
  console.log(`descripciones con 2+ espacios seguidos:               ${conDobleEspacio}/${tp.length}  ${pct(conDobleEspacio, tp.length)}`);
  console.log(`longitud media de la descripción:                     ${(tp.reduce((a, b) => a + b.desc.length, 0) / tp.length).toFixed(1)} caracteres`);
  console.log(`longitud máxima:                                      ${Math.max(...tp.map((f) => f.desc.length))} caracteres`);
  if (conSaltoReal === 0) {
    console.log(
      "\n>> CERO saltos de línea en TODO el corpus, con descripciones de hasta 400 caracteres que\n" +
        "   contienen varias series encadenadas. El export de TrainingPeaks APLANA la descripción a\n" +
        "   una sola línea. Por tanto la MEDIDA 1 (multilínea / etiquetas / léxico) NO mide cómo\n" +
        "   escribe el entrenador: mide el formato del fichero. El 0,0% de 'sesión completa' de\n" +
        "   arriba es un ARTEFACTO. La cifra buena es la MEDIDA 2.",
    );
  }

  cab("EL DAÑO — ¿la etiqueta de rol rompe el parser? (población A, solo Swim/Bike/Run)");
  console.log("Se compara `parseWorkoutDescription(normalizeNotation(línea))` con y sin la etiqueta.");
  pintaDano("A.1 — TODAS las etiquetas (incluidas las de rol desconocido):", danoA);
  pintaDano("A.2 — SOLO etiquetas de ROL (calentamiento / vuelta a la calma / principal):", danoARol);

  /* ------------------------- MEDIDA 2 — estructural ----------------------- */
  cab("MEDIDA 2 (LA BUENA) — ESTRUCTURAL, por islas y roles. No depende de los saltos de línea.");
  const { fn: classifySession, fallo: falloSeg } = await cargarSegmentador();
  if (!classifySession) {
    console.log(falloSeg);
    fallosGlobales.push(falloSeg!);
  } else {
    console.log(`instrumento: classifySession() de ${RUTA_SEGMENTA}`);
    console.log("             parte la descripción aplanada en ISLAS y asigna rol anclando a los bordes:");
    console.log("             preparación (cabeza) · activación · principal (lo de en medio) · vuelta a la calma (cola).");
    console.log("población:   las filas de A con WorkoutType ∈ {Swim, Bike, Run} (las únicas con disciplina del modelo).");
    console.log("SESIÓN COMPLETA = trae preparación y/o activación y/o vuelta a la calma además del principal.");
    console.log("BLOQUE SUELTO   = ninguna de las tres: solo la serie principal.\n");

    const estrTodo = nuevoEstr();
    const estrPorDisc = new Map<string, AccEstr>();
    const danoIslas = nuevoDano();
    const danoIslasRol = nuevoDano();
    let sinDisciplina = 0;
    let falloClasif = 0;

    for (const f of tp) {
      const disc = sportToDiscipline(f.tipo);
      if (!disc) {
        sinDisciplina++;
        continue;
      }
      let s: Sesion;
      try {
        s = classifySession(f.desc, disc);
      } catch {
        falloClasif++;
        continue;
      }
      acumularEstr(estrTodo, s);
      let a = estrPorDisc.get(disc);
      if (!a) estrPorDisc.set(disc, (a = nuevoEstr()));
      acumularEstr(a, s);
      // Las etiquetas, buscadas ahora sobre las ISLAS (que es donde vivirían
      // si el export no hubiese aplanado el texto).
      const textos = s.islands.map((i) => i.text);
      medirDano(danoIslas, textos, disc, false);
      medirDano(danoIslasRol, textos, disc, true);
    }

    console.log(`filas fuera (Strength/Brick/Custom/Day Off, sin disciplina): ${sinDisciplina}`);
    if (falloClasif > 0) {
      const m = `FALLO: classifySession lanzó en ${falloClasif} filas`;
      console.log(m);
      fallosGlobales.push(m);
    }
    console.log("");
    pintaEstr("TODO (A, 3 disciplinas)", estrTodo);
    console.log("\nPor disciplina:");
    for (const [d, a] of [...estrPorDisc].sort((x, y) => y[1].n - x[1].n)) pintaEstr(`  ${d}`, a);

    console.log("\nDesglose fino (estructural):");
    console.log(`  1 sola isla (bloque literal):               ${estrTodo.unaIsla}/${estrTodo.n}  ${pct(estrTodo.unaIsla, estrTodo.n)}`);
    console.log(`  ≥2 islas:                                   ${estrTodo.dosOMasIslas}/${estrTodo.n}  ${pct(estrTodo.dosOMasIslas, estrTodo.n)}`);
    console.log(`  ≥3 islas:                                   ${estrTodo.tresOMasIslas}/${estrTodo.n}  ${pct(estrTodo.tresOMasIslas, estrTodo.n)}`);
    console.log(`  con CALENTAMIENTO (preparación):            ${estrTodo.conPrep}/${estrTodo.n}  ${pct(estrTodo.conPrep, estrTodo.n)}`);
    console.log(`  con ACTIVACIÓN (el toque previo):           ${estrTodo.conAct}/${estrTodo.n}  ${pct(estrTodo.conAct, estrTodo.n)}`);
    console.log(`  con VUELTA A LA CALMA:                      ${estrTodo.conCool}/${estrTodo.n}  ${pct(estrTodo.conCool, estrTodo.n)}`);
    console.log(`  SESIÓN COMPLETA (algo además del principal):${estrTodo.sesionCompleta}/${estrTodo.n}  ${pct(estrTodo.sesionCompleta, estrTodo.n)}`);
    console.log(`      · los TRES actos (prep+principal+calma):${estrTodo.tresActos}/${estrTodo.n}  ${pct(estrTodo.tresActos, estrTodo.n)}`);
    console.log(`  BLOQUE SUELTO (solo el principal):          ${estrTodo.bloqueSuelto}/${estrTodo.n}  ${pct(estrTodo.bloqueSuelto, estrTodo.n)}`);

    console.log("\n`forma` que declara el propio segmentador:");
    const formas = new Map<string, number>();
    for (const [, a] of estrPorDisc) for (const [k, v] of a.porForma) formas.set(k, (formas.get(k) ?? 0) + v);
    for (const [k, v] of [...formas].sort((x, y) => y[1] - x[1]))
      console.log(`  ${k.padEnd(22)} ${String(v).padStart(4)}  ${pct(v, estrTodo.n)}`);

    console.log("\nEl daño, medido ahora sobre las ISLAS (no sobre 'líneas' que no existen):");
    pintaDano("A.3 — TODAS las etiquetas, sobre islas:", danoIslas);
    pintaDano("A.4 — SOLO etiquetas de ROL, sobre islas:", danoIslasRol);

    /* --------- ¿sirve el léxico para detectar el calentamiento? ---------- */
    cab("RECALL DEL LÉXICO — si construyes el detector sobre ACCESSORY_HINTS, ¿cuántos calentamientos REALES cazas?");
    let prepTot = 0,
      prepConLex = 0,
      coolTot = 0,
      coolConLex = 0,
      mainTot = 0,
      mainConLex = 0;
    for (const f of tp) {
      const disc = sportToDiscipline(f.tipo);
      if (!disc) continue;
      let s: Sesion;
      try {
        s = classifySession(f.desc, disc);
      } catch {
        continue;
      }
      s.islands.forEach((isl, i) => {
        const lex = ACCESSORY_HINTS.test(isl.text);
        const r = s.roles[i];
        if (r === "preparation" || r === "activation") {
          prepTot++;
          if (lex) prepConLex++;
        } else if (r === "cooldown") {
          coolTot++;
          if (lex) coolConLex++;
        } else if (r === "main") {
          mainTot++;
          if (lex) mainConLex++;
        }
      });
    }
    console.log("Verdad de referencia = el rol que asigna classifySession (por POSICIÓN). Detector = ACCESSORY_HINTS.\n");
    console.log(`islas de CALENTAMIENTO/ACTIVACIÓN:  ${prepTot}   con léxico accesorio: ${prepConLex}   → recall ${pct(prepConLex, prepTot)}`);
    console.log(`islas de VUELTA A LA CALMA:         ${coolTot}   con léxico accesorio: ${coolConLex}   → recall ${pct(coolConLex, coolTot)}`);
    console.log(`islas de BLOQUE PRINCIPAL:          ${mainTot}   con léxico accesorio: ${mainConLex}   → FALSOS POSITIVOS ${pct(mainConLex, mainTot)}`);
    const precision = prepConLex + coolConLex + mainConLex;
    console.log(
      `\nprecisión del léxico (aciertos / todo lo que marca): ${prepConLex + coolConLex}/${precision}  ${pct(prepConLex + coolConLex, precision)}`,
    );
  }

  /* ---------------------------- POBLACIÓN B ------------------------------ */
  cab("POBLACIÓN B — EL CATÁLOGO EN SUPABASE (contraste: lo que la app guarda hoy)");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const m =
      "FALLO: faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY — la población B NO se ha medido (no es que esté vacía).";
    console.log(m);
    fallosGlobales.push(m);
  } else {
    const db: Db = createClient(url, key, { auth: { persistSession: false } });
    try {
      const { filas, paginas } = await leerCatalogo(db);
      console.log(`tabla:      workouts (join workout_blocks → disciplines)`);
      console.log(`filtro:     variation_index IS NOT NULL   (= los peldaños de la cuadrícula)`);
      console.log(`paginación: ${paginas} página(s) de ${PAGINA} vía .range() hasta agotar`);
      console.log(`filas:      ${filas.length}`);
      const accB = nuevoAcc();
      const porDisc = new Map<string, Acc>();
      const danoB = nuevoDano();
      for (const f of filas) {
        const desc = (f.description ?? "").trim();
        if (!desc) continue;
        const c = clasificar(desc);
        acumular(accB, c);
        const d = f.workout_blocks?.disciplines?.code ?? "?";
        let a = porDisc.get(d);
        if (!a) porDisc.set(d, (a = nuevoAcc()));
        acumular(a, c);
        if (d === "natacion" || d === "ciclismo" || d === "carrera")
          medirDano(danoB, c.lineas, d as DisciplineCode, false);
      }
      console.log("");
      pinta("TODO (B)", accB);
      console.log("\nPor disciplina:");
      for (const [d, a] of [...porDisc].sort((x, y) => y[1].n - x[1].n)) pinta(`  ${d}`, a);
      console.log("\nDesglose fino de B:");
      console.log(`  multilínea:                                 ${accB.multilinea}/${accB.n}  ${pct(accB.multilinea, accB.n)}`);
      console.log(`  alguna ETIQUETA DE ROL:                     ${accB.conEtiquetaRol}/${accB.n}  ${pct(accB.conEtiquetaRol, accB.n)}`);
      console.log(`  léxico ACCESORIO:                           ${accB.conLexico}/${accB.n}  ${pct(accB.conLexico, accB.n)}`);
      console.log(`  SESIÓN COMPLETA:                            ${accB.sesionCompleta}/${accB.n}  ${pct(accB.sesionCompleta, accB.n)}`);
      console.log(`  BLOQUE SUELTO:                              ${accB.bloqueSuelto}/${accB.n}  ${pct(accB.bloqueSuelto, accB.n)}`);
      pintaDano("B.1 — daño de la etiqueta en el catálogo:", danoB);

      /* MEDIDA 2 sobre B — el contraste que importa, con el MISMO lente que A. */
      const { fn: cs2 } = await cargarSegmentador();
      if (cs2) {
        console.log("\nMEDIDA 2 sobre el catálogo (mismo instrumento que en A — la comparación justa):");
        const estrB = nuevoEstr();
        const estrBDisc = new Map<string, AccEstr>();
        for (const f of filas) {
          const desc = (f.description ?? "").trim();
          if (!desc) continue;
          const d = f.workout_blocks?.disciplines?.code;
          if (d !== "natacion" && d !== "ciclismo" && d !== "carrera") continue;
          let s: Sesion;
          try {
            s = cs2(desc, d);
          } catch {
            continue;
          }
          acumularEstr(estrB, s);
          let a = estrBDisc.get(d);
          if (!a) estrBDisc.set(d, (a = nuevoEstr()));
          acumularEstr(a, s);
        }
        console.log("");
        pintaEstr("TODO (B)", estrB);
        for (const [d, a] of [...estrBDisc].sort((x, y) => y[1].n - x[1].n)) pintaEstr(`  ${d}`, a);
      }
    } catch (e) {
      const m = `FALLO al leer el catálogo: ${(e as Error).message}`;
      console.log(m);
      fallosGlobales.push(m);
    }
  }

  cab("FALLOS (lo que NO se pudo medir — no confundir con 'no hay datos')");
  if (fallosGlobales.length === 0) console.log("ninguno");
  else for (const f of fallosGlobales) console.log(`· ${f}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
